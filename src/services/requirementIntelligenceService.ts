import {
  createGroqClient,
  GroqServiceError,
  type GroqClientLike,
} from './groqService.ts';
import { findExactSourceQuote } from './requirementService.ts';
import { buildDedupKey } from '../lib/dedup.ts';
import { logger } from '../lib/logger.ts';
import {
  GroqAcceptanceCriteriaResponseSchema,
  GroqDeepIntelligenceResponseSchema,
  GroqScopeChangeResponseSchema,
  type GroqAcceptanceCriteriaResponse,
  type GroqDeepIntelligenceResponse,
  type GroqScopeChangeResponse,
} from '../schemas/requirementIntelligence.ts';
import {
  ACCEPTANCE_CRITERIA_SYSTEM_PROMPT,
  DEEP_INTELLIGENCE_SYSTEM_PROMPT,
  SCOPE_CHANGE_SYSTEM_PROMPT,
  buildAcceptanceCriteriaUserPrompt,
  buildDeepIntelligenceUserPrompt,
  buildScopeChangeUserPrompt,
} from '../prompts/requirementIntelligence.ts';
import type {
  ClarificationPriority,
  DependencyEdgeType,
  ProjectDetailRecord,
  RequirementRecord,
  ScopeChangeAffectedItem,
} from '../types/briefready.ts';

const INTELLIGENCE_TIMEOUT_MS = 45000;

const VAGUE_TERM_PATTERNS: Array<{ term: string; probe: string }> = [
  {
    term: 'modern',
    probe: 'Ask for reference designs, brand guidelines, or UI component expectations.',
  },
  {
    term: 'fast',
    probe: 'Clarify target page load time (e.g., LCP), expected concurrent users, and SLA.',
  },
  {
    term: 'quickly',
    probe: 'Clarify exact target launch date, MVP milestones, and deadline flexibility.',
  },
  {
    term: 'clean',
    probe: 'Ask for visual layout examples or branding preferences.',
  },
  {
    term: 'scalable',
    probe: 'Clarify expected traffic growth, data volume, and concurrency targets.',
  },
  {
    term: 'simple',
    probe: 'Confirm which exact workflow steps must be included vs omitted.',
  },
  {
    term: 'user-friendly',
    probe: 'Clarify target user personas, accessibility standards, and key UX flows.',
  },
  {
    term: 'flexible',
    probe: 'Clarify which exact parameters or rules must be configurable.',
  },
];

export function detectAmbiguousPhrases(text: string): Array<{
  term: string;
  probe: string;
}> {
  const lower = text.toLowerCase();
  const matches: Array<{ term: string; probe: string }> = [];
  for (const entry of VAGUE_TERM_PATTERNS) {
    const regex = new RegExp(`\\b${entry.term}\\b`, 'i');
    if (regex.test(lower)) {
      matches.push(entry);
    }
  }
  return matches;
}

export function computeTokenJaccardSimilarity(a: string, b: string): number {
  const tokenize = (s: string) =>
    new Set(
      s
        .toLowerCase()
        .replace(/[^a-z0-9\s]/g, ' ')
        .split(/\s+/)
        .filter((t) => t.length >= 3)
    );
  const setA = tokenize(a);
  const setB = tokenize(b);
  if (setA.size === 0 || setB.size === 0) return 0;
  let intersection = 0;
  for (const tok of setA) {
    if (setB.has(tok)) intersection += 1;
  }
  const union = setA.size + setB.size - intersection;
  return union === 0 ? 0 : Math.round((intersection / union) * 100);
}

function extractJsonObject(rawContent: string): unknown {
  const trimmed = rawContent.trim();
  const withoutFences = trimmed
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();
  try {
    return JSON.parse(withoutFences);
  } catch {
    const first = withoutFences.indexOf('{');
    const last = withoutFences.lastIndexOf('}');
    if (first !== -1 && last > first) {
      return JSON.parse(withoutFences.slice(first, last + 1));
    }
    throw new GroqServiceError(
      'The AI model returned an invalid JSON payload. Please retry.',
      502,
      'INVALID_JSON_RESPONSE'
    );
  }
}

