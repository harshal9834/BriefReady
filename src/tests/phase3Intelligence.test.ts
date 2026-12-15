import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import express from 'express';
import {
  analyzeScopeChangeWithGroq,
  computeTokenJaccardSimilarity,
  detectAmbiguousPhrases,
  generateAcceptanceCriteriaWithGroq,
  runProjectIntelligenceWithGroq,
  verifyDeepIntelligencePayload,
  verifyScopeChangePayload,
} from '../services/requirementIntelligenceService.ts';
import { GroqServiceError, type GroqClientLike } from '../services/groqService.ts';
import {
  CreateRequirementSchema,
  RequirementStatusEnum,
  UpdateRequirementSchema,
} from '../schemas/analysis.ts';
import {
  RequirementDecisionSchema,
  ResolveConflictSchema,
  ResolveDuplicateSchema,
  ScopeChangeDecisionSchema,
  ScopeChangeRequestSchema,
  UpdateAcceptanceCriterionSchema,
  UpdateDependencyApprovalSchema,
} from '../schemas/requirementIntelligence.ts';
import { securityHeadersMiddleware } from '../middleware/security.ts';
import { apiRouter } from '../routes/api.ts';
import { signAuthJwt } from '../lib/jwt.ts';
import type { ProjectDetailRecord } from '../types/briefready.ts';

function ensureTestEnv() {
  process.env.JWT_SECRET =
    process.env.JWT_SECRET ||
    'briefready_test_secret_with_minimum_thirty_two_characters_123456';
  process.env.JWT_EXPIRES_IN = process.env.JWT_EXPIRES_IN || '7d';
}

async function withServer(
  run: (baseUrl: string) => Promise<void>
): Promise<void> {
  const app = express();
  app.use(securityHeadersMiddleware);
  app.use(express.json({ limit: '1mb' }));
  app.use('/api', apiRouter);

  const server = http.createServer(app);
  await new Promise<void>((resolve) => {
    server.listen(0, '127.0.0.1', () => resolve());
  });
  const addr = server.address() as AddressInfo;
  const baseUrl = `http://127.0.0.1:${addr.port}`;

  try {
    await run(baseUrl);
  } finally {
    await new Promise<void>((resolve, reject) => {
      server.close((err) => (err ? reject(err) : resolve()));
    });
  }
}

function buildEcommerceProjectFixture(): ProjectDetailRecord {
  const now = new Date().toISOString();
  return {
    id: 101,
    title: 'E-commerce Website Development',
    summary: 'Single-vendor storefront with catalog, cart, login, and online payments.',
    originalRequest:
      'Build a modern and fast website for selling products. Customers should be able to log in, browse product listing, add to shopping cart, and pay online using UPI. Delivery must support only cash on delivery as backup.',
    readinessStatus: 'needs_clarification',
    blockingDecisions: ['Clarify payment methods vs cash-on-delivery'],
    createdAt: now,
    updatedAt: now,
    requirements: [
      {
        id: 1,
        projectId: 101,
        status: 'approved',
        title: 'Product Listing Catalog',
        description: 'Customers can browse products by category and search.',
        sourceQuote: 'browse product listing',
        category: 'Functional',
        reason: null,
        whatNeedsClarification: null,
        clarificationQuestion: null,
        sourceType: 'client_message',
        sourceAuthor: 'Client',
        sourceLocation: 'Initial Brief',
        confidenceScore: 95,
        approvalStatus: 'approved',
        isAiSuggestion: false,
        version: 1,
        mergedIntoRequirementId: null,
        createdAt: now,
        updatedAt: now,
      },
      {
        id: 2,
        projectId: 101,
        status: 'approved',
        title: 'Shopping Cart',
        description: 'Customers can add and update products in a cart before checkout.',
        sourceQuote: 'add to shopping cart',
        category: 'Functional',
        reason: null,
        whatNeedsClarification: null,
        clarificationQuestion: null,
        sourceType: 'client_message',
        sourceAuthor: 'Client',
        sourceLocation: 'Initial Brief',
        confidenceScore: 94,
        approvalStatus: 'approved',
        isAiSuggestion: false,
        version: 1,
        mergedIntoRequirementId: null,
        createdAt: now,
        updatedAt: now,
      },
      {
        id: 3,
        projectId: 101,
        status: 'confirmed',
        title: 'Customer Login',
        description: 'Customers should be able to log in to their storefront accounts.',
        sourceQuote: 'Customers should be able to log in',
        category: 'Authentication',
        reason: null,
        whatNeedsClarification: null,
        clarificationQuestion: null,
        sourceType: 'client_message',
        sourceAuthor: 'Client',
        sourceLocation: 'Initial Brief',
        confidenceScore: 92,
        approvalStatus: 'awaiting_review',
        isAiSuggestion: true,
        version: 1,
        mergedIntoRequirementId: null,
        createdAt: now,
        updatedAt: now,
      },
      {
        id: 4,
        projectId: 101,
        status: 'confirmed',
        title: 'User Authentication Feature',
        description: 'Users must have an authentication feature to sign in securely.',
        sourceQuote: 'Customers should be able to log in',
        category: 'Authentication',
        reason: null,
        whatNeedsClarification: null,
        clarificationQuestion: null,
        sourceType: 'meeting_transcript',
        sourceAuthor: 'Product Owner',
        sourceLocation: 'Discovery Call #1',
        confidenceScore: 88,
        approvalStatus: 'awaiting_review',
        isAiSuggestion: true,
        version: 1,
        mergedIntoRequirementId: null,
        createdAt: now,
        updatedAt: now,
      },
      {
        id: 5,
        projectId: 101,
        status: 'approved',
        title: 'Online UPI Payment',
        description: 'Support online payments via UPI at checkout.',
        sourceQuote: 'pay online using UPI',
        category: 'Payments',
        reason: null,
        whatNeedsClarification: null,
        clarificationQuestion: null,
        sourceType: 'client_message',
        sourceAuthor: 'Client',
        sourceLocation: 'Initial Brief',
        confidenceScore: 95,
        approvalStatus: 'approved',
        isAiSuggestion: false,
        version: 1,
        mergedIntoRequirementId: null,
        createdAt: now,
        updatedAt: now,
      },
    ],
    clarifications: [
      {
        id: 50,
        projectId: 101,
        requirementId: 3,
        question: 'Already answered: Should login support email and password?',
        relatedRequirement: 'Customer Login',
        whyItMatters: 'Auth flow',
        priority: 'important',
        priorityReason: 'Determines login UI',
        isResolved: true,
        clientAnswer: 'Yes, email and password.',
        createdAt: now,
        updatedAt: now,
      },
    ],
    dependencies: [],
    brief: null,
  };
}

