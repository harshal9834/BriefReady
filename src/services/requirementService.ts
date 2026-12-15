import type { GroqAnalysisResponse } from '../schemas/analysis.ts';
import { buildDedupKey } from '../lib/dedup.ts';
import type {
  ClarificationPriority,
  DependencyItem,
  ReadinessStatus,
} from '../types/briefready.ts';

export interface VerifiedRequirementInput {
  status: 'confirmed' | 'unclear' | 'missing';
  title: string;
  description: string;
  sourceQuote: string | null;
  category: string;
  reason: string | null;
  whatNeedsClarification: string | null;
  clarificationQuestion: string | null;
}

export interface VerifiedClarificationInput {
  question: string;
  relatedRequirement: string;
  whyItMatters: string;
  priority: ClarificationPriority;
  priorityReason: string;
}

export interface VerifiedAnalysisPayload {
  projectTitle: string;
  summary: string;
  requirements: VerifiedRequirementInput[];
  dependencies: DependencyItem[];
  clarifications: VerifiedClarificationInput[];
  readinessStatus: ReadinessStatus;
  blockingDecisions: string[];
}

function normalizeChar(ch: string): string {
  if (ch === '\u2018' || ch === '\u2019') return "'";
  if (ch === '\u201C' || ch === '\u201D') return '"';
  if (ch === '\u2013' || ch === '\u2014') return '-';
  return ch.toLowerCase();
}

/**
 * Verifies that a model-extracted quotation exists verbatim in the original client request.
 * Returns the exact slice from originalRequest (preserving original casing/punctuation), or null if not found.
 */
