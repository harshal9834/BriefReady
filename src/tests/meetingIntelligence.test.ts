import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  parseTranscriptBuffer,
  TranscriptParseError,
  MAX_TRANSCRIPT_FILE_BYTES,
} from '../services/transcriptParser.ts';
import {
  MeetingIngestSchema,
  MeetingUploadMetadataSchema,
  GroqMeetingAnalysisResponseSchema,
} from '../schemas/meetings.ts';
import { verifyAndNormalizeMeetingAnalysis } from '../services/meetingAnalysisService.ts';

const SAMPLE_TRANSCRIPT = `[00:01:28] Priya: Definitely product categories with filters for price and availability.
[00:02:14] Priya: Most of our shoppers are on phones, so we definitely need a mobile-friendly responsive design.
[00:03:29] Priya: We talked about Stripe and Razorpay, but finance hasn't signed off on the gateway provider yet.`;

test('parseTranscriptBuffer extracts valid UTF-8 TXT transcript and computes word count', async () => {
  const buf = Buffer.from(SAMPLE_TRANSCRIPT, 'utf8');
  const result = await parseTranscriptBuffer('discovery-call.txt', buf);
  assert.equal(result.fileType, 'txt');
  assert.equal(result.truncated, false);
  assert.ok(result.wordCount > 25);
  assert.ok(result.extractedText.includes('mobile-friendly responsive design'));
});

test('parseTranscriptBuffer rejects unsupported file extensions', async () => {
  const buf = Buffer.from('hello world this is a test transcript long enough', 'utf8');
  await assert.rejects(
    () => parseTranscriptBuffer('notes.exe', buf),
    (err: unknown) =>
      err instanceof TranscriptParseError &&
      err.message.includes('Unsupported file type')
  );
});

test('parseTranscriptBuffer rejects fake PDF without %PDF- magic bytes', async () => {
  const fakePdf = Buffer.from('not really a pdf document at all', 'utf8');
  await assert.rejects(
    () => parseTranscriptBuffer('spoofed.pdf', fakePdf),
    (err: unknown) =>
      err instanceof TranscriptParseError &&
      err.message.includes('valid PDF')
  );
});

test('parseTranscriptBuffer rejects fake DOCX without ZIP header', async () => {
  const fakeDocx = Buffer.from('plain text masquerading as docx', 'utf8');
  await assert.rejects(
    () => parseTranscriptBuffer('spoofed.docx', fakeDocx),
    (err: unknown) =>
      err instanceof TranscriptParseError &&
      err.message.includes('valid Word document')
  );
});

test('parseTranscriptBuffer rejects oversized files beyond 5 MB', async () => {
  const huge = Buffer.alloc(MAX_TRANSCRIPT_FILE_BYTES + 10, 0x61);
  await assert.rejects(
    () => parseTranscriptBuffer('huge.txt', huge),
    (err: unknown) =>
      err instanceof TranscriptParseError && err.statusCode === 413
  );
});

test('MeetingUploadMetadataSchema enforces explicit participant consent and valid date', () => {
  const missingConsent = MeetingUploadMetadataSchema.safeParse({
    projectName: 'Storefront',
    meetingTitle: 'Kickoff',
    meetingDate: '2026-12-06',
    consentConfirmed: 'false',
  });
  assert.equal(missingConsent.success, false);

  const valid = MeetingUploadMetadataSchema.safeParse({
    projectName: 'Storefront',
    meetingTitle: 'Kickoff',
    meetingDate: '2026-12-06',
    projectId: '42',
    consentConfirmed: 'true',
  });
  assert.equal(valid.success, true);
  if (valid.success) {
    assert.equal(valid.data.projectId, 42);
    assert.equal(valid.data.consentConfirmed, true);
  }

  const standaloneOmitted = MeetingUploadMetadataSchema.safeParse({
    projectName: 'Storefront',
    meetingTitle: 'Standalone Kickoff',
    meetingDate: '2026-12-15',
    consentConfirmed: 'true',
  });
  assert.equal(standaloneOmitted.success, true);
  if (standaloneOmitted.success) {
    assert.equal(standaloneOmitted.data.projectId, null);
  }
});