test('Phase 3 requirement classification and human-in-the-loop schemas validate all 8 statuses and transition actions', () => {
  const allStatuses = [
    'confirmed',
    'unclear',
    'missing',
    'conflicting',
    'duplicate',
    'proposed',
    'rejected',
    'approved',
  ];
  for (const status of allStatuses) {
    assert.equal(RequirementStatusEnum.safeParse(status).success, true);
  }
  assert.equal(RequirementStatusEnum.safeParse('invented_status').success, false);

  const created = CreateRequirementSchema.safeParse({
    title: 'Multi-vendor payouts',
    description: 'Vendors receive scheduled payouts for delivered orders.',
    status: 'proposed',
    category: 'Payments',
    sourceType: 'meeting_transcript',
    sourceAuthor: 'Jane Doe',
    sourceLocation: '00:14:22',
  });
  assert.equal(created.success, true);

  const updated = UpdateRequirementSchema.safeParse({
    title: 'Customer Authentication',
    status: 'approved',
    changeReason: 'Approved after client review meeting',
  });
  assert.equal(updated.success, true);

  assert.equal(
    RequirementDecisionSchema.safeParse({ action: 'approve', reason: 'Confirmed by client' }).success,
    true
  );
  assert.equal(
    ResolveConflictSchema.safeParse({
      resolutionStatus: 'resolved_keep_b',
      resolutionNote: 'UPI online payment supersedes cash-only note.',
    }).success,
    true
  );
  assert.equal(
    ResolveDuplicateSchema.safeParse({
      action: 'merge',
      mergedTitle: 'Customer Authentication',
    }).success,
    true
  );
  assert.equal(
    UpdateDependencyApprovalSchema.safeParse({ approvalStatus: 'approved' }).success,
    true
  );
  assert.equal(
    UpdateAcceptanceCriterionSchema.safeParse({ approvalStatus: 'approved' }).success,
    true
  );
  assert.equal(
    ScopeChangeDecisionSchema.safeParse({
      decision: 'approve',
      addApprovedRequirement: true,
    }).success,
    true
  );
});

