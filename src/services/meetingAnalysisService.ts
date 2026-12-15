import {
  createGroqClient,
  GroqServiceError,
  type GroqClientLike,
} from './groqService.ts';
import { findExactSourceQuote } from './requirementService.ts';
import { buildDedupKey } from '../lib/dedup.ts';
import { logger } from '../lib/logger.ts';
import {
  GroqMeetingAnalysisResponseSchema,
  type GroqMeetingAnalysisResponse,
} from '../schemas/meetings.ts';
import {
  MEETING_ANALYSIS_SYSTEM_PROMPT,
  buildMeetingAnalysisUserPrompt,
} from '../prompts/meetingAnalysis.ts';
import type {
  ClarificationPriority,
  ProjectDetailRecord,
  ReadinessStatus,
} from '../types/briefready.ts';
import type {
  MeetingDependencyItem,
  MeetingRequirementClassification,
  RequirementConfidence,
  RequirementGapType,
} from '../types/meetings.ts';

export interface VerifiedMeetingRequirementInput {
  classification: MeetingRequirementClassification;
  title: string;
  description: string;
  evidenceQuote: string | null;
  category: string;
  speaker: string | null;
  timestamp: string | null;
  confidence: RequirementConfidence;
  isAiSuggestion: boolean;
  conflictDetail: string | null;
}

export interface VerifiedMeetingGapInput {
  gapType: RequirementGapType;
  title: string;
  description: string;
  existingBriefReference: string | null;
  meetingEvidence: string | null;
  recommendedAction: string;
  severity: ClarificationPriority;
}

export interface VerifiedMeetingActionItemInput {
  task: string;
  owner: string | null;
  deadline: string | null;
  evidenceQuote: string | null;
  speaker: string | null;
  timestamp: string | null;
}

export interface VerifiedMeetingQuestionInput {
  question: string;
  whyItMatters: string;
  relatedRequirement: string;
  priority: ClarificationPriority;
}

export interface VerifiedMeetingAnalysisPayload {
  meetingSummary: string;
  requirements: VerifiedMeetingRequirementInput[];
  gaps: VerifiedMeetingGapInput[];
  actionItems: VerifiedMeetingActionItemInput[];
  dependencies: MeetingDependencyItem[];
  questions: VerifiedMeetingQuestionInput[];
  readinessStatus: ReadinessStatus;
  readinessReason: string;
}

const MEETING_TIMEOUT_MS = 45000;

function extractJsonPayload(rawContent: string): unknown {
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
    throw new Error('INVALID_JSON');
  }
}

async function callGroqMeetingJson(
  userPrompt: string,
  groqOverride?: { client: GroqClientLike; model: string }
): Promise<GroqMeetingAnalysisResponse> {
  const { client, model } = groqOverride ?? createGroqClient(MEETING_TIMEOUT_MS);

  // Allow up to 1 safe retry if the model returns invalid JSON
  let lastParseError: string | null = null;
  for (let attempt = 1; attempt <= 2; attempt++) {
    let completion;
    try {
      const messages: Array<{ role: 'system' | 'user'; content: string }> = [
        { role: 'system', content: MEETING_ANALYSIS_SYSTEM_PROMPT },
        {
          role: 'user',
          content:
            attempt === 1
              ? userPrompt
              : `${userPrompt}\n\nIMPORTANT: Your previous response could not be parsed as valid JSON. Return strictly valid JSON matching the exact schema with no extra text.`,
        },
      ];

      completion = await client.chat.completions.create({
        model,
        temperature: 0.1,
        max_tokens: 4096,
        response_format: { type: 'json_object' },
        messages,
      });
    } catch (err: unknown) {
      const status =
        typeof err === 'object' && err !== null && 'status' in err
          ? Number((err as { status?: number }).status)
          : undefined;
      const msg =
        err instanceof Error ? err.message.toLowerCase() : String(err).toLowerCase();

      if (status === 401 || status === 403 || msg.includes('api key') || msg.includes('unauthorized')) {
        throw new GroqServiceError(
          'Your Groq API key was rejected. Please verify GROQ_API_KEY in Settings → Secrets.',
          401,
          'GROQ_AUTH_FAILED'
        );
      }
      if (status === 429 || msg.includes('rate limit')) {
        throw new GroqServiceError(
          'Groq API rate limit reached. Please wait a moment and try again.',
          429,
          'GROQ_RATE_LIMITED'
        );
      }
      if (msg.includes('timeout') || msg.includes('timed out') || msg.includes('abort')) {
        throw new GroqServiceError(
          'Groq meeting analysis timed out. Try uploading a shorter transcript segment or retry shortly.',
          504,
          'GROQ_TIMEOUT'
        );
      }
      throw new GroqServiceError(
        'Unable to reach the Groq AI service right now. Please try again.',
        502,
        'GROQ_NETWORK_ERROR'
      );
    }

    const rawText = completion.choices?.[0]?.message?.content;
    if (!rawText || !rawText.trim()) {
      lastParseError = 'Empty response from Groq';
      continue;
    }

    try {
      const parsed = extractJsonPayload(rawText);
      const validated = GroqMeetingAnalysisResponseSchema.safeParse(parsed);
      if (validated.success) {
        return validated.data;
      }
      lastParseError = validated.error.issues[0]?.message || 'Schema validation failed';
    } catch {
      lastParseError = 'Malformed JSON response';
    }
  }

  logger.warn('Meeting analysis Groq validation failed after retry', {
    lastParseError,
  });
  throw new GroqServiceError(
    'The AI model returned an incomplete meeting report format. Please retry the analysis.',
    502,
    'MEETING_SCHEMA_FAILED'
  );
}

