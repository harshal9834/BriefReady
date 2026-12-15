import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import express from 'express';
import { apiRouter } from '../routes/api.ts';
import {
  MeetingCaptionBatchSchema,
  MeetingCaptionsQuerySchema,
  MeetingCompleteSchema,
  MeetingSessionCreateSchema,
} from '../schemas/meetings.ts';
import {
  assembleTranscriptFromCaptions,
  reconcileCaptionBatch,
} from '../services/captionSyncService.ts';
import {
  analyzeMeetingTranscriptWithGroq,
  mergeVerifiedMeetingPayloads,
  splitTranscriptIntoChunks,
} from '../services/meetingAnalysisService.ts';
import { GroqServiceError, type GroqClientLike } from '../services/groqService.ts';

async function withServer(
  app: express.Express,
  fn: (baseUrl: string) => Promise<void>
) {
  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const addr = server.address();
  const port = typeof addr === 'object' && addr ? addr.port : 0;
  try {
    await fn(`http://127.0.0.1:${port}`);
  } finally {
    server.closeAllConnections();
    await new Promise<void>((resolve, reject) =>
      server.close((err) => (err ? reject(err) : resolve()))
    );
  }
}

test('reconcileCaptionBatch deduplicates retries, upgrades interim revisions, protects speakers, and preserves later repeats', () => {
  const existing = [
    {
      id: 1,
      captionId: 's1:seq-1',
      dedupKey: 'k1',
      platform: 'google_meet',
      speakerId: 'spk-1',
      speakerName: 'Priya',
      text: 'We need Stripe checkout',
      timestamp: '10:00:01',
      sequenceNumber: 1,
      captureStatus: 'interim',
    },
    {
      id: 2,
      captionId: 's1:seq-2',
      dedupKey: 'k2',
      platform: 'google_meet',
      speakerId: 'spk-2',
      speakerName: 'Alex',
      text: 'Sounds good',
      timestamp: '10:00:08',
      sequenceNumber: 2,
      captureStatus: 'final',
    },
  ];

  const batch = [
    // Revision upgrade for interim s1:seq-1
    {
      captionId: 's1:seq-1',
      platform: 'google_meet' as const,
      speakerId: 'spk-1',
      speakerName: 'Priya',
      text: 'We need Stripe checkout with recurring subscriptions.',
      timestamp: '10:00:01',
      sequenceNumber: 1,
      captureStatus: 'final' as const,
    },
    // Exact duplicate retry of s1:seq-2
    {
      captionId: 's1:seq-2',
      platform: 'google_meet' as const,
      speakerId: 'spk-2',
      speakerName: 'Alex',
      text: 'Sounds good',
      timestamp: '10:00:08',
      sequenceNumber: 2,
      captureStatus: 'final' as const,
    },
    // Immediate DOM echo with a new captionId within 2 sequence numbers
    {
      captionId: 's1:seq-3',
      platform: 'google_meet' as const,
      speakerId: 'spk-2',
      speakerName: 'Alex',
      text: 'Sounds good',
      timestamp: '10:00:09',
      sequenceNumber: 3,
      captureStatus: 'final' as const,
    },
    // Genuine later repeat spoken much later in the meeting (sequence 15)
    {
      captionId: 's1:seq-15',
      platform: 'google_meet' as const,
      speakerId: 'spk-2',
      speakerName: 'Alex',
      text: 'Sounds good',
      timestamp: '10:05:12',
      sequenceNumber: 15,
      captureStatus: 'final' as const,
    },
    // Different speaker should NEVER be blocked or merged
    {
      captionId: 's1:seq-4',
      platform: 'google_meet' as const,
      speakerId: 'spk-1',
      speakerName: 'Priya',
      text: 'Sounds good',
      timestamp: '10:00:11',
      sequenceNumber: 4,
      captureStatus: 'final' as const,
    },
  ];

  const result = reconcileCaptionBatch(existing, batch);
  assert.equal(result.toUpdate.length, 1);
  assert.equal(result.toUpdate[0].captionId, 's1:seq-1');
  assert.equal(
    result.toUpdate[0].cleanText,
    'We need Stripe checkout with recurring subscriptions.'
  );

  assert.deepEqual(
    result.toInsert.map((i) => i.captionId).sort(),
    ['s1:seq-15', 's1:seq-4']
  );
  assert.deepEqual(
    result.alreadyExistingCaptionIds.sort(),
    ['s1:seq-2', 's1:seq-3']
  );
  assert.equal(result.rejectedCaptions.length, 0);
});

