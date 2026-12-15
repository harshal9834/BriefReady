export type KnowledgeSourceType =
  | 'client_request'
  | 'requirement'
  | 'meeting'
  | 'transcript_segment'
  | 'clarification'
  | 'brief'
  | 'decision'
  | 'scope_change'
  | 'action_item'
  | 'document';

export type KnowledgeGraphRelationType =
  | 'related_to'
  | 'depends_on'
  | 'discussed_in'
  | 'decided_by'
  | 'introduced_through'
  | 'clarified_by'
  | 'assigned_in'
  | 'conflicts_with'
  | 'triggers_scope_change';

export type DecisionType =
  | 'scope'
  | 'technical'
  | 'timeline'
  | 'budget'
  | 'conflict_resolution'
  | 'clarification';

export type DecisionStatus =
  | 'pending'
  | 'approved'
  | 'rejected'
  | 'superseded';

export type ActionItemStatus =
  | 'pending'
  | 'in_progress'
  | 'completed'
  | 'blocked';

export type ActionItemPriority = 'high' | 'medium' | 'low';

export type ActivityEventType =
  | 'project_created'
  | 'requirement_extracted'
  | 'requirement_updated'
  | 'requirement_approved'
  | 'requirement_rejected'
  | 'meeting_uploaded'
  | 'meeting_analyzed'
  | 'clarification_received'
  | 'decision_recorded'
  | 'decision_updated'
  | 'scope_change_proposed'
  | 'scope_change_decided'
  | 'action_item_created'
  | 'action_item_completed'
  | 'document_added';

export interface ProjectKnowledgeItemRecord {
  id: number;
  projectId: number;
  sourceType: KnowledgeSourceType;
  sourceRecordId: number | null;
  title: string;
  content: string;
  sourceQuote: string | null;
  sourceAuthor: string | null;
  sourceLocation: string | null;
  approvalStatus: string;
  isAiSuggestion: boolean;
  confidenceScore: number;
  metadata: Record<string, unknown>;
  createdAt: string;
  updatedAt: string;
}

export interface ProjectKnowledgeLinkRecord {
  id: number;
  projectId: number;
  sourceKind: string;
  sourceId: number | null;
  sourceLabel: string;
  relationType: KnowledgeGraphRelationType;
  targetKind: string;
  targetId: number | null;
  targetLabel: string;
  isAiSuggestion: boolean;
  approvalStatus: 'ai_suggested' | 'approved' | 'rejected';
  createdAt: string;
}

export interface ProjectDecisionRecord {
  id: number;
  projectId: number;
  title: string;
  description: string;
  decisionType: DecisionType;
  status: DecisionStatus;
  relatedRequirementId: number | null;
  relatedRequirementTitle: string | null;
  sourceType: string;
  sourceMeetingId: number | null;
  sourceRef: string;
  sourceQuote: string | null;
  decisionMaker: string | null;
  reason: string | null;
  supersededByDecisionId: number | null;
  version: number;
  isAiSuggestion: boolean;
  decidedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ProjectDecisionHistoryRecord {
  id: number;
  decisionId: number;
  projectId: number;
  versionNumber: number;
  title: string;
  description: string;
  status: DecisionStatus;
  reason: string | null;
  changedByLabel: string | null;
  createdAt: string;
}

export interface ProjectActionItemRecord {
  id: number;
  projectId: number;
  meetingId: number | null;
  meetingTitle: string | null;
  meetingDate: string | null;
  requirementId: number | null;
  requirementTitle: string | null;
  task: string;
  owner: string | null;
  deadline: string | null;
  dueDateIso: string | null;
  needsDeadlineClarification: boolean;
  priority: ActionItemPriority;
  status: ActionItemStatus;
  evidenceQuote: string | null;
  speaker: string | null;
  timestamp: string | null;
  isAiSuggestion: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface ProjectActivityEventRecord {
  id: number;
  projectId: number;
  eventType: ActivityEventType;
  title: string;
  description: string | null;
  actorLabel: string | null;
  sourceType: string | null;
  relatedEntityKind: string | null;
  relatedEntityId: number | null;
  occurredAt: string;
}

export interface ProjectKnowledgeOverview {
  totalKnowledgeItems: number;
  approvedRequirements: number;
  pendingDecisions: number;
  unresolvedQuestions: number;
  openActionItems: number;
  linkedMeetingsCount: number;
  scopeChangesCount: number;
  timelineEventsCount: number;
}

export interface ProjectKnowledgeBundle {
  project: {
    id: number;
    title: string;
    summary: string;
    originalRequest: string;
    readinessStatus: string;
    clientName: string | null;
    targetTimeline: string | null;
    budgetInfo: string | null;
    createdAt: string;
    updatedAt: string;
  };
  overview: ProjectKnowledgeOverview;
  items: ProjectKnowledgeItemRecord[];
  links: ProjectKnowledgeLinkRecord[];
  decisions: ProjectDecisionRecord[];
  actionItems: ProjectActionItemRecord[];
  timeline: ProjectActivityEventRecord[];
}

export interface KnowledgeSearchCitation {
  knowledgeItemId: number;
  sourceType: KnowledgeSourceType;
  title: string;
  quote: string | null;
  sourceLocation: string | null;
  sourceAuthor: string | null;
  timestamp: string;
}

export interface ProjectKnowledgeSearchResult {
  query: string;
  answer: string;
  grounded: boolean;
  noAnswerReason: string | null;
  citations: KnowledgeSearchCitation[];
  matchedItems: ProjectKnowledgeItemRecord[];
}