export function verifyAndNormalizeMeetingAnalysis(
  transcriptText: string,
  raw: GroqMeetingAnalysisResponse
): VerifiedMeetingAnalysisPayload {
  const verifiedRequirements: VerifiedMeetingRequirementInput[] = [];

  // A. Confirmed Requirements — MUST have verifiable verbatim quote in transcript
  for (const item of raw.confirmed_requirements) {
    const exactQuote = findExactSourceQuote(transcriptText, item.evidence_quote);
    if (exactQuote) {
      verifiedRequirements.push({
        classification: 'confirmed',
        title: item.title,
        description: item.description,
        evidenceQuote: exactQuote,
        category: item.category || 'Functional',
        speaker: item.speaker ?? null,
        timestamp: item.timestamp ?? null,
        confidence: item.confidence ?? 'high',
        isAiSuggestion: false,
        conflictDetail: null,
      });
    } else {
      // Never promote ungrounded claims to Confirmed — downgrade to Unclear with explicit review note
      verifiedRequirements.push({
        classification: 'unclear',
        title: item.title,
        description: `${item.description} (Flagged for human review: exact supporting phrase was not matched verbatim in the transcript.)`,
        evidenceQuote: null,
        category: item.category || 'Scope',
        speaker: item.speaker ?? null,
        timestamp: item.timestamp ?? null,
        confidence: 'low',
        isAiSuggestion: true,
        conflictDetail: null,
      });
    }
  }

  // B. Discussed but Not Finalized
  for (const item of raw.discussed_not_finalized) {
    const exactQuote = findExactSourceQuote(transcriptText, item.evidence_quote);
    verifiedRequirements.push({
      classification: 'discussed_not_finalized',
      title: item.title,
      description: item.description,
      evidenceQuote: exactQuote,
      category: item.category || 'Scope',
      speaker: item.speaker ?? null,
      timestamp: item.timestamp ?? null,
      confidence: item.confidence ?? 'medium',
      isAiSuggestion: false,
      conflictDetail: null,
    });
  }

  // C. Missing Requirements — NEVER fabricate quotes, ALWAYS labeled as AI suggestion
  for (const item of raw.missing_requirements) {
    verifiedRequirements.push({
      classification: 'missing',
      title: item.title,
      description: item.description,
      evidenceQuote: null,
      category: item.category || 'Planning',
      speaker: null,
      timestamp: null,
      confidence: item.confidence ?? 'medium',
      isAiSuggestion: true,
      conflictDetail: null,
    });
  }

  // D. Unclear Requirements
  for (const item of raw.unclear_requirements) {
    const exactQuote = findExactSourceQuote(transcriptText, item.evidence_quote);
    verifiedRequirements.push({
      classification: 'unclear',
      title: item.title,
      description: item.description,
      evidenceQuote: exactQuote,
      category: item.category || 'Scope',
      speaker: item.speaker ?? null,
      timestamp: item.timestamp ?? null,
      confidence: item.confidence ?? 'medium',
      isAiSuggestion: false,
      conflictDetail: null,
    });
  }

  // E. Conflicting Requirements
  for (const item of raw.conflicting_requirements) {
    const exactQuote = findExactSourceQuote(transcriptText, item.evidence_quote);
    verifiedRequirements.push({
      classification: 'conflicting',
      title: item.title,
      description: item.description,
      evidenceQuote: exactQuote,
      category: item.category || 'Scope',
      speaker: item.speaker ?? null,
      timestamp: item.timestamp ?? null,
      confidence: item.confidence ?? 'high',
      isAiSuggestion: false,
      conflictDetail:
        item.conflict_detail ||
        'Contradicts another statement in the meeting or the existing project brief.',
    });
  }

  // F. Action Items
  const actionItems: VerifiedMeetingActionItemInput[] = raw.action_items.map(
    (item) => ({
      task: item.task,
      owner: item.owner ?? null,
      deadline: item.deadline ?? null,
      evidenceQuote: findExactSourceQuote(transcriptText, item.evidence_quote),
      speaker: item.speaker ?? null,
      timestamp: item.timestamp ?? null,
    })
  );

  // Dependencies (always AI suggestions)
  const dependencies: MeetingDependencyItem[] = raw.requirement_dependencies.map(
    (dep, idx) => ({
      id: `mdep-${idx + 1}`,
      decision: dep.decision,
      relatedRequirement: dep.related_requirement,
      reason: dep.reason,
      isAiSuggestion: true,
    })
  );

  // Requirement Gaps (verify meeting_evidence quote if provided)
  const gaps: VerifiedMeetingGapInput[] = raw.requirement_gaps.map((g) => ({
    gapType: g.gap_type,
    title: g.title,
    description: g.description,
    existingBriefReference: g.existing_brief_reference ?? null,
    meetingEvidence: findExactSourceQuote(transcriptText, g.meeting_evidence),
    recommendedAction: g.recommended_action,
    severity: g.severity ?? 'important',
  }));

  // Deduplicated Clarification Questions
  const seenQ = new Set<string>();
  const questions: VerifiedMeetingQuestionInput[] = [];
  for (const q of raw.clarification_questions) {
    const norm = q.question.toLowerCase().trim();
    if (!seenQ.has(norm)) {
      seenQ.add(norm);
      questions.push({
        question: q.question,
        whyItMatters: q.why_it_matters,
        relatedRequirement: q.related_requirement,
        priority: q.priority ?? 'important',
      });
    }
  }

  // Deduplicate requirements, action items, and gaps deterministically
  const seenReqKeys = new Set<string>();
  const dedupedRequirements: VerifiedMeetingRequirementInput[] = [];
  for (const r of verifiedRequirements) {
    const key = buildDedupKey(r.classification, r.title);
    if (!seenReqKeys.has(key)) {
      seenReqKeys.add(key);
      dedupedRequirements.push(r);
    }
  }

  const seenActionKeys = new Set<string>();
  const dedupedActionItems: VerifiedMeetingActionItemInput[] = [];
  for (const item of actionItems) {
    const key = buildDedupKey(item.task, item.owner);
    if (!seenActionKeys.has(key)) {
      seenActionKeys.add(key);
      dedupedActionItems.push(item);
    }
  }

  const seenGapKeys = new Set<string>();
  const dedupedGaps: VerifiedMeetingGapInput[] = [];
  for (const g of gaps) {
    const key = buildDedupKey(g.gapType, g.title);
    if (!seenGapKeys.has(key)) {
      seenGapKeys.add(key);
      dedupedGaps.push(g);
    }
  }

  // Deterministic qualitative readiness check (never arbitrary percentages)
  const hasCriticalQuestion = questions.some((q) => q.priority === 'critical');
  const hasConflict = dedupedRequirements.some(
    (r) => r.classification === 'conflicting'
  );
  const hasCriticalGap = dedupedGaps.some((g) => g.severity === 'critical');
  const hasOpenAmbiguity = dedupedRequirements.some(
    (r) =>
      r.classification === 'discussed_not_finalized' ||
      r.classification === 'missing' ||
      r.classification === 'unclear'
  );

  let readinessStatus: ReadinessStatus = 'ready_for_planning';
  let readinessReason = raw.readiness_assessment.reason;

  if (hasConflict || hasCriticalQuestion || hasCriticalGap) {
    readinessStatus = 'critical_decisions_pending';
    if (!readinessReason) {
      readinessReason =
        'Critical requirement gaps, conflicts, or blocking questions from this meeting remain unresolved.';
    }
  } else if (hasOpenAmbiguity || questions.length > 0 || dedupedGaps.length > 0) {
    readinessStatus = 'needs_clarification';
    if (!readinessReason) {
      readinessReason =
        'Several discussed requirements or missing planning details still require client confirmation.';
    }
  }

  return {
    meetingSummary: raw.meeting_summary,
    requirements: dedupedRequirements,
    gaps: dedupedGaps,
    actionItems: dedupedActionItems,
    dependencies,
    questions,
    readinessStatus,
    readinessReason,
  };
}