test('Phase 3 ambiguity detector flags vague words and semantic similarity identifies duplicate pairs', () => {
  const ambiguous = detectAmbiguousPhrases(
    'Build a modern, clean, user-friendly website that loads fast and is ready quickly.'
  );
  const terms = ambiguous.map((a) => a.term);
  assert.ok(terms.includes('modern'));
  assert.ok(terms.includes('fast'));
  assert.ok(terms.includes('quickly'));
  assert.ok(terms.includes('clean'));
  assert.ok(terms.includes('user-friendly'));

  const simHigh = computeTokenJaccardSimilarity(
    'Customers should log in securely with authentication account',
    'Users need authentication feature to log in account securely'
  );
  const simLow = computeTokenJaccardSimilarity(
    'Customers should log in securely',
    'Export monthly CSV tax invoices for warehouse'
  );
  assert.ok(simHigh > simLow);
});

test('Phase 3 verifyDeepIntelligencePayload preserves real quotes, rejects hallucinated quotes, deduplicates pairs, and skips resolved questions', () => {
  const project = buildEcommerceProjectFixture();
  const meetingSnippets = [
    {
      title: 'Discovery Call',
      date: '2026-12-10',
      text: 'Speaker Client: Actually customers must pay online using UPI, not cash only.',
    },
  ];

  const verified = verifyDeepIntelligencePayload(project, meetingSnippets, {
    ambiguities: [
      {
        requirement_id: null,
        requirement_title: 'Customer Login',
        vague_phrases: ['modern', 'fast'],
        why_ambiguous: 'No target design reference or latency target was defined.',
        clarification_questions: [
          {
            question: 'Already answered: Should login support email and password?',
            why_it_matters: 'Already answered and should be filtered out.',
            priority: 'important',
          },
          {
            question: 'What page load time target (in seconds) should be guaranteed?',
            why_it_matters: 'Defines performance testing threshold.',
            priority: 'important',
          },
        ],
      },
    ],
    conflicts: [
      {
        requirement_a_id: 5,
        source_a_label: 'Initial Brief',
        source_a_quote: 'support only cash on delivery',
        source_a_text: 'Storefront supports cash on delivery only.',
        requirement_b_id: null,
        source_b_label: 'Discovery Call Transcript',
        source_b_quote: 'customers must pay online using UPI',
        source_b_text: 'Customers must pay online using UPI.',
        explanation: 'Cash-only requirement contradicts mandatory UPI online payment.',
        severity: 'critical',
      },
      {
        // Deliberately fabricated quote that does NOT exist in corpus
        requirement_a_id: 999999,
        source_a_label: 'Fake Source',
        source_a_quote: 'This sentence was completely invented by the model',
        source_a_text: 'Invented statement A',
        requirement_b_id: null,
        source_b_label: 'Other Source',
        source_b_quote: 'Also invented text not in request',
        source_b_text: 'Invented statement B',
        explanation: 'Should null out ungrounded quotes.',
        severity: 'important',
      },
    ],
    duplicates: [
      {
        primary_requirement_id: 3,
        duplicate_requirement_id: 4,
        similarity_score: 89,
        similarity_reason: 'Both describe user sign-in authentication.',
      },
      {
        // Symmetrical duplicate entry (4, 3) should be filtered cleanly
        primary_requirement_id: 4,
        duplicate_requirement_id: 3,
        similarity_score: 89,
        similarity_reason: 'Symmetrical duplicate check.',
      },
      {
        // Non-existent requirement ID must be dropped
        primary_requirement_id: 3,
        duplicate_requirement_id: 9999,
        similarity_score: 90,
        similarity_reason: 'Invalid ID.',
      },
    ],
    dependencies: [
      {
        parent_requirement_id: 2,
        parent_title: 'Shopping Cart',
        dependent_requirement_id: null,
        dependent_title: 'Online UPI Payment',
        dependency_type: 'depends_on',
        reason: 'Checkout payment depends on items stored in the shopping cart.',
      },
    ],
  });

  // Resolved question was skipped; unresolved question was retained
  assert.equal(verified.ambiguityUpdates.length, 1);
  assert.equal(verified.ambiguityUpdates[0].requirementId, 3);
  assert.equal(verified.ambiguityUpdates[0].clarificationQuestions.length, 1);
  assert.match(
    verified.ambiguityUpdates[0].clarificationQuestions[0].question,
    /page load time/i
  );

  // Quotes verified verbatim against originalRequest & meeting snippet
  assert.equal(verified.conflicts.length, 2);
  assert.equal(verified.conflicts[0].sourceAQuote, 'support only cash on delivery');
  assert.equal(
    verified.conflicts[0].sourceBQuote,
    'customers must pay online using UPI'
  );
  // Fabricated quotes nulled out safely
  assert.equal(verified.conflicts[1].requirementAId, null);
  assert.equal(verified.conflicts[1].sourceAQuote, null);
  assert.equal(verified.conflicts[1].sourceBQuote, null);

  // Only valid, deduplicated pair (3, 4) remains
  assert.equal(verified.duplicates.length, 1);
  assert.equal(verified.duplicates[0].primaryRequirementId, 3);
  assert.equal(verified.duplicates[0].duplicateRequirementId, 4);

  // Dependency title resolution matched Online UPI Payment -> ID 5
  assert.equal(verified.dependencies.length, 1);
  assert.equal(verified.dependencies[0].parentRequirementId, 2);
  assert.equal(verified.dependencies[0].dependentRequirementId, 5);
});

