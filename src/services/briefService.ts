import type {
  BriefQuestionItem,
  BriefRequirementItem,
  BriefScopeItem,
  ConstraintItem,
  DeliverableItem,
  UnresolvedDecisionItem,
} from '../types/briefready.ts';
import type { VerifiedAnalysisPayload } from './requirementService.ts';

export interface GeneratedBriefInput {
  projectTitle: string;
  projectOverview: string;
  projectObjectives: string[];
  confirmedScope: BriefScopeItem[];
  functionalRequirements: BriefRequirementItem[];
  nonFunctionalRequirements: BriefRequirementItem[];
  deliverablesChecklist: DeliverableItem[];
  constraintsAndResponsibilities: ConstraintItem[];
  unresolvedDecisions: UnresolvedDecisionItem[];
  clientClarificationQuestions: BriefQuestionItem[];
}

const NON_FUNCTIONAL_KEYWORDS = [
  'non-functional',
  'non functional',
  'performance',
  'security',
  'accessibility',
  'reliability',
  'scalability',
  'compliance',
  'uptime',
  'latency',
];

const CONSTRAINT_KEYWORDS = [
  'constraint',
  'timeline',
  'deadline',
  'budget',
  'schedule',
  'responsibility',
  'hosting',
  'deployment',
];

export function isNonFunctionalCategory(category: string): boolean {
  const lower = category.toLowerCase();
  return NON_FUNCTIONAL_KEYWORDS.some((kw) => lower.includes(kw));
}

export function isConstraintCategory(category: string): boolean {
  const lower = category.toLowerCase();
  return CONSTRAINT_KEYWORDS.some((kw) => lower.includes(kw));
}

export function generateInitialBriefFromAnalysis(
  analysis: VerifiedAnalysisPayload
): GeneratedBriefInput {
  const confirmed = analysis.requirements.filter((r) => r.status === 'confirmed');
  const unclear = analysis.requirements.filter((r) => r.status === 'unclear');
  const missing = analysis.requirements.filter((r) => r.status === 'missing');

  const projectObjectives: string[] =
    confirmed.length > 0
      ? confirmed.slice(0, 6).map((r) => `${r.title}: ${r.description}`)
      : ['To Be Confirmed — clarify primary project goals with the client.'];

  const confirmedScope: BriefScopeItem[] = confirmed.map((r, idx) => ({
    id: `scope-${idx + 1}`,
    title: r.title,
    description: r.description,
    sourceQuote: r.sourceQuote,
    category: r.category,
    sourceType: 'confirmed',
  }));

  const functionalRequirements: BriefRequirementItem[] = confirmed
    .filter((r) => !isNonFunctionalCategory(r.category) && !isConstraintCategory(r.category))
    .map((r, idx) => ({
      id: `func-${idx + 1}`,
      title: r.title,
      description: r.description,
      sourceQuote: r.sourceQuote,
      category: r.category,
      status: 'confirmed',
    }));

  // Non-Functional Requirements: ONLY when explicitly stated by the client
  const nonFunctionalRequirements: BriefRequirementItem[] = confirmed
    .filter((r) => isNonFunctionalCategory(r.category))
    .map((r, idx) => ({
      id: `nfr-${idx + 1}`,
      title: r.title,
      description: r.description,
      sourceQuote: r.sourceQuote,
      category: r.category,
      status: 'confirmed',
    }));

  const deliverablesChecklist: DeliverableItem[] = confirmed.map((r, idx) => ({
    id: `deliv-${idx + 1}`,
    label: r.title,
    completed: false,
    sourceType: 'confirmed',
  }));

  // Constraints & Responsibilities: Confirmed constraints first, plus explicit "To Be Confirmed" placeholders for unstated essentials
  const constraintsAndResponsibilities: ConstraintItem[] = [];
  confirmed
    .filter((r) => isConstraintCategory(r.category))
    .forEach((r, idx) => {
      constraintsAndResponsibilities.push({
        id: `constraint-confirmed-${idx + 1}`,
        area: r.title,
        detail: r.description,
        status: 'confirmed',
      });
    });

  const standardConstraintAreas = [
    { area: 'Project Timeline & Milestones', keyword: 'timeline' },
    { area: 'Budget & Commercial Terms', keyword: 'budget' },
    { area: 'Content & Asset Responsibility', keyword: 'content' },
    { area: 'Deployment & Hosting Ownership', keyword: 'deploy' },
    { area: 'Definition of Done & Acceptance', keyword: 'done' },
  ];

  standardConstraintAreas.forEach((std, idx) => {
    const alreadyCovered = constraintsAndResponsibilities.some(
      (c) =>
        c.area.toLowerCase().includes(std.keyword) ||
        c.detail.toLowerCase().includes(std.keyword)
    );
    if (!alreadyCovered) {
      constraintsAndResponsibilities.push({
        id: `constraint-tbc-${idx + 1}`,
        area: std.area,
        detail: 'To Be Confirmed — not specified in the original client request.',
        status: 'to_be_confirmed',
      });
    }
  });

  // Unresolved Decisions: Strictly from Unclear, Missing, and Dependencies (never invented as confirmed)
  const unresolvedDecisions: UnresolvedDecisionItem[] = [];
  unclear.forEach((u, idx) => {
    unresolvedDecisions.push({
      id: `unres-unclear-${idx + 1}`,
      topic: u.title,
      reason: u.reason || 'Mentioned ambiguously in the original request.',
      status: 'To Be Confirmed',
    });
  });
  missing.forEach((m, idx) => {
    unresolvedDecisions.push({
      id: `unres-missing-${idx + 1}`,
      topic: m.title,
      reason: m.reason || 'Not addressed in the original client request.',
      status: 'To Be Confirmed',
    });
  });
  analysis.dependencies.forEach((d, idx) => {
    unresolvedDecisions.push({
      id: `unres-dep-${idx + 1}`,
      topic: `${d.decision} (AI Suggestion — Related to ${d.relatedRequirement})`,
      reason: d.reason,
      status: 'To Be Confirmed',
    });
  });

  const clientClarificationQuestions: BriefQuestionItem[] =
    analysis.clarifications.map((c, idx) => ({
      id: `brief-q-${idx + 1}`,
      question: c.question,
      relatedRequirement: c.relatedRequirement,
      priority: c.priority,
      isResolved: false,
    }));

  return {
    projectTitle: analysis.projectTitle,
    projectOverview: analysis.summary,
    projectObjectives,
    confirmedScope,
    functionalRequirements,
    nonFunctionalRequirements,
    deliverablesChecklist,
    constraintsAndResponsibilities,
    unresolvedDecisions,
    clientClarificationQuestions,
  };
}