async function callGroqJsonWithSchema<T>(
  systemPrompt: string,
  userPrompt: string,
  schema: { safeParse: (d: unknown) => { success: true; data: T } | { success: false; error: { issues: Array<{ message?: string }> } } },
  groqOverride?: { client: GroqClientLike; model: string }
): Promise<T> {
  const { client, model } = groqOverride ?? createGroqClient(INTELLIGENCE_TIMEOUT_MS);

  let lastErr: string | null = null;
  for (let attempt = 1; attempt <= 2; attempt++) {
    let completion;
    try {
      completion = await client.chat.completions.create({
        model,
        temperature: 0.1,
        max_tokens: 4096,
        response_format: { type: 'json_object' },
        messages: [
          { role: 'system', content: systemPrompt },
          {
            role: 'user',
            content:
              attempt === 1
                ? userPrompt
                : `${userPrompt}\n\nIMPORTANT: Your previous response was malformed or incomplete. Return ONLY strictly valid JSON matching the exact schema.`,
          },
        ],
      });
    } catch (err: unknown) {
      const status =
        typeof err === 'object' && err !== null && 'status' in err
          ? Number((err as { status?: number }).status)
          : undefined;
      const msg =
        err instanceof Error ? err.message.toLowerCase() : String(err).toLowerCase();

      if (status === 401 || status === 403 || msg.includes('api key')) {
        throw new GroqServiceError(
          'Your Groq API key was rejected. Please verify GROQ_API_KEY.',
          401,
          'GROQ_AUTH_FAILED'
        );
      }
      if (status === 429 || msg.includes('rate limit')) {
        throw new GroqServiceError(
          'Groq API rate limit reached. Please wait a moment and retry.',
          429,
          'GROQ_RATE_LIMITED'
        );
      }
      if (msg.includes('timeout') || msg.includes('timed out') || msg.includes('abort')) {
        throw new GroqServiceError(
          'Groq AI request timed out. Please retry.',
          504,
          'GROQ_TIMEOUT'
        );
      }
      throw new GroqServiceError(
        'Unable to reach the Groq AI service right now.',
        502,
        'GROQ_NETWORK_ERROR'
      );
    }

    const rawText = completion.choices?.[0]?.message?.content;
    if (!rawText || !rawText.trim()) {
      lastErr = 'Empty response from Groq';
      continue;
    }

    try {
      const parsed = extractJsonObject(rawText);
      const validated = schema.safeParse(parsed);
      if (validated.success) {
        return validated.data;
      }
      lastErr = validated.error.issues[0]?.message || 'Schema validation failed';
    } catch {
      lastErr = 'Malformed JSON response';
    }
  }

  logger.warn('Phase 3 Groq intelligence schema validation failed', { lastErr });
  throw new GroqServiceError(
    'The AI model returned an incomplete intelligence report. Please retry.',
    502,
    'INTELLIGENCE_SCHEMA_FAILED'
  );
}

export interface VerifiedDeepIntelligenceResult {
  ambiguityUpdates: Array<{
    requirementId: number | null;
    requirementTitle: string;
    vaguePhrases: string[];
    whyAmbiguous: string;
    clarificationQuestions: Array<{
      question: string;
      relatedRequirement: string;
      whyItMatters: string;
      priority: ClarificationPriority;
    }>;
  }>;
  conflicts: Array<{
    requirementAId: number | null;
    sourceALabel: string;
    sourceAQuote: string | null;
    sourceAText: string;
    requirementBId: number | null;
    sourceBLabel: string;
    sourceBQuote: string | null;
    sourceBText: string;
    explanation: string;
    severity: 'critical' | 'important';
    dedupKey: string;
  }>;
  duplicates: Array<{
    primaryRequirementId: number;
    duplicateRequirementId: number;
    similarityScore: number;
    similarityReason: string;
    dedupKey: string;
  }>;
  dependencies: Array<{
    parentRequirementId: number | null;
    parentTitle: string;
    dependentRequirementId: number | null;
    dependentTitle: string;
    dependencyType: DependencyEdgeType;
    reason: string;
    dedupKey: string;
  }>;
}