test('assembleTranscriptFromCaptions sorts chronologically and preserves speaker & timestamp labels', () => {
  const assembled = assembleTranscriptFromCaptions([
    {
      sequenceNumber: 2,
      timestamp: '10:00:12',
      speakerName: 'Unknown Speaker 1',
      text: 'Launch date is November 1.',
    },
    {
      sequenceNumber: 1,
      timestamp: '10:00:03',
      speakerName: 'Priya',
      text: 'We require OAuth login.',
    },
  ]);

  assert.equal(
    assembled.extractedText,
    '[10:00:03] Priya: We require OAuth login.\n[10:00:12] Unknown Speaker 1: Launch date is November 1.'
  );
  assert.equal(assembled.wordCount, 15);
  assert.ok(assembled.fileSizeBytes > 0);
});

test('Phase 2 schemas validate live sessions, caption batches, completion, and pagination', () => {
  const noConsent = MeetingSessionCreateSchema.safeParse({
    clientSessionId: 'br-123456',
    projectName: 'Storefront',
    meetingTitle: 'Call',
    meetingDate: '2026-12-15',
    consentConfirmed: false,
  });
  assert.equal(noConsent.success, false);

  const validSession = MeetingSessionCreateSchema.safeParse({
    clientSessionId: 'br-123456',
    externalMeetingKey: 'google_meet:abc-defg-hij',
    projectId: 12,
    projectName: 'Storefront',
    meetingTitle: 'Discovery Call',
    meetingDate: '2026-12-15',
    sourceType: 'google_meet',
    consentConfirmed: true,
  });
  assert.equal(validSession.success, true);

  const emptyBatch = MeetingCaptionBatchSchema.safeParse({ captions: [] });
  assert.equal(emptyBatch.success, false);

  const validBatch = MeetingCaptionBatchSchema.safeParse({
    captions: [
      {
        captionId: 'c-1',
        platform: 'zoom',
        speakerName: 'Alex',
        text: 'Confirmed payment gateway is Stripe.',
        sequenceNumber: 1,
        captureStatus: 'final',
      },
    ],
  });
  assert.equal(validBatch.success, true);

  assert.equal(
    MeetingCompleteSchema.safeParse({ status: 'completed', autoAnalyze: true }).success,
    true
  );
  assert.equal(
    MeetingCaptionsQuerySchema.safeParse({ afterSeq: '10', limit: '250' }).success,
    true
  );
});

test('Phase 2 live sync endpoints reject unauthenticated requests with 401', async () => {
  const app = express();
  app.use(express.json());
  app.use('/api', apiRouter);

  await withServer(app, async (baseUrl) => {
    const endpoints = [
      { method: 'POST', path: '/api/meetings/sessions', body: {} },
      { method: 'POST', path: '/api/meetings/1/captions', body: {} },
      { method: 'GET', path: '/api/meetings/1/captions' },
      { method: 'POST', path: '/api/meetings/1/complete', body: {} },
    ];

    for (const ep of endpoints) {
      const res = await fetch(`${baseUrl}${ep.path}`, {
        method: ep.method,
        headers: ep.body ? { 'Content-Type': 'application/json' } : undefined,
        body: ep.body ? JSON.stringify(ep.body) : undefined,
      });
      assert.equal(res.status, 401, `${ep.method} ${ep.path} must return 401`);
    }
  });
});