export function splitTranscriptIntoChunks(
  transcriptText: string,
  maxChunkChars = 30000
): string[] {
  const trimmed = transcriptText.trim();
  if (trimmed.length <= maxChunkChars) {
    return [trimmed];
  }

  const lines = trimmed.split('\n');
  const chunks: string[] = [];
  let current = '';

  for (const line of lines) {
    if (line.length > maxChunkChars) {
      if (current) {
        chunks.push(current.trim());
        current = '';
      }
      for (let i = 0; i < line.length; i += maxChunkChars) {
        chunks.push(line.slice(i, i + maxChunkChars));
      }
      continue;
    }

    if (current.length + line.length + 1 > maxChunkChars && current.length > 0) {
      chunks.push(current.trim());
      current = line;
    } else {
      current = current ? `${current}\n${line}` : line;
    }
  }

  if (current.trim()) {
    chunks.push(current.trim());
  }

  return chunks;
}

export function mergeVerifiedMeetingPayloads(
  payloads: VerifiedMeetingAnalysisPayload[]
): VerifiedMeetingAnalysisPayload {
  if (payloads.length === 1) return payloads[0];

  const reqMap = new Map<string, VerifiedMeetingRequirementInput>();
  const gapMap = new Map<string, VerifiedMeetingGapInput>();
  const actionMap = new Map<string, VerifiedMeetingActionItemInput>();
  const depMap = new Map<string, MeetingDependencyItem>();
  const qMap = new Map<string, VerifiedMeetingQuestionInput>();
  const summaries: string[] = [];

  for (const p of payloads) {
    if (p.meetingSummary) summaries.push(p.meetingSummary);

    for (const r of p.requirements) {
      const key = buildDedupKey(r.classification, r.title);
      if (!reqMap.has(key)) reqMap.set(key, r);
    }
    for (const g of p.gaps) {
      const key = buildDedupKey(g.gapType, g.title);
      if (!gapMap.has(key)) gapMap.set(key, g);
    }
    for (const a of p.actionItems) {
      const key = buildDedupKey(a.task, a.owner);
      if (!actionMap.has(key)) actionMap.set(key, a);
    }
    for (const d of p.dependencies) {
      const key = buildDedupKey(d.decision, d.relatedRequirement);
      if (!depMap.has(key)) {
        depMap.set(key, { ...d, id: `mdep-${depMap.size + 1}` });
      }
    }
    for (const q of p.questions) {
      const key = buildDedupKey(q.question);
      if (!qMap.has(key)) qMap.set(key, q);
    }
  }

  const requirements = Array.from(reqMap.values());
  const gaps = Array.from(gapMap.values());
  const actionItems = Array.from(actionMap.values());
  const dependencies = Array.from(depMap.values());
  const questions = Array.from(qMap.values());

  const hasCriticalQuestion = questions.some((q) => q.priority === 'critical');
  const hasConflict = requirements.some((r) => r.classification === 'conflicting');
  const hasCriticalGap = gaps.some((g) => g.severity === 'critical');
  const hasOpenAmbiguity = requirements.some(
    (r) =>
      r.classification === 'discussed_not_finalized' ||
      r.classification === 'missing' ||
      r.classification === 'unclear'
  );

  let readinessStatus: ReadinessStatus = 'ready_for_planning';
  let readinessReason =
    payloads.find((p) => p.readinessReason)?.readinessReason ||
    'All requirements reviewed across transcript segments.';

  if (hasConflict || hasCriticalQuestion || hasCriticalGap) {
    readinessStatus = 'critical_decisions_pending';
  } else if (hasOpenAmbiguity || questions.length > 0 || gaps.length > 0) {
    readinessStatus = 'needs_clarification';
  }

  return {
    meetingSummary: summaries.slice(0, 3).join(' '),
    requirements,
    gaps,
    actionItems,
    dependencies,
    questions,
    readinessStatus,
    readinessReason,
  };
}

