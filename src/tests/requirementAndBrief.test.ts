import test from 'node:test';
import assert from 'node:assert/strict';
import {
  evaluateProjectReadiness,
  findExactSourceQuote,
  verifyAndNormalizeAnalysis,
} from '../services/requirementService.ts';
import { generateInitialBriefFromAnalysis } from '../services/briefService.ts';
import { GroqAnalysisResponseSchema } from '../schemas/analysis.ts';
import {
  buildDedupKey,
  computeContentHash,
  computeScopedTranscriptHash,
} from '../lib/dedup.ts';

const CLIENT_REQUEST =
  'Build a modern website quickly with login, Stripe checkout, and 99.9% uptime performance.';

test('findExactSourceQuote matches exact, case-insensitive, smart-quoted, and rejects fabricated quotes', () => {
  assert.equal(findExactSourceQuote(CLIENT_REQUEST, 'Stripe checkout'), 'Stripe checkout');
  assert.equal(findExactSourceQuote(CLIENT_REQUEST, 'stripe checkout'), 'Stripe checkout');

  const smartQuotedSource = 'Client said \u201Cfast checkout\u201D with\nmulti-line   spacing.';
  assert.ok(
    findExactSourceQuote(smartQuotedSource, '"fast checkout" with multi-line spacing')
  );

  assert.equal(
    findExactSourceQuote(CLIENT_REQUEST, 'blockchain wallet integration'),
    null
  );
});

test('verifyAndNormalizeAnalysis verifies quotes, downgrades ungrounded claims, and deduplicates requirements', () => {
  const raw = GroqAnalysisResponseSchema.parse({
    project_title: 'Modern Website with Checkout',
    summary: 'Website with login, Stripe checkout, and uptime expectations.',
    confirmed_requirements: [
      {
        title: 'User Login',
        description: 'Users can log in.',
        source_quote: 'login',
        category: 'Authentication',
      },
      {
        title: '  user   login ',
        description: 'Duplicate login item.',
        source_quote: 'login',
        category: 'Authentication',
      },
      {
        title: 'Uptime SLA',
        description: 'Requires 99.9% uptime.',
        source_quote: '99.9% uptime performance',
        category: 'Non-Functional',
      },
      {
        title: 'Hallucinated Admin Dashboard',
        description: 'Not mentioned in request.',
        source_quote: 'full admin analytics dashboard',
        category: 'Functional',
      },
    ],
    unclear_requirements: [
      {
        title: 'Modern Website Style',
        description: 'Subjective visual target.',
        source_quote: 'modern website',
        reason: 'No brand guide provided.',
        what_needs_clarification: 'Brand colors and references.',
        clarification_question: 'Do you have reference websites?',
        category: 'Design',
      },
    ],
    missing_information: [
      {
        field: 'Target Launch Date',
        reason: 'No exact date provided.',
        clarification_question: 'What is your target launch date?',
        category: 'Planning',
      },
    ],
    dependencies: [
      {
        decision: 'Password reset method',
        related_requirement: 'User Login',
        reason: 'Auth requires recovery flow.',
      },
    ],
    clarification_questions: [
      {
        question: 'What is your target launch date?',
        related_requirement: 'Target Launch Date',
        priority: 'critical',
      },
    ],
    readiness: {
      status: 'critical_decisions_pending',
      blocking_decisions: ['Target Launch Date'],
    },
  });

  const verified = verifyAndNormalizeAnalysis(CLIENT_REQUEST, raw);
  const confirmed = verified.requirements.filter((r) => r.status === 'confirmed');
  const unclear = verified.requirements.filter((r) => r.status === 'unclear');
  const missing = verified.requirements.filter((r) => r.status === 'missing');

  assert.equal(confirmed.length, 2); // User Login (deduped) + Uptime SLA
  assert.equal(unclear.length, 2); // Modern Website Style + downgraded Hallucinated Admin Dashboard
  assert.equal(missing.length, 1);
  assert.equal(missing[0].sourceQuote, null);
  assert.equal(verified.readinessStatus, 'critical_decisions_pending');

  const brief = generateInitialBriefFromAnalysis(verified);
  assert.equal(brief.functionalRequirements.length, 1);
  assert.equal(brief.nonFunctionalRequirements.length, 1);
  assert.equal(brief.nonFunctionalRequirements[0].title, 'Uptime SLA');
  assert.ok(brief.unresolvedDecisions.length >= 3);
});

test('evaluateProjectReadiness transitions through critical -> needs_clarification -> ready_for_planning', () => {
  const blocked = evaluateProjectReadiness(
    [{ status: 'confirmed', title: 'Login' }],
    [
      {
        priority: 'critical',
        isResolved: false,
        relatedRequirement: 'Auth',
        question: 'Which SSO provider?',
      },
    ]
  );
  assert.equal(blocked.readinessStatus, 'critical_decisions_pending');

  const needsClarify = evaluateProjectReadiness(
    [{ status: 'unclear', title: 'Design' }],
    [
      {
        priority: 'critical',
        isResolved: true,
        relatedRequirement: 'Auth',
        question: 'Which SSO provider?',
      },
    ]
  );
  assert.equal(needsClarify.readinessStatus, 'needs_clarification');

  const ready = evaluateProjectReadiness(
    [{ status: 'confirmed', title: 'Login' }],
    [
      {
        priority: 'critical',
        isResolved: true,
        relatedRequirement: 'Auth',
        question: 'Which SSO provider?',
      },
    ]
  );
  assert.equal(ready.readinessStatus, 'ready_for_planning');
  assert.deepEqual(ready.blockingDecisions, []);
});

test('dedup helpers normalize whitespace/case deterministically and scope transcript hashes', () => {
  assert.equal(
    computeContentHash('Hello   world\r\nline 2 '),
    computeContentHash('Hello world\nline 2')
  );
  assert.notEqual(
    computeScopedTranscriptHash(null, 'same transcript text'),
    computeScopedTranscriptHash(42, 'same transcript text')
  );
  assert.equal(
    buildDedupKey('Confirmed', '  User   Login '),
    'confirmed::user login'
  );
});