export function verifyDeepIntelligencePayload(
  project: ProjectDetailRecord,
  meetingSnippets: Array<{ title: string; date: string; text: string }>,
  raw: GroqDeepIntelligenceResponse
): VerifiedDeepIntelligenceResult {
  const validReqIds = new Set(project.requirements.map((r) => r.id));
  const reqByTitleLower = new Map<string, RequirementRecord>();
  for (const r of project.requirements) {
    reqByTitleLower.set(r.title.trim().toLowerCase(), r);
  }

  const combinedCorpus = [
    project.originalRequest,
    ...meetingSnippets.map((m) => m.text),
    ...project.requirements.map((r) => `${r.title} ${r.description} ${r.sourceQuote ?? ''}`),
  ].join('\n');

  const resolvedQuestionKeys = new Set(
    project.clarifications
      .filter((c) => c.isResolved)
      .map((c) => c.question.trim().toLowerCase())
  );

  // 1. Ambiguities (never re-asking already resolved clarification questions)
  const ambiguityUpdates: VerifiedDeepIntelligenceResult['ambiguityUpdates'] = [];
  for (const amb of raw.ambiguities) {
    const reqId =
      amb.requirement_id && validReqIds.has(amb.requirement_id)
        ? amb.requirement_id
        : (reqByTitleLower.get(amb.requirement_title.trim().toLowerCase())?.id ?? null);

    const filteredQuestions = amb.clarification_questions
      .filter((q) => !resolvedQuestionKeys.has(q.question.trim().toLowerCase()))
      .map((q) => ({
        question: q.question,
        relatedRequirement: amb.requirement_title,
        whyItMatters: q.why_it_matters,
        priority: q.priority as ClarificationPriority,
      }));

    ambiguityUpdates.push({
      requirementId: reqId,
      requirementTitle: amb.requirement_title,
      vaguePhrases: amb.vague_phrases,
      whyAmbiguous: amb.why_ambiguous,
      clarificationQuestions: filteredQuestions,
    });
  }

  // 2. Conflicts (verify verbatim quotes against project + meeting corpus)
  const seenConflicts = new Set<string>();
  const conflicts: VerifiedDeepIntelligenceResult['conflicts'] = [];
  for (const c of raw.conflicts) {
    const reqAId =
      c.requirement_a_id && validReqIds.has(c.requirement_a_id)
        ? c.requirement_a_id
        : null;
    const reqBId =
      c.requirement_b_id && validReqIds.has(c.requirement_b_id)
        ? c.requirement_b_id
        : null;

    const quoteA = findExactSourceQuote(combinedCorpus, c.source_a_quote);
    const quoteB = findExactSourceQuote(combinedCorpus, c.source_b_quote);
    const key = buildDedupKey(c.source_a_text, c.source_b_text);
    if (seenConflicts.has(key)) continue;
    seenConflicts.add(key);

    conflicts.push({
      requirementAId: reqAId,
      sourceALabel: c.source_a_label,
      sourceAQuote: quoteA,
      sourceAText: c.source_a_text,
      requirementBId: reqBId,
      sourceBLabel: c.source_b_label,
      sourceBQuote: quoteB,
      sourceBText: c.source_b_text,
      explanation: c.explanation,
      severity: c.severity,
      dedupKey: key,
    });
  }

  // 3. Semantic Duplicates (pair must be distinct valid project requirements)
  const seenDups = new Set<string>();
  const duplicates: VerifiedDeepIntelligenceResult['duplicates'] = [];
  for (const d of raw.duplicates) {
    if (
      d.primary_requirement_id === d.duplicate_requirement_id ||
      !validReqIds.has(d.primary_requirement_id) ||
      !validReqIds.has(d.duplicate_requirement_id)
    ) {
      continue;
    }
    const low = Math.min(d.primary_requirement_id, d.duplicate_requirement_id);
    const high = Math.max(d.primary_requirement_id, d.duplicate_requirement_id);
    const key = buildDedupKey(String(low), String(high));
    if (seenDups.has(key)) continue;
    seenDups.add(key);

    duplicates.push({
      primaryRequirementId: d.primary_requirement_id,
      duplicateRequirementId: d.duplicate_requirement_id,
      similarityScore: Math.round(d.similarity_score),
      similarityReason: d.similarity_reason,
      dedupKey: key,
    });
  }

  // 4. Dependencies (AI-suggested links, resolved to requirement IDs when titles match)
  const seenDeps = new Set<string>();
  const dependencies: VerifiedDeepIntelligenceResult['dependencies'] = [];
  for (const dep of raw.dependencies) {
    const parentId =
      dep.parent_requirement_id && validReqIds.has(dep.parent_requirement_id)
        ? dep.parent_requirement_id
        : (reqByTitleLower.get(dep.parent_title.trim().toLowerCase())?.id ?? null);
    const dependentId =
      dep.dependent_requirement_id && validReqIds.has(dep.dependent_requirement_id)
        ? dep.dependent_requirement_id
        : (reqByTitleLower.get(dep.dependent_title.trim().toLowerCase())?.id ?? null);

    const key = buildDedupKey(dep.parent_title, dep.dependent_title, dep.dependency_type);
    if (seenDeps.has(key)) continue;
    seenDeps.add(key);

    dependencies.push({
      parentRequirementId: parentId,
      parentTitle: dep.parent_title,
      dependentRequirementId: dependentId,
      dependentTitle: dep.dependent_title,
      dependencyType: dep.dependency_type as DependencyEdgeType,
      reason: dep.reason,
      dedupKey: key,
    });
  }

  return {
    ambiguityUpdates,
    conflicts,
    duplicates,
    dependencies,
  };
}