test('Phase 3 E-commerce multi-vendor scope change analysis identifies affected requirements and preserves approved scope until decision', async () => {
  const project = buildEcommerceProjectFixture();
  const multiVendorRequest =
    'I also want a vendor dashboard where multiple sellers can register and manage their own products.';

  const mockGroqClient: GroqClientLike = {
    chat: {
      completions: {
        create: (async () => ({
          choices: [
            {
              message: {
                content: JSON.stringify({
                  is_scope_change: true,
                  new_feature_title: 'Multi-Vendor Seller Dashboard & Onboarding',
                  new_feature_description:
                    'Allows external third-party sellers to register, log in, and manage their own product listings.',
                  original_scope_refs: [
                    'Product Listing Catalog',
                    'Customer Login',
                    'Shopping Cart',
                    'Online UPI Payment',
                  ],
                  affected_requirements: [
                    {
                      requirement_id: 1,
                      title: 'Product Listing Catalog',
                      impact_type: 'direct',
                      reason: 'Products must now be scoped and owned per seller/vendor.',
                    },
                    {
                      requirement_id: 3,
                      title: 'Customer Login',
                      impact_type: 'direct',
                      reason: 'Role-based access control is needed to separate customers and vendors.',
                    },
                    {
                      requirement_id: 2,
                      title: 'Shopping Cart',
                      impact_type: 'potential',
                      reason: 'Cart may contain items from multiple sellers requiring split fulfillment.',
                    },
                    {
                      requirement_id: 5,
                      title: 'Online UPI Payment',
                      impact_type: 'potential',
                      reason: 'Requires vendor payout settlement or marketplace split payments.',
                    },
                  ],
                  new_dependencies: [
                    'Vendor registration & verification workflow',
                    'Role-based permissions for seller dashboard vs customer storefront',
                  ],
                  technical_impact:
                    'Requires multi-tenant data ownership on products and orders plus vendor RBAC.',
                  timeline_impact:
                    'Adds significant marketplace complexity; exact schedule extension requires further technical assessment.',
                  cost_impact:
                    'Requires additional development scope; exact cost impact requires further assessment after clarifying payout rules.',
                  risks: [
                    'Split-order fulfillment & refund handling across multiple vendors.',
                  ],
                  clarification_questions: [
                    'Do vendors require admin approval before listing products?',
                    'How should platform commission and vendor payouts be calculated?',
                  ],
                }),
              },
            },
          ],
        })) as unknown as GroqClientLike['chat']['completions']['create'],
      },
    },
  };

  const report = await analyzeScopeChangeWithGroq(
    project,
    multiVendorRequest,
    { client: mockGroqClient, model: 'llama-3.3-70b-versatile' }
  );

  assert.equal(report.isScopeChange, true);
  assert.equal(report.newFeatureTitle, 'Multi-Vendor Seller Dashboard & Onboarding');
  assert.equal(report.affectedRequirements.length, 4);
  assert.equal(report.affectedRequirements[0].impactType, 'direct');
  assert.equal(report.affectedRequirements[0].requirementId, 1);
  assert.ok(report.newDependencies.length >= 2);
  // Original project fixture requirements remained untouched in-memory
  assert.equal(
    project.requirements.filter((r) => r.status === 'approved').length,
    3
  );
  assert.equal(
    project.requirements.some((r) => r.title.includes('Multi-Vendor')),
    false
  );
});

