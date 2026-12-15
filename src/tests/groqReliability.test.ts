import test from 'node:test';
import assert from 'node:assert/strict';
import {
  analyzeClientRequestWithGroq,
  GroqServiceError,
  type GroqClientLike,
} from '../services/groqService.ts';
import { analyzeMeetingTranscriptWithGroq } from '../services/meetingAnalysisService.ts';

function mockClientWithHandlers(
  handlers: Array<() => Promise<string | null>>
): { client: GroqClientLike; model: string } {
  let idx = 0;
  return {
    model: 'mock-groq-model',
    client: {
      chat: {
        completions: {
          create: (async () => {
            const handler = handlers[Math.min(idx, handlers.length - 1)];
            idx += 1;
            const content = await handler();
            return {
              choices: [{ message: { content } }],
            };
          }) as unknown as GroqClientLike['chat']['completions']['create'],
        },
      },
    },
  };
}

test('analyzeClientRequestWithGroq retries once on malformed JSON and succeeds', async () => {
  const validJson = JSON.stringify({
    project_title: 'Clinic Booking Portal',
    summary: 'Online appointment portal.',
    confirmed_requirements: [
      {
        title: 'Online Booking',
        description: 'Patients book appointments online.',
        source_quote: 'book appointments online',
        category: 'Functional',
      },
    ],
    unclear_requirements: [],
    missing_information: [],
    dependencies: [],
    clarification_questions: [],
    readiness: {
      status: 'ready_for_planning',
      blocking_decisions: [],
    },
  });

  const mock = mockClientWithHandlers([
    async () => 'not valid json {{{',
    async () => validJson,
  ]);

  const result = await analyzeClientRequestWithGroq(
    'Patients should book appointments online.',
    mock
  );
  assert.equal(result.project_title, 'Clinic Booking Portal');
  assert.equal(result.confirmed_requirements.length, 1);
});

test('analyzeClientRequestWithGroq maps timeout, rate limit, auth, empty, and schema failures cleanly', async () => {
  await assert.rejects(
    () =>
      analyzeClientRequestWithGroq(
        'Test timeout request.',
        mockClientWithHandlers([
          async () => {
            throw new Error('Request timed out after 35000ms');
          },
        ])
      ),
    (err: unknown) =>
      err instanceof GroqServiceError &&
      err.statusCode === 504 &&
      err.code === 'GROQ_TIMEOUT'
  );

  await assert.rejects(
    () =>
      analyzeClientRequestWithGroq(
        'Test rate limit request.',
        mockClientWithHandlers([
          async () => {
            throw Object.assign(new Error('Rate limit exceeded'), { status: 429 });
          },
        ])
      ),
    (err: unknown) =>
      err instanceof GroqServiceError &&
      err.statusCode === 429 &&
      err.code === 'GROQ_RATE_LIMITED'
  );

  await assert.rejects(
    () =>
      analyzeClientRequestWithGroq(
        'Test auth error.',
        mockClientWithHandlers([
          async () => {
            throw Object.assign(new Error('Invalid API key'), { status: 401 });
          },
        ])
      ),
    (err: unknown) =>
      err instanceof GroqServiceError &&
      err.statusCode === 401 &&
      err.code === 'GROQ_AUTH_FAILED'
  );

  await assert.rejects(
    () =>
      analyzeClientRequestWithGroq(
        'Test empty response.',
        mockClientWithHandlers([async () => '', async () => '   '])
      ),
    (err: unknown) =>
      err instanceof GroqServiceError &&
      err.statusCode === 502 &&
      err.code === 'GROQ_EMPTY_RESPONSE'
  );

  await assert.rejects(
    () =>
      analyzeClientRequestWithGroq(
        'Test schema error.',
        mockClientWithHandlers([
          async () => JSON.stringify({ unexpected: true }),
          async () => JSON.stringify({ unexpected: true }),
        ])
      ),
    (err: unknown) =>
      err instanceof GroqServiceError &&
      err.statusCode === 502 &&
      err.code === 'SCHEMA_VALIDATION_FAILED'
  );
});

test('analyzeMeetingTranscriptWithGroq handles malformed output and rate limits cleanly', async () => {
  await assert.rejects(
    () =>
      analyzeMeetingTranscriptWithGroq(
        'Speaker: We need mobile login and Stripe checkout before launch.',
        {
          projectName: 'Storefront',
          meetingTitle: 'Kickoff',
          meetingDate: '2026-12-14',
        },
        null,
        mockClientWithHandlers([
          async () => '{bad json',
          async () => '{still bad',
        ])
      ),
    (err: unknown) =>
      err instanceof GroqServiceError &&
      err.statusCode === 502 &&
      err.code === 'MEETING_SCHEMA_FAILED'
  );
});
