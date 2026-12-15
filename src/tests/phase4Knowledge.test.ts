import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import express from 'express';
import {
  chunkArray,
  KNOWLEDGE_BATCH_SIZE,
} from '../db/knowledgeRepo.ts';
import {
  answerProjectKnowledgeQueryWithGroq,
  extractKnowledgeFromDocumentWithGroq,
  rankKnowledgeItemsForQuery,
  resolveActionItemDeadline,
} from '../services/projectKnowledgeService.ts';
import {
  AddKnowledgeDocumentSchema,
  CreateActionItemSchema,
  CreateDecisionSchema,
  CreateKnowledgeLinkSchema,
  KnowledgeSearchRequestSchema,
  UpdateActionItemSchema,
  UpdateDecisionSchema,
} from '../schemas/knowledge.ts';
import { securityHeadersMiddleware } from '../middleware/security.ts';
import { apiRouter } from '../routes/api.ts';
import { signAuthJwt } from '../lib/jwt.ts';
import { buildAppUrl, parseAppUrl } from '../lib/urlState.ts';
import type { GroqClientLike } from '../services/groqService.ts';
import type { ProjectKnowledgeItemRecord } from '../types/knowledge.ts';

function ensureTestEnv() {
  process.env.JWT_SECRET =
    process.env.JWT_SECRET ||
    'briefready_test_secret_with_minimum_thirty_two_characters_123456';
  process.env.JWT_EXPIRES_IN = process.env.JWT_EXPIRES_IN || '7d';
}

async function withServer(run: (baseUrl: string) => Promise<void>) {
  const app = express();
  app.use(securityHeadersMiddleware);
  app.use(express.json({ limit: '1mb' }));
  app.use('/api', apiRouter);

  const server = http.createServer(app);
  await new Promise<void>((resolve) =>
    server.listen(0, '127.0.0.1', () => resolve())
  );
  const addr = server.address() as AddressInfo;
  const baseUrl = `http://127.0.0.1:${addr.port}`;

  try {
    await run(baseUrl);
  } finally {
    await new Promise<void>((resolve, reject) =>
      server.close((err) => (err ? reject(err) : resolve()))
    );
  }
}

function buildKnowledgeFixture(): ProjectKnowledgeItemRecord[] {
  const now = '2026-12-14T10:00:00.000Z';
  return [
    {
      id: 1,
      projectId: 13,
      sourceType: 'client_request',
      sourceRecordId: 13,
      title: 'Original Client Request: E-commerce Website',
      content: 'Single-seller clothing store with shopping cart and online UPI payment.',
      sourceQuote: 'Single-seller clothing store with shopping cart',
      sourceAuthor: 'Client',
      sourceLocation: 'Initial Project Request',
      approvalStatus: 'approved',
      isAiSuggestion: false,
      confidenceScore: 100,
      metadata: {},
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 2,
      projectId: 13,
      sourceType: 'requirement',
      sourceRecordId: 88,
      title: 'Online Payment Integration',
      content: '[APPROVED · Payments] Support UPI and card checkout for customer orders.',
      sourceQuote: 'online UPI payment',
      sourceAuthor: 'Client',
      sourceLocation: 'Discovery Call #1',
      approvalStatus: 'approved',
      isAiSuggestion: false,
      confidenceScore: 95,
      metadata: {},
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 3,
      projectId: 13,
      sourceType: 'action_item',
      sourceRecordId: 40,
      title: 'Action Item: Share product images',
      content:
        'Task: Share product images\nAssigned to: Rahul\nDeadline: Friday (Resolved date: 2026-12-18)\nStatus: pending',
      sourceQuote: 'Rahul will share the product images by Friday.',
      sourceAuthor: 'Rahul',
      sourceLocation: 'Discovery Meeting (2026-12-14) @ 00:12:15',
      approvalStatus: 'awaiting_review',
      isAiSuggestion: true,
      confidenceScore: 90,
      metadata: {},
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 4,
      projectId: 13,
      sourceType: 'scope_change',
      sourceRecordId: 7,
      title: 'Scope Change: Multi-vendor seller marketplace',
      content:
        'Allows multiple sellers to register and manage their own products. Status: awaiting_review.',
      sourceQuote: 'I also want multiple sellers to register and manage their products.',
      sourceAuthor: 'Client Scope Request',
      sourceLocation: 'Scope Change #7',
      approvalStatus: 'awaiting_review',
      isAiSuggestion: true,
      confidenceScore: 90,
      metadata: {},
      createdAt: now,
      updatedAt: now,
    },
  ];
}

