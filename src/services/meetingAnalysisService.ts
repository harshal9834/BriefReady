import Groq from 'groq-sdk';
import { GroqServiceError } from './groqService.ts';
import { findExactSourceQuote } from './requirementService.ts';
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

const DEFAULT_GROQ_MODEL = 'llama-3.3-70b-versatile';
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
  userPrompt: string
): Promise<GroqMeetingAnalysisResponse> {
  const apiKey = process.env.GROQ_API_KEY?.trim();
  if (!apiKey || apiKey === 'YOUR_GROQ_API_KEY') {
    throw new GroqServiceError(
      'Groq API key is not configured. Add GROQ_API_KEY in AI Studio Settings → Secrets to analyze meeting transcripts.',
      503,
      'GROQ_API_KEY_MISSING'
    );
  }

  const model = process.env.GROQ_MODEL?.trim() || DEFAULT_GROQ_MODEL;
  const client = new Groq({
    apiKey,
    timeout: MEETING_TIMEOUT_MS,
    maxRetries: 0,
  });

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

  console.error('Meeting analysis Groq validation failed after retry:', lastParseError);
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

  // Deterministic qualitative readiness check (never arbitrary percentages)
  const hasCriticalQuestion = questions.some((q) => q.priority === 'critical');
  const hasConflict = verifiedRequirements.some(
    (r) => r.classification === 'conflicting'
  );
  const hasCriticalGap = gaps.some((g) => g.severity === 'critical');
  const hasOpenAmbiguity = verifiedRequirements.some(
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
  } else if (hasOpenAmbiguity || questions.length > 0 || gaps.length > 0) {
    readinessStatus = 'needs_clarification';
    if (!readinessReason) {
      readinessReason =
        'Several discussed requirements or missing planning details still require client confirmation.';
    }
  }

  return {
    meetingSummary: raw.meeting_summary,
    requirements: verifiedRequirements,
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
  existingProject: ProjectDetailRecord | null
): Promise<VerifiedMeetingAnalysisPayload> {
  const userPrompt = buildMeetingAnalysisUserPrompt(
    transcriptText,
    meta,
    existingProject
  );
  const raw = await callGroqMeetingJson(userPrompt);
  return verifyAndNormalizeMeetingAnalysis(transcriptText, raw);
}