test('verifyAndNormalizeMeetingAnalysis keeps verified quotes, downgrades fabricated confirmed quotes, and nulls unavailable speakers', () => {
  const parsedGroq = GroqMeetingAnalysisResponseSchema.parse({
    meeting_summary: 'Discussed categories, mobile design, and pending payment gateway choice.',
    confirmed_requirements: [
      {
        title: 'Mobile-Friendly Design',
        description: 'Storefront must be responsive for phone shoppers.',
        evidence_quote: 'mobile-friendly responsive design',
        category: 'Design',
        speaker: 'Priya',
        timestamp: '00:02:14',
        confidence: 'high',
      },
      {
        title: 'Invented Dark Mode Toggle',
        description: 'Model hallucinated a quote not in the transcript.',
        evidence_quote: 'we also want a neon dark mode theme switcher',
        category: 'Design',
        speaker: 'Unknown',
        timestamp: 'N/A',
        confidence: 'high',
      },
    ],
    discussed_not_finalized: [
      {
        title: 'Payment Gateway Provider',
        description: 'Stripe vs Razorpay pending finance approval.',
        evidence_quote: "finance hasn't signed off on the gateway provider yet",
        category: 'Payments',
        speaker: 'Priya',
        timestamp: '00:03:29',
        confidence: 'high',
      },
    ],
    missing_requirements: [
      {
        title: 'Refund Policy Rules',
        description: 'Refund window and partial refund workflow were not discussed.',
        evidence_quote: 'should be stripped',
        category: 'Payments',
        speaker: 'Priya',
        timestamp: '00:03:29',
        confidence: 'medium',
      },
    ],
    unclear_requirements: [],
    conflicting_requirements: [],
    action_items: [],
    requirement_dependencies: [
      {
        decision: 'Refund & chargeback rules',
        related_requirement: 'Payment Gateway Provider',
        reason: 'Payment integration needs clear refund flow rules.',
      },
    ],
    requirement_gaps: [
      {
        gap_type: 'decision_needed',
        title: 'Select Payment Gateway',
        description: 'Finance has not finalized Stripe vs Razorpay.',
        existing_brief_reference: 'Online payment',
        meeting_evidence: "finance hasn't signed off on the gateway provider yet",
        recommended_action: 'Follow up with finance before sprint planning.',
        severity: 'critical',
      },
    ],
    clarification_questions: [
      {
        question: 'Which payment gateway should be integrated?',
        why_it_matters: 'Determines checkout SDK, fees, and UPI support.',
        related_requirement: 'Payment Gateway Provider',
        priority: 'critical',
      },
    ],
    readiness_assessment: {
      status: 'critical_decisions_pending',
      reason: 'Payment gateway selection is blocking checkout architecture.',
    },
  });

  const verified = verifyAndNormalizeMeetingAnalysis(SAMPLE_TRANSCRIPT, parsedGroq);

  const confirmed = verified.requirements.filter(
    (r) => r.classification === 'confirmed'
  );
  const unclear = verified.requirements.filter(
    (r) => r.classification === 'unclear'
  );
  const missing = verified.requirements.filter(
    (r) => r.classification === 'missing'
  );

  // Only the verbatim-backed requirement stays Confirmed
  assert.equal(confirmed.length, 1);
  assert.equal(confirmed[0].title, 'Mobile-Friendly Design');
  assert.equal(confirmed[0].evidenceQuote, 'mobile-friendly responsive design');
  assert.equal(confirmed[0].speaker, 'Priya');

  // Fabricated quote requirement was downgraded to Unclear with null speaker/timestamp/quote
  assert.equal(unclear.length, 1);
  assert.equal(unclear[0].title, 'Invented Dark Mode Toggle');
  assert.equal(unclear[0].evidenceQuote, null);
  assert.equal(unclear[0].speaker, null);
  assert.equal(unclear[0].timestamp, null);
  assert.equal(unclear[0].isAiSuggestion, true);

  // Missing requirement strictly has zero quote/speaker/timestamp and is marked AI suggestion
  assert.equal(missing.length, 1);
  assert.equal(missing[0].evidenceQuote, null);
  assert.equal(missing[0].speaker, null);
  assert.equal(missing[0].timestamp, null);
  assert.equal(missing[0].isAiSuggestion, true);

  // Readiness reflects unresolved critical question & critical gap
  assert.equal(verified.readinessStatus, 'critical_decisions_pending');
});