export function findExactSourceQuote(
  originalRequest: string,
  candidateQuote?: string | null
): string | null {
  if (!candidateQuote) return null;
  const cleaned = candidateQuote
    .trim()
    .replace(/^["'\u201C\u201D\u2018\u2019]+|["'\u201C\u201D\u2018\u2019]+$/g, '')
    .trim();

  if (cleaned.length < 2) return null;

  // 1. Direct exact substring check
  const directIdx = originalRequest.indexOf(cleaned);
  if (directIdx !== -1) {
    return originalRequest.slice(directIdx, directIdx + cleaned.length);
  }

  // 2. Case-insensitive direct check
  const lowerOriginal = originalRequest.toLowerCase();
  const lowerCandidate = cleaned.toLowerCase();
  const lowerIdx = lowerOriginal.indexOf(lowerCandidate);
  if (lowerIdx !== -1) {
    return originalRequest.slice(lowerIdx, lowerIdx + cleaned.length);
  }

  // 3. Normalized whitespace + smart-quote scan mapping back to exact original indices
  const origNormChars: string[] = [];
  const origIndexMap: number[] = [];
  let prevWasSpace = false;

  for (let i = 0; i < originalRequest.length; i++) {
    const ch = originalRequest[i];
    if (/\s/.test(ch)) {
      if (!prevWasSpace && origNormChars.length > 0) {
        origNormChars.push(' ');
        origIndexMap.push(i);
        prevWasSpace = true;
      }
    } else {
      origNormChars.push(normalizeChar(ch));
      origIndexMap.push(i);
      prevWasSpace = false;
    }
  }

  const candNorm = Array.from(cleaned.replace(/\s+/g, ' ').trim())
    .map(normalizeChar)
    .join('');

  if (candNorm.length < 2) return null;

  const origNormStr = origNormChars.join('');
  const matchPos = origNormStr.indexOf(candNorm);
  if (matchPos === -1) return null;

  const startOrig = origIndexMap[matchPos];
  const endNormIdx = matchPos + candNorm.length - 1;
  const endOrig = (origIndexMap[endNormIdx] ?? startOrig) + 1;
  return originalRequest.slice(startOrig, endOrig).trim();
}

export function evaluateProjectReadiness(
  requirementsList: Array<{ status: string; title: string }>,
  clarificationsList: Array<{
    priority: string;
    isResolved: boolean;
    relatedRequirement: string;
    question: string;
  }>
): { readinessStatus: ReadinessStatus; blockingDecisions: string[] } {
  const unresolvedCritical = clarificationsList.filter(
    (c) => c.priority === 'critical' && !c.isResolved
  );

  if (unresolvedCritical.length > 0) {
    return {
      readinessStatus: 'critical_decisions_pending',
      blockingDecisions: unresolvedCritical.map(
        (c) => `${c.relatedRequirement}: ${c.question}`
      ),
    };
  }

  const unresolvedImportant = clarificationsList.filter(
    (c) => c.priority === 'important' && !c.isResolved
  );
  const unresolvedUnclearOrMissing = requirementsList.filter(
    (r) => r.status === 'unclear' || r.status === 'missing'
  );

  if (unresolvedImportant.length > 0 || unresolvedUnclearOrMissing.length > 0) {
    const remaining: string[] = [];
    for (const item of unresolvedImportant) {
      remaining.push(`${item.relatedRequirement}: ${item.question}`);
    }
    if (remaining.length === 0) {
      for (const req of unresolvedUnclearOrMissing.slice(0, 5)) {
        remaining.push(
          `${req.title} (${req.status === 'unclear' ? 'needs clarification' : 'missing decision'})`
        );
      }
    }
    return {
      readinessStatus: 'needs_clarification',
      blockingDecisions: remaining,
    };
  }

  return {
    readinessStatus: 'ready_for_planning',
    blockingDecisions: [],
  };
}

export function verifyAndNormalizeAnalysis(
  originalRequest: string,
  raw: GroqAnalysisResponse,
  overrideTitle?: string
): VerifiedAnalysisPayload {
  const verifiedRequirements: VerifiedRequirementInput[] = [];

  // 1. Verify Confirmed requirements strictly against original text
  for (const item of raw.confirmed_requirements) {
    const exactQuote = findExactSourceQuote(originalRequest, item.source_quote);
    if (exactQuote) {
      verifiedRequirements.push({
        status: 'confirmed',
        title: item.title,
        description: item.description,
        sourceQuote: exactQuote,
        category: item.category || 'Functional',
        reason: null,
        whatNeedsClarification: null,
        clarificationQuestion: null,
      });
    } else {
      // Never promote unverified claims as confirmed requirements — reclassify as unclear needing verification without fake evidence
      verifiedRequirements.push({
        status: 'unclear',
        title: item.title,
        description: item.description,
        sourceQuote: null,
        category: item.category || 'Scope',
        reason:
          'Could not be matched to an exact phrase in the original client request and requires human confirmation.',
        whatNeedsClarification:
          'Confirm explicitly with the client whether this requirement is in scope.',
        clarificationQuestion: `Could you confirm whether "${item.title}" is required for this project?`,
      });
    }
  }

  // 2. Verify Unclear requirements strictly against original text (null if no exact quote)
  for (const item of raw.unclear_requirements) {
    const exactQuote = findExactSourceQuote(originalRequest, item.source_quote);
    verifiedRequirements.push({
      status: 'unclear',
      title: item.title,
      description: item.description || item.reason,
      sourceQuote: exactQuote,
      category: item.category || 'Scope',
      reason: item.reason,
      whatNeedsClarification:
        item.what_needs_clarification ||
        'Specific acceptance criteria and scope boundaries need confirmation.',
      clarificationQuestion: item.clarification_question,
    });
  }

  // 3. Missing Information — NEVER has a source quote
  for (const item of raw.missing_information) {
    verifiedRequirements.push({
      status: 'missing',
      title: item.field,
      description: item.reason,
      sourceQuote: null,
      category: item.category || 'Planning',
      reason: item.reason,
      whatNeedsClarification: null,
      clarificationQuestion: item.clarification_question,
    });
  }

  // 4. Requirement Dependencies (explicitly labeled as AI suggestions)
  const dependencies: DependencyItem[] = raw.dependencies.map((dep, index) => ({
    id: `dep-${index + 1}`,
    decision: dep.decision,
    relatedRequirement: dep.related_requirement,
    reason: dep.reason,
    isAiSuggestion: true,
  }));

  // 5. Prioritized Clarification Questions (deduplicated & ensured coverage of unclear/missing items)
  const seenQuestions = new Set<string>();
  const clarifications: VerifiedClarificationInput[] = [];

  for (const q of raw.clarification_questions) {
    const key = q.question.toLowerCase().trim();
    if (!seenQuestions.has(key)) {
      seenQuestions.add(key);
      clarifications.push({
        question: q.question,
        relatedRequirement: q.related_requirement,
        whyItMatters:
          q.why_it_matters ||
          'Needed to clarify scope before technical planning and estimation.',
        priority: q.priority,
        priorityReason:
          q.priority_reason ||
          (q.priority === 'critical'
            ? 'Blocks core implementation and architecture decisions.'
            : q.priority === 'important'
              ? 'Required for accurate scope and timeline estimation.'
              : 'Can be finalized after initial architecture is set.'),
      });
    }
  }

  // Ensure any unclear/missing requirement whose question wasn't included gets represented
  for (const req of verifiedRequirements) {
    if (
      (req.status === 'unclear' || req.status === 'missing') &&
      req.clarificationQuestion
    ) {
      const key = req.clarificationQuestion.toLowerCase().trim();
      if (!seenQuestions.has(key)) {
        seenQuestions.add(key);
        const priority: ClarificationPriority =
          req.status === 'unclear' ? 'critical' : 'important';
        clarifications.push({
          question: req.clarificationQuestion,
          relatedRequirement: req.title,
          whyItMatters:
            req.reason || 'Required to prevent unverified assumptions.',
          priority,
          priorityReason:
            priority === 'critical'
              ? 'Clarifies an ambiguous requirement mentioned in the client request.'
              : 'Addresses missing project planning information.',
        });
      }
    }
  }

  // Deduplicate requirements deterministically by (status, normalized title)
  const seenReqKeys = new Set<string>();
  const dedupedRequirements: VerifiedRequirementInput[] = [];
  for (const req of verifiedRequirements) {
    const key = buildDedupKey(req.status, req.title);
    if (!seenReqKeys.has(key)) {
      seenReqKeys.add(key);
      dedupedRequirements.push(req);
    }
  }

  const { readinessStatus, blockingDecisions } = evaluateProjectReadiness(
    dedupedRequirements,
    clarifications.map((c) => ({ ...c, isResolved: false }))
  );

  return {
    projectTitle: overrideTitle?.trim() || raw.project_title,
    summary: raw.summary,
    requirements: dedupedRequirements,
    dependencies,
    clarifications,
    readinessStatus,
    blockingDecisions,
  };
}