export async function runProjectIntelligenceWithGroq(
  project: ProjectDetailRecord,
  meetingSnippets: Array<{ title: string; date: string; text: string }>,
  groqOverride?: { client: GroqClientLike; model: string }
): Promise<VerifiedDeepIntelligenceResult> {
  const userPrompt = buildDeepIntelligenceUserPrompt(project, meetingSnippets);
  const raw = await callGroqJsonWithSchema<GroqDeepIntelligenceResponse>(
    DEEP_INTELLIGENCE_SYSTEM_PROMPT,
    userPrompt,
    GroqDeepIntelligenceResponseSchema,
    groqOverride
  );
  return verifyDeepIntelligencePayload(project, meetingSnippets, raw);
}

export async function generateAcceptanceCriteriaWithGroq(
  input: {
    projectTitle: string;
    requirementTitle: string;
    requirementDescription: string;
    category: string;
    sourceQuote: string | null;
  },
  groqOverride?: { client: GroqClientLike; model: string }
): Promise<string[]> {
  const userPrompt = buildAcceptanceCriteriaUserPrompt(input);
  const raw = await callGroqJsonWithSchema<GroqAcceptanceCriteriaResponse>(
    ACCEPTANCE_CRITERIA_SYSTEM_PROMPT,
    userPrompt,
    GroqAcceptanceCriteriaResponseSchema,
    groqOverride
  );

  const seen = new Set<string>();
  const deduped: string[] = [];
  for (const c of raw.criteria) {
    const key = buildDedupKey(c);
    if (!seen.has(key)) {
      seen.add(key);
      deduped.push(c.trim());
    }
  }
  return deduped;
}

export interface VerifiedScopeChangeResult {
  isScopeChange: boolean;
  newFeatureTitle: string;
  newFeatureDescription: string;
  originalScopeRefs: string[];
  affectedRequirements: ScopeChangeAffectedItem[];
  newDependencies: string[];
  technicalImpact: string;
  timelineImpact: string;
  costImpact: string;
  risks: string[];
  clarificationQuestions: string[];
}

export function verifyScopeChangePayload(
  project: ProjectDetailRecord,
  raw: GroqScopeChangeResponse
): VerifiedScopeChangeResult {
  const validReqIds = new Set(project.requirements.map((r) => r.id));
  const reqByTitle = new Map<string, RequirementRecord>();
  for (const r of project.requirements) {
    reqByTitle.set(r.title.trim().toLowerCase(), r);
  }

  const affectedRequirements: ScopeChangeAffectedItem[] = raw.affected_requirements.map(
    (item) => {
      const matchedId =
        item.requirement_id && validReqIds.has(item.requirement_id)
          ? item.requirement_id
          : (reqByTitle.get(item.title.trim().toLowerCase())?.id ?? null);
      return {
        requirementId: matchedId,
        title: item.title,
        impactType: item.impact_type,
        reason: item.reason,
      };
    }
  );

  const fallbackAssessmentNote =
    'Requires further technical assessment and client clarification before providing an exact estimate.';

  return {
    isScopeChange: raw.is_scope_change,
    newFeatureTitle: raw.new_feature_title,
    newFeatureDescription: raw.new_feature_description,
    originalScopeRefs: raw.original_scope_refs,
    affectedRequirements,
    newDependencies: raw.new_dependencies,
    technicalImpact: raw.technical_impact,
    timelineImpact: raw.timeline_impact || fallbackAssessmentNote,
    costImpact: raw.cost_impact || fallbackAssessmentNote,
    risks: raw.risks,
    clarificationQuestions: raw.clarification_questions,
  };
}

export async function analyzeScopeChangeWithGroq(
  project: ProjectDetailRecord,
  newClientRequest: string,
  groqOverride?: { client: GroqClientLike; model: string }
): Promise<VerifiedScopeChangeResult> {
  const userPrompt = buildScopeChangeUserPrompt(project, newClientRequest);
  const raw = await callGroqJsonWithSchema<GroqScopeChangeResponse>(
    SCOPE_CHANGE_SYSTEM_PROMPT,
    userPrompt,
    GroqScopeChangeResponseSchema,
    groqOverride
  );
  return verifyScopeChangePayload(project, raw);
}