test('Long transcript analysis splits >30k transcripts into chunks, preserves evidence across parts, and handles Groq errors', async () => {
  const lineA = '[00:01:00] Priya: We require Stripe checkout for all online orders.\n';
  const filler = '[00:25:00] Alex: Reviewing existing architecture and sprint milestones in detail.\n'.repeat(
    450
  );
  const lineB = '[01:45:00] Priya: Mobile app push notifications are mandatory for phase one.\n';
  const longTranscript = `${lineA}${filler}${lineB}`;

  const chunks = splitTranscriptIntoChunks(longTranscript, 30000);
  assert.ok(chunks.length >= 2);

  let callIndex = 0;
  const mockGroq: GroqClientLike = {
    chat: {
      completions: {
        create: (async () => {
          callIndex += 1;
          const payload =
            callIndex === 1
              ? {
                  meeting_summary: 'Part 1 covered Stripe checkout.',
                  confirmed_requirements: [
                    {
                      title: 'Stripe Checkout',
                      description: 'Stripe checkout for online orders.',
                      evidence_quote: 'We require Stripe checkout for all online orders.',
                      category: 'Payments',
                      speaker: 'Priya',
                      timestamp: '00:01:00',
                      confidence: 'high',
                    },
                  ],
                  discussed_not_finalized: [],
                  missing_requirements: [],
                  unclear_requirements: [],
                  conflicting_requirements: [],
                  action_items: [],
                  requirement_dependencies: [],
                  requirement_gaps: [],
                  clarification_questions: [],
                  readiness_assessment: {
                    status: 'ready_for_planning',
                    reason: 'Part 1 clear.',
                  },
                }
              : {
                  meeting_summary: 'Part 2 covered mobile push notifications.',
                  confirmed_requirements: [
                    {
                      title: 'Push Notifications',
                      description: 'Mobile push notifications required.',
                      evidence_quote: 'Mobile app push notifications are mandatory for phase one.',
                      category: 'Mobile',
                      speaker: 'Priya',
                      timestamp: '01:45:00',
                      confidence: 'high',
                    },
                  ],
                  discussed_not_finalized: [],
                  missing_requirements: [],
                  unclear_requirements: [],
                  conflicting_requirements: [],
                  action_items: [],
                  requirement_dependencies: [],
                  requirement_gaps: [],
                  clarification_questions: [
                    {
                      question: 'Should push notifications support silent background updates?',
                      why_it_matters: 'Determines APNs/FCM payload design.',
                      related_requirement: 'Push Notifications',
                      priority: 'important',
                    },
                  ],
                  readiness_assessment: {
                    status: 'needs_clarification',
                    reason: 'Notification details need confirmation.',
                  },
                };

          return {
            choices: [{ message: { content: JSON.stringify(payload) } }],
          };
        }) as unknown as GroqClientLike['chat']['completions']['create'],
      },
    },
  };

  const result = await analyzeMeetingTranscriptWithGroq(
    longTranscript,
    {
      projectName: 'Commerce App',
      meetingTitle: '2-Hour Scope Call',
      meetingDate: '2026-12-15',
    },
    null,
    { client: mockGroq, model: 'llama-3.3-70b-versatile' }
  );

  assert.equal(callIndex, chunks.length);
  assert.equal(result.requirements.length, 2);
  assert.equal(result.questions.length, 1);
  assert.equal(result.readinessStatus, 'needs_clarification');

  // Verify mergeVerifiedMeetingPayloads deduplicates across chunks
  const merged = mergeVerifiedMeetingPayloads([result, result]);
  assert.equal(merged.requirements.length, 2);

  // Verify invalid Groq JSON error handling
  const brokenGroq: GroqClientLike = {
    chat: {
      completions: {
        create: (async () => ({
          choices: [{ message: { content: '{not json' } }],
        })) as unknown as GroqClientLike['chat']['completions']['create'],
      },
    },
  };

  await assert.rejects(
    () =>
      analyzeMeetingTranscriptWithGroq(
        'Sample short transcript for invalid JSON test with enough characters.',
        {
          projectName: 'Test',
          meetingTitle: 'Broken AI',
          meetingDate: '2026-12-15',
        },
        null,
        { client: brokenGroq, model: 'llama-3.3-70b-versatile' }
      ),
    (err: unknown) =>
      err instanceof GroqServiceError && err.code === 'MEETING_SCHEMA_FAILED'
  );
});

test('Phase 2 chrome-extension manifest lists all modular scripts and every referenced file exists', () => {
  const extDir = path.resolve(process.cwd(), 'chrome-extension');
  const manifest = JSON.parse(
    fs.readFileSync(path.join(extDir, 'manifest.json'), 'utf8')
  ) as {
    permissions: string[];
    content_scripts: Array<{ js: string[] }>;
  };

  assert.ok(manifest.permissions.includes('alarms'));
  const jsFiles = manifest.content_scripts[0]?.js || [];
  assert.ok(jsFiles.length >= 9);

  for (const rel of jsFiles) {
    assert.ok(
      fs.existsSync(path.join(extDir, rel)),
      `Referenced content script ${rel} must exist`
    );
  }
  assert.ok(fs.existsSync(path.join(extDir, 'core/transcriptBuffer.js')));
  assert.ok(fs.existsSync(path.join(extDir, 'core/syncManager.js')));
});