test('Phase 4 resolveActionItemDeadline resolves explicit relative dates and flags ambiguous deadlines safely', () => {
  // 2026-12-14 is Monday -> "by Friday" resolves deterministically to 2026-12-18
  const fridayResolved = resolveActionItemDeadline('by Friday', '2026-12-14');
  assert.equal(fridayResolved.dueDateIso, '2026-12-18');
  assert.equal(fridayResolved.needsDeadlineClarification, false);

  const explicitIso = resolveActionItemDeadline('2026-12-22', null);
  assert.equal(explicitIso.dueDateIso, '2026-12-22');
  assert.equal(explicitIso.needsDeadlineClarification, false);

  const tomorrowResolved = resolveActionItemDeadline('tomorrow', '2026-12-14');
  assert.equal(tomorrowResolved.dueDateIso, '2026-12-15');
  assert.equal(tomorrowResolved.needsDeadlineClarification, false);

  // Without meetingDate, "by Friday" must NOT guess a date
  const missingRef = resolveActionItemDeadline('by Friday', null);
  assert.equal(missingRef.dueDateIso, null);
  assert.equal(missingRef.needsDeadlineClarification, true);

  // Vague wording must trigger clarification cleanly
  const asap = resolveActionItemDeadline('ASAP', '2026-12-14');
  assert.equal(asap.dueDateIso, null);
  assert.equal(asap.needsDeadlineClarification, true);
});

test('Phase 4 schemas validate knowledge docs, search, links, decisions, and action items cleanly', () => {
  assert.equal(
    AddKnowledgeDocumentSchema.safeParse({
      sourceType: 'client_request',
      title: 'Email Follow-up',
      content: 'Rahul will share the product images by Friday using Google Drive.',
      autoExtract: true,
    }).success,
    true
  );
  assert.equal(
    KnowledgeSearchRequestSchema.safeParse({ query: 'a' }).success,
    false
  );
  assert.equal(
    CreateKnowledgeLinkSchema.safeParse({
      sourceKind: 'requirement',
      sourceLabel: 'Online Payment',
      relationType: 'depends_on',
      targetKind: 'requirement',
      targetLabel: 'Shopping Cart',
    }).success,
    true
  );
  assert.equal(
    CreateDecisionSchema.safeParse({
      title: 'Use UPI as primary payment option',
      description: 'Confirmed with client during discovery meeting.',
      decisionType: 'scope',
    }).success,
    true
  );
  assert.equal(
    UpdateDecisionSchema.safeParse({
      action: 'supersede',
      reason: 'Replaced by multi-gateway decision',
    }).success,
    true
  );
  assert.equal(
    CreateActionItemSchema.safeParse({
      task: 'Share product images',
      owner: 'Rahul',
      deadline: 'by Friday',
      priority: 'high',
    }).success,
    true
  );
  assert.equal(
    UpdateActionItemSchema.safeParse({ status: 'completed' }).success,
    true
  );
});

test('Phase 4 project-specific AI search grounds citations strictly in retrieved records and handles ungrounded queries honestly', async () => {
  const items = buildKnowledgeFixture();

  const rankedPayment = rankKnowledgeItemsForQuery(
    'What did the client say about payment integration?',
    items
  );
  assert.ok(rankedPayment.length >= 1);
  assert.equal(rankedPayment[0].item.id, 2);

  const mockGroq: GroqClientLike = {
    chat: {
      completions: {
        create: (async () => ({
          choices: [
            {
              message: {
                content: JSON.stringify({
                  answer:
                    'Rahul is responsible for sharing the product images by Friday (2026-12-18), recorded from the Discovery Meeting.',
                  grounded: true,
                  citations: [
                    {
                      knowledge_item_id: 3,
                      quote: 'Rahul will share the product images by Friday.',
                    },
                    {
                      // Out-of-scope fabricated ID must be filtered out
                      knowledge_item_id: 99999,
                      quote: 'Invented quote',
                    },
                  ],
                  no_answer_reason: null,
                }),
              },
            },
          ],
        })) as unknown as GroqClientLike['chat']['completions']['create'],
      },
    },
  };

  const searchRes = await answerProjectKnowledgeQueryWithGroq(
    'E-commerce Website',
    'Who is responsible for providing product images and when?',
    items,
    [],
    { client: mockGroq, model: 'llama-3.3-70b-versatile' }
  );

  assert.equal(searchRes.grounded, true);
  assert.equal(searchRes.citations.length, 1);
  assert.equal(searchRes.citations[0].knowledgeItemId, 3);
  assert.equal(
    searchRes.citations[0].quote,
    'Rahul will share the product images by Friday.'
  );
  assert.equal(
    searchRes.citations[0].sourceLocation,
    'Discovery Meeting (2026-12-14) @ 00:12:15'
  );

  // Completely unrelated question must return grounded: false without calling invented info
  const emptyRes = await answerProjectKnowledgeQueryWithGroq(
    'E-commerce Website',
    'Quantum cryptography satellite launch?',
    items,
    [],
    { client: mockGroq, model: 'llama-3.3-70b-versatile' }
  );
  assert.equal(emptyRes.grounded, false);
  assert.equal(emptyRes.citations.length, 0);
});

