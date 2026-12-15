import {
  createGroqClient,
  GroqServiceError,
  type GroqClientLike,
} from './groqService.ts';
import { findExactSourceQuote } from './requirementService.ts';
import { logger } from '../lib/logger.ts';
import {
  GroqDocumentExtractSchema,
  GroqKnowledgeSearchResponseSchema,
  type GroqDocumentExtractResponse,
} from '../schemas/knowledge.ts';
import {
  buildDocumentExtractUserPrompt,
  buildKnowledgeSearchUserPrompt,
  DOCUMENT_EXTRACT_SYSTEM_PROMPT,
  KNOWLEDGE_SEARCH_SYSTEM_PROMPT,
} from '../prompts/projectKnowledge.ts';
import type {
  KnowledgeSearchCitation,
  ProjectKnowledgeItemRecord,
  ProjectKnowledgeSearchResult,
} from '../types/knowledge.ts';

const KNOWLEDGE_AI_TIMEOUT_MS = 45000;

const WEEKDAYS: Record<string, number> = {
  sunday: 0,
  sun: 0,
  monday: 1,
  mon: 1,
  tuesday: 2,
  tue: 2,
  tues: 2,
  wednesday: 3,
  wed: 3,
  thursday: 4,
  thu: 4,
  thurs: 4,
  friday: 5,
  fri: 5,
  saturday: 6,
  sat: 6,
};

const VAGUE_DEADLINE_PATTERNS = [
  /\basap\b/i,
  /\bsoon\b/i,
  /\btbd\b/i,
  /\blater\b/i,
  /\bwhenever\b/i,
  /\bsometime\b/i,
  /\bnext week\b/i,
  /\bthis week\b/i,
  /\bnext month\b/i,
  /\bend of week\b/i,
  /\beow\b/i,
];

