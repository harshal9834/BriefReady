export type RequirementStatus =
  | 'confirmed'
  | 'unclear'
  | 'missing'
  | 'conflicting'
  | 'duplicate'
  | 'proposed'
  | 'rejected'
  | 'approved';

export type RequirementApprovalStatus =
  | 'ai_suggested'
  | 'awaiting_review'
  | 'approved'
  | 'rejected';

export type RequirementSourceType =
  | 'client_message'
  | 'meeting_transcript'
  | 'uploaded_document'
  | 'manual'
  | 'ai_suggestion';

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
  sourceType?: RequirementSourceType;
  sourceAuthor?: string | null;
  sourceLocation?: string | null;
  confidenceScore?: number;
  approvalStatus?: RequirementApprovalStatus;
  isAiSuggestion?: boolean;
  version?: number;
  mergedIntoRequirementId?: number | null;
  createdAt: string;
  updatedAt: string;
}

export interface RequirementVersionRecord {
  id: number;
  requirementId: number;
  projectId: number;
  versionNumber: number;
  title: string;
  description: string;
  status: RequirementStatus;
  category: string;
  approvalStatus: RequirementApprovalStatus;
  sourceQuote: string | null;
  changedByUserId: number | null;
  changedByLabel: string | null;
  changeReason: string | null;
  diffSummary: Record<string, { before: unknown; after: unknown }> | null;
  createdAt: string;
}

export interface AcceptanceCriterionRecord {
  id: number;
  requirementId: number;
  projectId: number;
  criterionText: string;
  approvalStatus: 'ai_suggested' | 'approved' | 'rejected';
  isAiSuggestion: boolean;
  createdAt: string;
  updatedAt: string;
}

export type ConflictResolutionStatus =
  | 'open'
  | 'resolved_keep_a'
  | 'resolved_keep_b'
  | 'resolved_merged'
  | 'dismissed';

export interface RequirementConflictRecord {
  id: number;
  projectId: number;
  requirementAId: number | null;
  requirementBId: number | null;
  sourceAText: string;
  sourceAQuote: string | null;
  sourceALabel: string;
  sourceBText: string;
  sourceBQuote: string | null;
  sourceBLabel: string;
  explanation: string;
  severity: 'critical' | 'important';
  resolutionStatus: ConflictResolutionStatus;
  resolutionNote: string | null;
  createdAt: string;
  updatedAt: string;
}

export type DuplicateResolutionStatus =
  | 'pending'
  | 'merged'
  | 'retained_separate'
  | 'rejected';

export interface RequirementDuplicateRecord {
  id: number;
  projectId: number;
  primaryRequirementId: number;
  duplicateRequirementId: number;
  similarityReason: string;
  similarityScore: number;
  status: DuplicateResolutionStatus;
  createdAt: string;
  updatedAt: string;
}

export type DependencyEdgeType =
  | 'depends_on'
  | 'blocks'
  | 'related_to'
  | 'needs_clarification';

export interface RequirementDependencyEdgeRecord {
  id: number;
  projectId: number;
  parentRequirementId: number | null;
  dependentRequirementId: number | null;
  parentTitle: string;
  dependentTitle: string;
  dependencyType: DependencyEdgeType;
  reason: string;
  isAiSuggestion: boolean;
  approvalStatus: 'ai_suggested' | 'approved' | 'rejected';
  createdAt: string;
}

export interface ScopeChangeAffectedItem {
  requirementId: number | null;
  title: string;
  impactType: 'direct' | 'potential';
  reason: string;
}

export interface ScopeChangeReportRecord {
  id: number;
  projectId: number;
  requestText: string;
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
  approvalStatus: 'awaiting_review' | 'approved' | 'rejected';
  reviewNote: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ProjectIntelligenceSnapshot {
  projectId: number;
  requirements: RequirementRecord[];
  acceptanceCriteria: AcceptanceCriterionRecord[];
  conflicts: RequirementConflictRecord[];
  duplicates: RequirementDuplicateRecord[];
  dependencies: RequirementDependencyEdgeRecord[];
  scopeChanges: ScopeChangeReportRecord[];
  summary: {
    totalRequirements: number;
    confirmedCount: number;
    approvedCount: number;
    unclearCount: number;
    missingCount: number;
    conflictingCount: number;
    duplicateCount: number;
    proposedCount: number;
    rejectedCount: number;
    pendingApprovalsCount: number;
    openConflictsCount: number;
    pendingDuplicatesCount: number;
    pendingScopeChangesCount: number;
  };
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

export interface ProjectBriefUpdateHistoryItem {
  id: number;
  projectId: number;
  meetingId: number | null;
  summary: string;
  appliedAt: string;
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
  updateHistory?: ProjectBriefUpdateHistoryItem[];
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