export async function analyzeMeetingTranscriptWithGroq(
  transcriptText: string,
  meta: { projectName: string; meetingTitle: string; meetingDate: string },
  existingProject: ProjectDetailRecord | null,
  groqOverride?: { client: GroqClientLike; model: string }
): Promise<VerifiedMeetingAnalysisPayload> {
  const chunks = splitTranscriptIntoChunks(transcriptText, 30000);
  if (chunks.length > 1) {
    logger.info('Analyzing long meeting transcript across chunks', {
      chunkCount: chunks.length,
      transcriptLength: transcriptText.length,
    });
  }

  const verifiedChunks: VerifiedMeetingAnalysisPayload[] = [];
  for (let i = 0; i < chunks.length && i < 6; i++) {
    const chunkLabel =
      chunks.length > 1
        ? `${meta.meetingTitle} (Part ${i + 1}/${Math.min(chunks.length, 6)})`
        : meta.meetingTitle;
    const userPrompt = buildMeetingAnalysisUserPrompt(
      chunks[i],
      { ...meta, meetingTitle: chunkLabel },
      existingProject
    );
    const raw = await callGroqMeetingJson(userPrompt, groqOverride);
    verifiedChunks.push(verifyAndNormalizeMeetingAnalysis(transcriptText, raw));
  }

  return mergeVerifiedMeetingPayloads(verifiedChunks);
}