function formatUtcIsoDate(date: Date): string {
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, '0');
  const d = String(date.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/**
 * Resolves an explicitly stated deadline relative to an explicit meetingDate (YYYY-MM-DD).
 * Never invents a date when meetingDate is missing or deadline wording is ambiguous.
 */
export function resolveActionItemDeadline(
  deadlineText: string | null | undefined,
  meetingDateStr: string | null | undefined
): {
  dueDateIso: string | null;
  needsDeadlineClarification: boolean;
} {
  const raw = deadlineText?.trim() ?? '';
  if (!raw) {
    return { dueDateIso: null, needsDeadlineClarification: false };
  }

  // 1. Direct ISO date YYYY-MM-DD in deadline string
  const isoMatch = raw.match(/\b(\d{4}-\d{2}-\d{2})\b/);
  if (isoMatch) {
    const parsed = new Date(`${isoMatch[1]}T00:00:00.000Z`);
    if (!Number.isNaN(parsed.getTime())) {
      return { dueDateIso: isoMatch[1], needsDeadlineClarification: false };
    }
  }

  // Check if reference meeting date is a valid YYYY-MM-DD
  const refMatch = meetingDateStr?.trim().match(/^(\d{4}-\d{2}-\d{2})$/);
  const refDate = refMatch ? new Date(`${refMatch[1]}T00:00:00.000Z`) : null;
  const hasValidRefDate = refDate !== null && !Number.isNaN(refDate.getTime());

  if (/\btoday\b/i.test(raw) && hasValidRefDate && refDate) {
    return {
      dueDateIso: formatUtcIsoDate(refDate),
      needsDeadlineClarification: false,
    };
  }

  if (/\btomorrow\b/i.test(raw) && hasValidRefDate && refDate) {
    const next = new Date(refDate.getTime() + 86_400_000);
    return {
      dueDateIso: formatUtcIsoDate(next),
      needsDeadlineClarification: false,
    };
  }

  // 2. Explicit weekday e.g. "Friday", "by Friday", "next Monday"
  const weekdayMatch = raw.match(
    /\b(next\s+)?(sunday|sun|monday|mon|tuesday|tue|tues|wednesday|wed|thursday|thu|thurs|friday|fri|saturday|sat)\b/i
  );
  if (weekdayMatch) {
    if (!hasValidRefDate || !refDate) {
      return { dueDateIso: null, needsDeadlineClarification: true };
    }
    const targetDow = WEEKDAYS[weekdayMatch[2].toLowerCase()];
    const refDow = refDate.getUTCDay();
    let deltaDays = (targetDow - refDow + 7) % 7;
    if (deltaDays === 0) deltaDays = 7;
    if (weekdayMatch[1] && deltaDays <= 7 && targetDow >= refDow) {
      deltaDays += 7;
    }
    const targetDate = new Date(refDate.getTime() + deltaDays * 86_400_000);
    return {
      dueDateIso: formatUtcIsoDate(targetDate),
      needsDeadlineClarification: false,
    };
  }

  // 3. Explicit calendar date string like "Dec 20, 2026" or "20 Dec 2026"
  const parsedCalendar = new Date(raw);
  if (/\b20\d{2}\b/.test(raw) && !Number.isNaN(parsedCalendar.getTime())) {
    return {
      dueDateIso: formatUtcIsoDate(parsedCalendar),
      needsDeadlineClarification: false,
    };
  }

  // 4. Vague wording or unresolvable deadline -> mark for clarification instead of inventing
  if (VAGUE_DEADLINE_PATTERNS.some((re) => re.test(raw))) {
    return { dueDateIso: null, needsDeadlineClarification: true };
  }

  return { dueDateIso: null, needsDeadlineClarification: true };
}

function tokenizeSearchText(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((t) => t.length >= 2);
}

const STOP_WORDS = new Set([
  'the',
  'and',
  'for',
  'with',
  'from',
  'that',
  'this',
  'what',
  'when',
  'where',
  'which',
  'who',
  'did',
  'was',
  'were',
  'are',
  'how',
  'about',
  'into',
  'have',
  'has',
  'had',
  'still',
  'can',
]);

export function rankKnowledgeItemsForQuery(
  query: string,
  items: ProjectKnowledgeItemRecord[],
  limit = 14
): Array<{ item: ProjectKnowledgeItemRecord; score: number }> {
  const normalizedQuery = query.trim().toLowerCase();
  const queryTokens = tokenizeSearchText(query).filter((t) => !STOP_WORDS.has(t));
  const fallbackTokens =
    queryTokens.length > 0 ? queryTokens : tokenizeSearchText(query);

  if (fallbackTokens.length === 0) {
    return [];
  }

  const scored: Array<{ item: ProjectKnowledgeItemRecord; score: number }> = [];

  for (const item of items) {
    const titleLower = item.title.toLowerCase();
    const contentLower = item.content.toLowerCase();
    const quoteLower = (item.sourceQuote ?? '').toLowerCase();
    const metaLower = `${item.sourceType} ${item.sourceAuthor ?? ''} ${item.sourceLocation ?? ''} ${item.approvalStatus}`.toLowerCase();
    const haystack = `${titleLower} ${contentLower} ${quoteLower} ${metaLower}`;

    let score = 0;
    if (normalizedQuery.length >= 4 && haystack.includes(normalizedQuery)) {
      score += 8;
    }

    let matchedTokenCount = 0;
    for (const tok of fallbackTokens) {
      let tokenHit = false;
      if (titleLower.includes(tok)) {
        score += 3;
        tokenHit = true;
      }
      if (quoteLower.includes(tok)) {
        score += 2.5;
        tokenHit = true;
      }
      if (contentLower.includes(tok)) {
        score += 1.5;
        tokenHit = true;
      }
      if (metaLower.includes(tok)) {
        score += 1;
        tokenHit = true;
      }
      if (tokenHit) matchedTokenCount += 1;
    }

    // Intent-aligned boosts for common PM questions
    if (
      /pending|approval|awaiting/i.test(query) &&
      (item.approvalStatus === 'awaiting_review' ||
        item.approvalStatus === 'pending' ||
        item.approvalStatus === 'ai_suggested')
    ) {
      score += 2.5;
    }
    if (
      /approved/i.test(query) &&
      item.approvalStatus === 'approved'
    ) {
      score += 2.5;
    }
    if (
      /unclear|missing|ambiguous|question/i.test(query) &&
      (item.sourceType === 'clarification' ||
        contentLower.includes('unclear') ||
        contentLower.includes('missing'))
    ) {
      score += 2;
    }
    if (
      /scope|change|expansion|expand/i.test(query) &&
      item.sourceType === 'scope_change'
    ) {
      score += 2;
    }
    if (
      /action|owner|responsible|deadline|due|who/i.test(query) &&
      item.sourceType === 'action_item'
    ) {
      score += 2.5;
    }
    if (
      /decision|decided|agreed/i.test(query) &&
      (item.sourceType === 'decision' || item.sourceType === 'scope_change')
    ) {
      score += 2;
    }

    if (score >= 1.5 && (matchedTokenCount >= 1 || score >= 3)) {
      scored.push({ item, score });
    }
  }

  return scored
    .sort((a, b) => b.score - a.score)
    .slice(0, limit);
}

function mapKnowledgeGroqError(error: unknown): GroqServiceError {
  if (error instanceof GroqServiceError) return error;
  const status =
    typeof error === 'object' && error !== null && 'status' in error
      ? Number((error as { status?: number }).status)
      : undefined;
  const message =
    error instanceof Error ? error.message : 'Groq AI request failed.';

  if (status === 429 || /rate limit/i.test(message)) {
    return new GroqServiceError(
      'Groq API rate limit reached. Please wait a moment and retry.',
      429,
      'GROQ_RATE_LIMIT'
    );
  }
  if (/timeout|timed out|abort/i.test(message)) {
    return new GroqServiceError(
      'Groq AI search timed out. Please try again.',
      504,
      'GROQ_TIMEOUT'
    );
  }
  return new GroqServiceError(
    `Knowledge AI service error: ${message}`,
    502,
    'GROQ_KNOWLEDGE_ERROR'
  );
}

async function callGroqKnowledgeJson<T>(
  systemPrompt: string,
  userPrompt: string,
  schema: { safeParse: (data: unknown) => { success: boolean; data?: T; error?: { issues?: Array<{ message: string }> } } },
  groqOverride?: { client: GroqClientLike; model: string }
): Promise<T> {
  const { client, model } = groqOverride ?? createGroqClient();
  let lastError: unknown;

  for (let attempt = 1; attempt <= 2; attempt++) {
    try {
      const completion = await client.chat.completions.create(
        {
          model,
          messages: [
            { role: 'system', content: systemPrompt },
            { role: 'user', content: userPrompt },
          ],
          response_format: { type: 'json_object' },
          temperature: 0.1,
        },
        { timeout: KNOWLEDGE_AI_TIMEOUT_MS }
      );

      const content = completion.choices[0]?.message?.content;
      if (!content || !content.trim()) {
        throw new Error('Empty response returned by Groq model.');
      }

      const parsedJson = JSON.parse(content);
      const validated = schema.safeParse(parsedJson);
      if (validated.success && validated.data !== undefined) {
        return validated.data;
      }

      lastError = new Error(
        validated.error?.issues?.[0]?.message || 'Schema validation failed.'
      );
      logger.warn('Phase 4 Groq response failed schema validation', {
        attempt,
        error: lastError instanceof Error ? lastError.message : 'unknown',
      });
    } catch (err) {
      lastError = err;
      const mapped = mapKnowledgeGroqError(err);
      if (mapped.statusCode === 429 || mapped.statusCode === 401) {
        throw mapped;
      }
    }
  }

  throw mapKnowledgeGroqError(lastError);
}

export async function answerProjectKnowledgeQueryWithGroq(
  projectTitle: string,
  query: string,
  allProjectItems: ProjectKnowledgeItemRecord[],
  ftsPreferredIds: number[] = [],
  groqOverride?: { client: GroqClientLike; model: string }
): Promise<ProjectKnowledgeSearchResult> {
  // Combine FTS DB matches + deterministic hybrid ranking strictly scoped to allProjectItems
  const itemById = new Map(allProjectItems.map((i) => [i.id, i]));
  const hybridRanked = rankKnowledgeItemsForQuery(query, allProjectItems, 14);
  const combinedMap = new Map<number, ProjectKnowledgeItemRecord>();

  for (const id of ftsPreferredIds) {
    const found = itemById.get(id);
    if (found) combinedMap.set(found.id, found);
  }
  for (const { item } of hybridRanked) {
    if (!combinedMap.has(item.id)) {
      combinedMap.set(item.id, item);
    }
  }

  const matchedItems = Array.from(combinedMap.values()).slice(0, 14);
  if (matchedItems.length === 0) {
    return {
      query,
      answer:
        'The available project knowledge does not contain information related to your question.',
      grounded: false,
      noAnswerReason: 'No matching project knowledge records were found.',
      citations: [],
      matchedItems: [],
    };
  }

  const userPrompt = buildKnowledgeSearchUserPrompt(
    projectTitle,
    query,
    matchedItems
  );
  const raw = await callGroqKnowledgeJson(
    KNOWLEDGE_SEARCH_SYSTEM_PROMPT,
    userPrompt,
    GroqKnowledgeSearchResponseSchema,
    groqOverride
  );

  const matchedById = new Map(matchedItems.map((m) => [m.id, m]));
  const verifiedCitations: KnowledgeSearchCitation[] = [];
  const seenCitations = new Set<number>();

  for (const cite of raw.citations) {
    const item = matchedById.get(cite.knowledge_item_id);
    if (!item || seenCitations.has(item.id)) continue;
    seenCitations.add(item.id);

    const corpus = `${item.title}\n${item.content}\n${item.sourceQuote ?? ''}`;
    const verifiedQuote = cite.quote
      ? findExactSourceQuote(corpus, cite.quote) ?? item.sourceQuote
      : item.sourceQuote;

    verifiedCitations.push({
      knowledgeItemId: item.id,
      sourceType: item.sourceType,
      title: item.title,
      quote: verifiedQuote,
      sourceLocation: item.sourceLocation,
      sourceAuthor: item.sourceAuthor,
      timestamp: item.createdAt,
    });
  }

  const isGrounded = raw.grounded && verifiedCitations.length > 0;
  return {
    query,
    answer: isGrounded
      ? raw.answer
      : raw.no_answer_reason ||
        'The available project knowledge does not contain a verifiable answer to this question.',
    grounded: isGrounded,
    noAnswerReason: isGrounded
      ? null
      : raw.no_answer_reason ||
        'Insufficient grounded evidence across project requirements, meetings, or documents.',
    citations: verifiedCitations,
    matchedItems,
  };
}

export async function extractKnowledgeFromDocumentWithGroq(
  input: {
    projectTitle: string;
    existingRequirementTitles: string[];
    documentTitle: string;
    documentText: string;
  },
  groqOverride?: { client: GroqClientLike; model: string }
): Promise<GroqDocumentExtractResponse> {
  const userPrompt = buildDocumentExtractUserPrompt(input);
  const raw = await callGroqKnowledgeJson(
    DOCUMENT_EXTRACT_SYSTEM_PROMPT,
    userPrompt,
    GroqDocumentExtractSchema,
    groqOverride
  );

  return {
    requirements: raw.requirements.map((r) => ({
      ...r,
      source_quote: findExactSourceQuote(input.documentText, r.source_quote),
    })),
    decisions: raw.decisions.map((d) => ({
      ...d,
      source_quote: findExactSourceQuote(input.documentText, d.source_quote),
    })),
    action_items: raw.action_items.map((a) => ({
      ...a,
      evidence_quote: findExactSourceQuote(input.documentText, a.evidence_quote),
    })),
    questions: raw.questions,
  };
}
