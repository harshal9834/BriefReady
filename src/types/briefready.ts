export type RequirementStatus = 'confirmed' | 'unclear' | 'missing';

export type ClarificationPriority = 'critical' | 'important' | 'optional';

export type ReadinessStatus =
  | 'ready_for_planning'
  | 'needs_clarification'
  | 'critical_decisions_pending';

export interface DependencyItem {
  id: string;
  decision: string;
  relatedRequirement: string;
  reason: string;
  isAiSuggestion: true;
}

export interface RequirementRecord {
  id: number;
  projectId: number;
  status: RequirementStatus;
  title: string;
  description: string;
  sourceQuote: string | null;
  category: string;
  reason: string | null;
  whatNeedsClarification: string | null;
  clarificationQuestion: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ClarificationQuestionRecord {
  id: number;
  projectId: number;
  requirementId: number | null;
  question: string;
  relatedRequirement: string;
  whyItMatters: string;
  priority: ClarificationPriority;
  priorityReason: string;
  isResolved: boolean;
  clientAnswer: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface BriefScopeItem {
  id: string;
  title: string;
  description: string;
  sourceQuote: string | null;
  category: string;
  sourceType: 'confirmed' | 'ai_suggestion';
}

export interface BriefRequirementItem {
  id: string;
  title: string;
  description: string;
  sourceQuote: string | null;
  category: string;
  status: 'confirmed' | 'to_be_confirmed';
}

export interface DeliverableItem {
  id: string;
  label: string;
  completed: boolean;
  sourceType: 'confirmed' | 'ai_suggestion';
}

export interface ConstraintItem {
  id: string;
  area: string;
  detail: string;
  status: 'confirmed' | 'to_be_confirmed';
}

export interface UnresolvedDecisionItem {
  id: string;
  topic: string;
  reason: string;
  status: 'To Be Confirmed';
}

export interface BriefQuestionItem {
  id: string;
  question: string;
  relatedRequirement: string;
  priority: ClarificationPriority;
  isResolved: boolean;
}

export interface ProjectBriefRecord {
  id: number;
  projectId: number;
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
  updatedAt: string;
}

export interface ProjectSummaryRecord {
  id: number;
  title: string;
  summary: string;
  readinessStatus: ReadinessStatus;
  confirmedCount: number;
  unclearCount: number;
  missingCount: number;
  unresolvedCriticalCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface ProjectDetailRecord {
  id: number;
  title: string;
  originalRequest: string;
  summary: string;
  readinessStatus: ReadinessStatus;
  blockingDecisions: string[];
  dependencies: DependencyItem[];
  requirements: RequirementRecord[];
  clarifications: ClarificationQuestionRecord[];
  brief: ProjectBriefRecord | null;
  createdAt: string;
  updatedAt: string;
}

export type AnalysisStageId =
  | 'reading'
  | 'extracting'
  | 'ambiguity'
  | 'missing'
  | 'preparing';

export interface AnalysisStageEvent {
  type: 'stage';
  stage: AnalysisStageId;
  label: string;
}