test('verifyAndNormalizeMeetingAnalysis deduplicates repeated action items and meeting requirements', () => {
  const parsedGroq = GroqMeetingAnalysisResponseSchema.parse({
    meeting_summary: 'Discussed filters and follow-up.',
    confirmed_requirements: [
      {
        title: 'Mobile-Friendly Design',
        description: 'Responsive layout.',
        evidence_quote: 'mobile-friendly responsive design',
        category: 'Design',
      },
      {
        title: '  mobile-friendly   design ',
        description: 'Duplicate entry returned by model.',
        evidence_quote: 'mobile-friendly responsive design',
        category: 'Design',
      },
    ],
    discussed_not_finalized: [],
    missing_requirements: [],
    unclear_requirements: [],
    conflicting_requirements: [],
    action_items: [
      {
        task: 'Send revised milestone breakdown',
        owner: 'Alex',
        deadline: 'Wednesday',
        evidence_quote: null,
        speaker: null,
        timestamp: null,
      },
      {
        task: 'send   revised milestone breakdown',
        owner: 'Alex',
        deadline: 'Wednesday',
        evidence_quote: null,
        speaker: null,
        timestamp: null,
      },
    ],
    requirement_dependencies: [],
    requirement_gaps: [],
    clarification_questions: [],
    readiness_assessment: {
      status: 'ready_for_planning',
      reason: 'All items aligned.',
    },
  });

  const verified = verifyAndNormalizeMeetingAnalysis(SAMPLE_TRANSCRIPT, parsedGroq);
  assert.equal(verified.requirements.length, 1);
  assert.equal(verified.actionItems.length, 1);
});

test('MeetingIngestSchema validates Chrome extension and Google Meet payloads and enforces consent', () => {
  const withoutConsent = MeetingIngestSchema.safeParse({
    projectName: 'Storefront',
    meetingTitle: 'Google Meet Sync',
    meetingDate: '2026-12-06',
    sourceType: 'google_meet',
    transcriptText: SAMPLE_TRANSCRIPT,
    consentConfirmed: false,
  });
  assert.equal(withoutConsent.success, false);

  const tooShort = MeetingIngestSchema.safeParse({
    projectName: 'Storefront',
    meetingTitle: 'Short Note',
    meetingDate: '2026-12-06',
    sourceType: 'chrome_extension',
    transcriptText: 'Too short',
    consentConfirmed: true,
  });
  assert.equal(tooShort.success, false);

  const valid = MeetingIngestSchema.safeParse({
    projectName: 'Storefront',
    meetingTitle: 'Live Discovery Call',
    meetingDate: '2026-12-06',
    projectId: 7,
    sourceType: 'chrome_extension',
    fileType: 'live_capture',
    transcriptText: SAMPLE_TRANSCRIPT,
    consentConfirmed: true,
    autoAnalyze: true,
  });
  assert.equal(valid.success, true);
  if (valid.success) {
    assert.equal(valid.data.projectId, 7);
    assert.equal(valid.data.sourceType, 'chrome_extension');
    assert.equal(valid.data.autoAnalyze, true);
  }
});

test('chrome-extension/manifest.json is valid Manifest V3 with Side Panel and scoped permissions', () => {
  const manifestPath = path.resolve(process.cwd(), 'chrome-extension/manifest.json');
  const raw = fs.readFileSync(manifestPath, 'utf8');
  const manifest = JSON.parse(raw) as {
    manifest_version: number;
    permissions: string[];
    host_permissions: string[];
    side_panel?: { default_path?: string };
    background?: { service_worker?: string };
  };

  assert.equal(manifest.manifest_version, 3);
  assert.ok(manifest.permissions.includes('sidePanel'));
  assert.equal(manifest.side_panel?.default_path, 'sidepanel.html');
  assert.equal(manifest.background?.service_worker, 'background.js');
  assert.ok(manifest.host_permissions.includes('https://meet.google.com/*'));
  assert.ok(manifest.host_permissions.includes('https://*.zoom.us/*'));
  assert.ok(manifest.host_permissions.includes('https://teams.microsoft.com/*'));
  assert.ok(manifest.host_permissions.includes('https://*.onrender.com/*'));
});