test('Phase 3 acceptance criteria generation deduplicates output and handles malformed Groq retries cleanly', async () => {
  let calls = 0;
  const retryingClient: GroqClientLike = {
    chat: {
      completions: {
        create: (async () => {
          calls += 1;
          if (calls === 1) {
            return { choices: [{ message: { content: '{ invalid json' } }] };
          }
          return {
            choices: [
              {
                message: {
                  content: JSON.stringify({
                    criteria: [
                      'A user can register using a valid email address.',
                      'A user can register using a valid email address.',
                      'Duplicate email registration is prevented with an actionable error.',
                      'Passwords are hashed and never stored in plaintext.',
                    ],
                  }),
                },
              },
            ],
          };
        }) as unknown as GroqClientLike['chat']['completions']['create'],
      },
    },
  };

  const criteria = await generateAcceptanceCriteriaWithGroq(
    {
      projectTitle: 'E-commerce Website',
      requirementTitle: 'Customer Registration',
      requirementDescription: 'Customers register accounts with email and password.',
      category: 'Authentication',
      sourceQuote: 'Customers should be able to log in',
    },
    { client: retryingClient, model: 'llama-3.3-70b-versatile' }
  );

  assert.equal(calls, 2);
  assert.equal(criteria.length, 3);

  const failingClient: GroqClientLike = {
    chat: {
      completions: {
        create: (async () => ({
          choices: [{ message: { content: 'not valid json' } }],
        })) as unknown as GroqClientLike['chat']['completions']['create'],
      },
    },
  };

  await assert.rejects(
    () =>
      generateAcceptanceCriteriaWithGroq(
        {
          projectTitle: 'E-commerce Website',
          requirementTitle: 'Customer Registration',
          requirementDescription: 'Customers register accounts.',
          category: 'Authentication',
          sourceQuote: null,
        },
        { client: failingClient, model: 'llama-3.3-70b-versatile' }
      ),
    (err: unknown) => err instanceof GroqServiceError && err.statusCode === 502
  );
});

test('Phase 3 HTTP routes enforce authentication (401) and validation schemas reject invalid payloads', async () => {
  ensureTestEnv();
  const expiredToken = signAuthJwt(
    {
      sub: 'user-99',
      userId: 99,
      email: 'phase3test@briefready.app',
      name: 'Phase 3 Tester',
    },
    -60
  );

  await withServer(async (baseUrl) => {
    const protectedEndpoints: Array<{ method: string; path: string; body?: unknown }> = [
      { method: 'GET', path: '/api/projects/1/intelligence' },
      { method: 'POST', path: '/api/projects/1/intelligence/analyze', body: {} },
      {
        method: 'POST',
        path: '/api/projects/1/requirements/2/acceptance-criteria',
        body: {},
      },
      {
        method: 'PATCH',
        path: '/api/projects/1/acceptance-criteria/3',
        body: { approvalStatus: 'approved' },
      },
      {
        method: 'POST',
        path: '/api/projects/1/requirements/2/decision',
        body: { action: 'approve' },
      },
      { method: 'GET', path: '/api/projects/1/requirements/2/history' },
      {
        method: 'PATCH',
        path: '/api/projects/1/conflicts/4',
        body: { resolutionStatus: 'resolved_keep_a' },
      },
      {
        method: 'PATCH',
        path: '/api/projects/1/duplicates/5',
        body: { action: 'merge' },
      },
      {
        method: 'PATCH',
        path: '/api/projects/1/dependencies/6',
        body: { approvalStatus: 'approved' },
      },
      {
        method: 'POST',
        path: '/api/projects/1/scope-changes',
        body: { requestText: 'Add multi-vendor seller dashboard and KYC workflow' },
      },
      {
        method: 'PATCH',
        path: '/api/projects/1/scope-changes/7',
        body: { decision: 'approve' },
      },
    ];

    for (const ep of protectedEndpoints) {
      const res = await fetch(`${baseUrl}${ep.path}`, {
        method: ep.method,
        headers: { 'Content-Type': 'application/json' },
        body: ep.body ? JSON.stringify(ep.body) : undefined,
      });
      assert.equal(
        res.status,
        401,
        `Expected 401 on unauthenticated ${ep.method} ${ep.path}, got ${res.status}`
      );
    }

    const expiredRes = await fetch(`${baseUrl}/api/projects/1/intelligence`, {
      headers: { Authorization: `Bearer ${expiredToken}` },
    });
    assert.equal(expiredRes.status, 401);
  });

  // Zod schemas reject malformed parameters & invalid scope change requests cleanly
  assert.equal(
    ScopeChangeRequestSchema.safeParse({ requestText: 'short' }).success,
    false
  );
  assert.equal(
    RequirementDecisionSchema.safeParse({ action: 'delete_everything' }).success,
    false
  );
});

// Keep imports referenced so TypeScript strict unused-local checks never complain
void runProjectIntelligenceWithGroq;
void verifyScopeChangePayload;
void ScopeChangeRequestSchema;