test('Phase 4 chunkArray splits large knowledge batches safely below PostgreSQL parameter limits', () => {
  assert.equal(KNOWLEDGE_BATCH_SIZE, 100);
  assert.deepEqual(chunkArray([]), []);

  const items255 = Array.from({ length: 255 }, (_, i) => i + 1);
  const chunks = chunkArray(items255, KNOWLEDGE_BATCH_SIZE);
  assert.equal(chunks.length, 3);
  assert.equal(chunks[0].length, 100);
  assert.equal(chunks[1].length, 100);
  assert.equal(chunks[2].length, 55);
  assert.deepEqual(chunks.flat(), items255);
});

test('Phase 4 extractKnowledgeFromDocumentWithGroq verifies verbatim quotes and flags scope expansion proposals', async () => {
  const docText =
    'Client Email: We also want multiple sellers to register and manage their own products. Rahul will share vendor onboarding PDFs tomorrow.';

  const mockGroq: GroqClientLike = {
    chat: {
      completions: {
        create: (async () => ({
          choices: [
            {
              message: {
                content: JSON.stringify({
                  requirements: [
                    {
                      title: 'Multi-Vendor Seller Registration',
                      description: 'Multiple sellers can register and manage products.',
                      category: 'Vendors',
                      source_quote:
                        'multiple sellers to register and manage their own products',
                      is_potential_scope_change: true,
                    },
                  ],
                  decisions: [],
                  action_items: [
                    {
                      task: 'Share vendor onboarding PDFs',
                      owner: 'Rahul',
                      deadline: 'tomorrow',
                      priority: 'medium',
                      evidence_quote:
                        'Rahul will share vendor onboarding PDFs tomorrow.',
                    },
                  ],
                  questions: [
                    {
                      question: 'Do sellers require admin approval before listing items?',
                      related_requirement: 'Multi-Vendor Seller Registration',
                      why_it_matters: 'Defines vendor moderation controls.',
                      priority: 'critical',
                    },
                  ],
                }),
              },
            },
          ],
        })) as unknown as GroqClientLike['chat']['completions']['create'],
      },
    },
  };

  const extracted = await extractKnowledgeFromDocumentWithGroq(
    {
      projectTitle: 'E-commerce Website',
      existingRequirementTitles: ['Single Seller Storefront'],
      documentTitle: 'Client Expansion Email',
      documentText: docText,
    },
    { client: mockGroq, model: 'llama-3.3-70b-versatile' }
  );

  assert.equal(extracted.requirements.length, 1);
  assert.equal(extracted.requirements[0].is_potential_scope_change, true);
  assert.equal(
    extracted.requirements[0].source_quote,
    'multiple sellers to register and manage their own products'
  );
  assert.equal(extracted.action_items.length, 1);
  assert.equal(extracted.action_items[0].owner, 'Rahul');
});

test('Phase 4 URL routing supports Project Knowledge view cleanly and HTTP routes reject unauthenticated requests with 401', async () => {
  ensureTestEnv();
  const parsed = parseAppUrl('/workspace', '?view=knowledge&projectId=13');
  assert.equal(parsed.view, 'knowledge');
  assert.equal(parsed.projectId, 13);
  assert.equal(buildAppUrl(parsed), '/workspace?view=knowledge&projectId=13');

  const expiredToken = signAuthJwt(
    {
      sub: 'user-99',
      userId: 99,
      email: 'phase4test@briefready.app',
      name: 'Phase 4 Tester',
    },
    -60
  );

  await withServer(async (baseUrl) => {
    const endpoints: Array<{ method: string; path: string; body?: unknown }> = [
      { method: 'GET', path: '/api/projects/13/knowledge' },
      { method: 'POST', path: '/api/projects/13/knowledge/sync', body: {} },
      {
        method: 'PATCH',
        path: '/api/projects/13/knowledge/meta',
        body: { clientName: 'Acme' },
      },
      {
        method: 'POST',
        path: '/api/projects/13/knowledge/items',
        body: {
          title: 'Doc',
          content: 'Long enough document text content for testing.',
        },
      },
      {
        method: 'POST',
        path: '/api/projects/13/knowledge/search',
        body: { query: 'payment integration' },
      },
      {
        method: 'POST',
        path: '/api/projects/13/knowledge/links',
        body: {
          sourceKind: 'requirement',
          sourceLabel: 'Cart',
          relationType: 'related_to',
          targetKind: 'requirement',
          targetLabel: 'Payment',
        },
      },
      {
        method: 'POST',
        path: '/api/projects/13/decisions',
        body: { title: 'Test', description: 'Decision description here.' },
      },
      {
        method: 'PATCH',
        path: '/api/projects/13/decisions/1',
        body: { action: 'approve' },
      },
      { method: 'GET', path: '/api/projects/13/decisions/1/history' },
      {
        method: 'POST',
        path: '/api/projects/13/action-items',
        body: { task: 'Share files', priority: 'medium' },
      },
      {
        method: 'PATCH',
        path: '/api/projects/13/action-items/1',
        body: { status: 'completed' },
      },
    ];

    for (const ep of endpoints) {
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

    const expRes = await fetch(`${baseUrl}/api/projects/13/knowledge`, {
      headers: { Authorization: `Bearer ${expiredToken}` },
    });
    assert.equal(expRes.status, 401);
  });
});
