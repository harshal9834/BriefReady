import { relations } from 'drizzle-orm';
import {
  boolean,
  index,
  integer,
  jsonb,
  pgTable,
  serial,
  text,
  timestamp,
  uniqueIndex,
} from 'drizzle-orm/pg-core';
import type {
  BriefQuestionItem,
  BriefRequirementItem,
  BriefScopeItem,
  ConstraintItem,
  DeliverableItem,
  DependencyItem,
  ScopeChangeAffectedItem,
  UnresolvedDecisionItem,
} from '../types/briefready.ts';
import type {
  BriefAppliedChangeSummary,
  MeetingDependencyItem,
} from '../types/meetings.ts';

export const users = pgTable(
  'users',
  {
    id: serial('id').primaryKey(),
    uid: text('uid').notNull().unique(),
    email: text('email').notNull(),
    displayName: text('display_name'),
    passwordHash: text('password_hash'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [uniqueIndex('users_email_uidx').on(table.email)]
);

export const projects = pgTable(
  'projects',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    title: text('title').notNull(),
    originalRequest: text('original_request').notNull(),
    requestHash: text('request_hash'),
    summary: text('summary').notNull(),
    readinessStatus: text('readiness_status').notNull(),
    blockingDecisions: jsonb('blocking_decisions').$type<string[]>().notNull().default([]),
    dependencies: jsonb('dependencies').$type<DependencyItem[]>().notNull().default([]),
    intelligenceHash: text('intelligence_hash'),
    clientName: text('client_name'),
    targetTimeline: text('target_timeline'),
    budgetInfo: text('budget_info'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    index('projects_user_id_idx').on(table.userId),
    uniqueIndex('projects_user_request_hash_uidx').on(
      table.userId,
      table.requestHash
    ),
  ]
);

export const requirements = pgTable(
  'requirements',
  {
    id: serial('id').primaryKey(),
    projectId: integer('project_id')
      .references(() => projects.id, { onDelete: 'cascade' })
      .notNull(),
    status: text('status').notNull(), // 'confirmed' | 'unclear' | 'missing'
    title: text('title').notNull(),
    description: text('description').notNull(),
    sourceQuote: text('source_quote'),
    category: text('category').notNull().default('General'),
    reason: text('reason'),
    whatNeedsClarification: text('what_needs_clarification'),
    clarificationQuestion: text('clarification_question'),
    sourceType: text('source_type').notNull().default('client_message'),
    sourceAuthor: text('source_author'),
    sourceLocation: text('source_location'),
    confidenceScore: integer('confidence_score').notNull().default(75),
    approvalStatus: text('approval_status').notNull().default('awaiting_review'),
    isAiSuggestion: boolean('is_ai_suggestion').notNull().default(false),
    version: integer('version').notNull().default(1),
    mergedIntoRequirementId: integer('merged_into_requirement_id'),
    dedupKey: text('dedup_key'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    index('requirements_project_id_idx').on(table.projectId),
    uniqueIndex('requirements_project_dedup_uidx').on(
      table.projectId,
      table.dedupKey
    ),
  ]
);

export const clarificationQuestions = pgTable(
  'clarification_questions',
  {
    id: serial('id').primaryKey(),
    projectId: integer('project_id')
      .references(() => projects.id, { onDelete: 'cascade' })
      .notNull(),
    requirementId: integer('requirement_id').references(() => requirements.id, {
      onDelete: 'set null',
    }),
    question: text('question').notNull(),
    relatedRequirement: text('related_requirement').notNull(),
    whyItMatters: text('why_it_matters').notNull(),
    priority: text('priority').notNull(), // 'critical' | 'important' | 'optional'
    priorityReason: text('priority_reason').notNull(),
    isResolved: boolean('is_resolved').notNull().default(false),
    clientAnswer: text('client_answer'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [index('clarification_questions_project_id_idx').on(table.projectId)]
);

export const briefs = pgTable('briefs', {
  id: serial('id').primaryKey(),
  projectId: integer('project_id')
    .references(() => projects.id, { onDelete: 'cascade' })
    .notNull()
    .unique(),
  projectTitle: text('project_title').notNull(),
  projectOverview: text('project_overview').notNull(),
  projectObjectives: jsonb('project_objectives').$type<string[]>().notNull().default([]),
  confirmedScope: jsonb('confirmed_scope').$type<BriefScopeItem[]>().notNull().default([]),
  functionalRequirements: jsonb('functional_requirements')
    .$type<BriefRequirementItem[]>()
    .notNull()
    .default([]),
  nonFunctionalRequirements: jsonb('non_functional_requirements')
    .$type<BriefRequirementItem[]>()
    .notNull()
    .default([]),
  deliverablesChecklist: jsonb('deliverables_checklist')
    .$type<DeliverableItem[]>()
    .notNull()
    .default([]),
  constraintsAndResponsibilities: jsonb('constraints_and_responsibilities')
    .$type<ConstraintItem[]>()
    .notNull()
    .default([]),
  unresolvedDecisions: jsonb('unresolved_decisions')
    .$type<UnresolvedDecisionItem[]>()
    .notNull()
    .default([]),
  clientClarificationQuestions: jsonb('client_clarification_questions')
    .$type<BriefQuestionItem[]>()
    .notNull()
    .default([]),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const meetings = pgTable(
  'meetings',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    projectId: integer('project_id').references(() => projects.id, {
      onDelete: 'set null',
    }),
    projectName: text('project_name').notNull(),
    title: text('title').notNull(),
    meetingDate: text('meeting_date').notNull(),
    sourceType: text('source_type').notNull().default('transcript_upload'),
    consentConfirmed: boolean('consent_confirmed').notNull().default(true),
    status: text('status').notNull().default('uploaded'),
    transcriptHash: text('transcript_hash'),
    clientSessionId: text('client_session_id'),
    externalMeetingKey: text('external_meeting_key'),
    captureStatus: text('capture_status').default('idle'),
    lastSyncedAt: timestamp('last_synced_at'),
    syncError: text('sync_error'),
    endedAt: timestamp('ended_at'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    index('meetings_user_id_idx').on(table.userId),
    index('meetings_project_id_idx').on(table.projectId),
    uniqueIndex('meetings_user_transcript_hash_uidx').on(
      table.userId,
      table.transcriptHash
    ),
    uniqueIndex('meetings_user_client_session_uidx').on(
      table.userId,
      table.clientSessionId
    ),
  ]
);

export const meetingCaptions = pgTable(
  'meeting_captions',
  {
    id: serial('id').primaryKey(),
    meetingId: integer('meeting_id')
      .references(() => meetings.id, { onDelete: 'cascade' })
      .notNull(),
    captionId: text('caption_id').notNull(),
    dedupKey: text('dedup_key').notNull(),
    platform: text('platform').notNull(),
    speakerId: text('speaker_id'),
    speakerName: text('speaker_name'),
    text: text('text').notNull(),
    timestamp: text('timestamp'),
    capturedAt: timestamp('captured_at').defaultNow().notNull(),
    sequenceNumber: integer('sequence_number').notNull(),
    captureStatus: text('capture_status').notNull().default('final'),
    sourceMetadata: jsonb('source_metadata').$type<Record<string, unknown>>(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    index('meeting_captions_meeting_seq_idx').on(
      table.meetingId,
      table.sequenceNumber
    ),
    uniqueIndex('meeting_captions_meeting_caption_uidx').on(
      table.meetingId,
      table.captionId
    ),
  ]
);

export const meetingTranscripts = pgTable('meeting_transcripts', {
  id: serial('id').primaryKey(),
  meetingId: integer('meeting_id')
    .references(() => meetings.id, { onDelete: 'cascade' })
    .notNull()
    .unique(),
  originalFilename: text('original_filename').notNull(),
  fileType: text('file_type').notNull(),
  fileSizeBytes: integer('file_size_bytes').notNull(),
  extractedText: text('extracted_text').notNull(),
  wordCount: integer('word_count').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const meetingAnalyses = pgTable('meeting_analyses', {
  id: serial('id').primaryKey(),
  meetingId: integer('meeting_id')
    .references(() => meetings.id, { onDelete: 'cascade' })
    .notNull()
    .unique(),
  meetingSummary: text('meeting_summary').notNull(),
  requirementDependencies: jsonb('requirement_dependencies')
    .$type<MeetingDependencyItem[]>()
    .notNull()
    .default([]),
  readinessStatus: text('readiness_status').notNull(),
  readinessReason: text('readiness_reason').notNull(),
  analyzedAt: timestamp('analyzed_at').defaultNow().notNull(),
});

export const meetingRequirements = pgTable(
  'meeting_requirements',
  {
    id: serial('id').primaryKey(),
    meetingId: integer('meeting_id')
      .references(() => meetings.id, { onDelete: 'cascade' })
      .notNull(),
    classification: text('classification').notNull(),
    title: text('title').notNull(),
    description: text('description').notNull(),
    evidenceQuote: text('evidence_quote'),
    category: text('category').notNull().default('General'),
    speaker: text('speaker'),
    timestamp: text('timestamp'),
    confidence: text('confidence').notNull().default('medium'),
    isAiSuggestion: boolean('is_ai_suggestion').notNull().default(false),
    conflictDetail: text('conflict_detail'),
    dedupKey: text('dedup_key'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    index('meeting_requirements_meeting_id_idx').on(table.meetingId),
    uniqueIndex('meeting_requirements_dedup_uidx').on(
      table.meetingId,
      table.dedupKey
    ),
  ]
);

export const requirementGaps = pgTable(
  'requirement_gaps',
  {
    id: serial('id').primaryKey(),
    meetingId: integer('meeting_id')
      .references(() => meetings.id, { onDelete: 'cascade' })
      .notNull(),
    gapType: text('gap_type').notNull(),
    title: text('title').notNull(),
    description: text('description').notNull(),
    existingBriefReference: text('existing_brief_reference'),
    meetingEvidence: text('meeting_evidence'),
    recommendedAction: text('recommended_action').notNull(),
    severity: text('severity').notNull().default('important'),
    status: text('status').notNull().default('open'),
    dedupKey: text('dedup_key'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    index('requirement_gaps_meeting_id_idx').on(table.meetingId),
    uniqueIndex('requirement_gaps_dedup_uidx').on(
      table.meetingId,
      table.dedupKey
    ),
  ]
);

export const meetingActionItems = pgTable(
  'meeting_action_items',
  {
    id: serial('id').primaryKey(),
    meetingId: integer('meeting_id').references(() => meetings.id, {
      onDelete: 'cascade',
    }),
    projectId: integer('project_id').references(() => projects.id, {
      onDelete: 'cascade',
    }),
    requirementId: integer('requirement_id').references(() => requirements.id, {
      onDelete: 'set null',
    }),
    task: text('task').notNull(),
    owner: text('owner'),
    deadline: text('deadline'),
    dueDateIso: text('due_date_iso'),
    needsDeadlineClarification: boolean('needs_deadline_clarification')
      .notNull()
      .default(false),
    priority: text('priority').notNull().default('medium'),
    status: text('status').notNull().default('pending'),
    evidenceQuote: text('evidence_quote'),
    speaker: text('speaker'),
    timestamp: text('timestamp'),
    isAiSuggestion: boolean('is_ai_suggestion').notNull().default(true),
    dedupKey: text('dedup_key'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    index('meeting_action_items_meeting_id_idx').on(table.meetingId),
    index('meeting_action_items_project_id_idx').on(table.projectId),
    uniqueIndex('meeting_action_items_dedup_uidx').on(
      table.meetingId,
      table.dedupKey
    ),
  ]
);

export const meetingClarificationQuestions = pgTable(
  'meeting_clarification_questions',
  {
    id: serial('id').primaryKey(),
    meetingId: integer('meeting_id')
      .references(() => meetings.id, { onDelete: 'cascade' })
      .notNull(),
    question: text('question').notNull(),
    whyItMatters: text('why_it_matters').notNull(),
    relatedRequirement: text('related_requirement').notNull(),
    priority: text('priority').notNull().default('important'),
    status: text('status').notNull().default('pending'),
    clientAnswer: text('client_answer'),
    dedupKey: text('dedup_key'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    index('meeting_clarification_questions_meeting_id_idx').on(table.meetingId),
    uniqueIndex('meeting_clarification_questions_dedup_uidx').on(
      table.meetingId,
      table.dedupKey
    ),
  ]
);

export const briefUpdateHistory = pgTable(
  'brief_update_history',
  {
    id: serial('id').primaryKey(),
    projectId: integer('project_id')
      .references(() => projects.id, { onDelete: 'cascade' })
      .notNull(),
    meetingId: integer('meeting_id').references(() => meetings.id, {
      onDelete: 'set null',
    }),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    summary: text('summary').notNull(),
    appliedChanges: jsonb('applied_changes')
      .$type<BriefAppliedChangeSummary>()
      .notNull(),
    appliedAt: timestamp('applied_at').defaultNow().notNull(),
  },
  (table) => [index('brief_update_history_project_id_idx').on(table.projectId)]
);

// ============================================================================
// Phase 3: Advanced AI Requirement Intelligence Tables
// ============================================================================

export const requirementVersions = pgTable(
  'requirement_versions',
  {
    id: serial('id').primaryKey(),
    requirementId: integer('requirement_id')
      .references(() => requirements.id, { onDelete: 'cascade' })
      .notNull(),
    projectId: integer('project_id')
      .references(() => projects.id, { onDelete: 'cascade' })
      .notNull(),
    versionNumber: integer('version_number').notNull(),
    title: text('title').notNull(),
    description: text('description').notNull(),
    status: text('status').notNull(),
    category: text('category').notNull(),
    approvalStatus: text('approval_status').notNull(),
    sourceQuote: text('source_quote'),
    changedByUserId: integer('changed_by_user_id').references(() => users.id, {
      onDelete: 'set null',
    }),
    changedByLabel: text('changed_by_label'),
    changeReason: text('change_reason'),
    diffSummary: jsonb('diff_summary').$type<
      Record<string, { before: unknown; after: unknown }>
    >(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    index('requirement_versions_req_idx').on(table.requirementId, table.versionNumber),
    index('requirement_versions_project_idx').on(table.projectId),
  ]
);

export const requirementAcceptanceCriteria = pgTable(
  'requirement_acceptance_criteria',
  {
    id: serial('id').primaryKey(),
    requirementId: integer('requirement_id')
      .references(() => requirements.id, { onDelete: 'cascade' })
      .notNull(),
    projectId: integer('project_id')
      .references(() => projects.id, { onDelete: 'cascade' })
      .notNull(),
    criterionText: text('criterion_text').notNull(),
    approvalStatus: text('approval_status').notNull().default('ai_suggested'),
    isAiSuggestion: boolean('is_ai_suggestion').notNull().default(true),
    editedByUserId: integer('edited_by_user_id').references(() => users.id, {
      onDelete: 'set null',
    }),
    dedupKey: text('dedup_key').notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    index('req_ac_requirement_idx').on(table.requirementId),
    index('req_ac_project_idx').on(table.projectId),
    uniqueIndex('req_ac_req_dedup_uidx').on(table.requirementId, table.dedupKey),
  ]
);

export const requirementConflicts = pgTable(
  'requirement_conflicts',
  {
    id: serial('id').primaryKey(),
    projectId: integer('project_id')
      .references(() => projects.id, { onDelete: 'cascade' })
      .notNull(),
    requirementAId: integer('requirement_a_id').references(() => requirements.id, {
      onDelete: 'set null',
    }),
    requirementBId: integer('requirement_b_id').references(() => requirements.id, {
      onDelete: 'set null',
    }),
    sourceAText: text('source_a_text').notNull(),
    sourceAQuote: text('source_a_quote'),
    sourceALabel: text('source_a_label').notNull(),
    sourceBText: text('source_b_text').notNull(),
    sourceBQuote: text('source_b_quote'),
    sourceBLabel: text('source_b_label').notNull(),
    explanation: text('explanation').notNull(),
    severity: text('severity').notNull().default('important'),
    resolutionStatus: text('resolution_status').notNull().default('open'),
    resolutionNote: text('resolution_note'),
    resolvedByUserId: integer('resolved_by_user_id').references(() => users.id, {
      onDelete: 'set null',
    }),
    dedupKey: text('dedup_key').notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    index('req_conflicts_project_idx').on(table.projectId),
    uniqueIndex('req_conflicts_project_dedup_uidx').on(
      table.projectId,
      table.dedupKey
    ),
  ]
);

export const requirementDuplicates = pgTable(
  'requirement_duplicates',
  {
    id: serial('id').primaryKey(),
    projectId: integer('project_id')
      .references(() => projects.id, { onDelete: 'cascade' })
      .notNull(),
    primaryRequirementId: integer('primary_requirement_id')
      .references(() => requirements.id, { onDelete: 'cascade' })
      .notNull(),
    duplicateRequirementId: integer('duplicate_requirement_id')
      .references(() => requirements.id, { onDelete: 'cascade' })
      .notNull(),
    similarityReason: text('similarity_reason').notNull(),
    similarityScore: integer('similarity_score').notNull().default(80),
    status: text('status').notNull().default('pending'),
    resolvedByUserId: integer('resolved_by_user_id').references(() => users.id, {
      onDelete: 'set null',
    }),
    dedupKey: text('dedup_key').notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    index('req_duplicates_project_idx').on(table.projectId),
    uniqueIndex('req_duplicates_project_dedup_uidx').on(
      table.projectId,
      table.dedupKey
    ),
  ]
);

export const requirementDependencies = pgTable(
  'requirement_dependencies',
  {
    id: serial('id').primaryKey(),
    projectId: integer('project_id')
      .references(() => projects.id, { onDelete: 'cascade' })
      .notNull(),
    parentRequirementId: integer('parent_requirement_id').references(
      () => requirements.id,
      { onDelete: 'set null' }
    ),
    dependentRequirementId: integer('dependent_requirement_id').references(
      () => requirements.id,
      { onDelete: 'set null' }
    ),
    parentTitle: text('parent_title').notNull(),
    dependentTitle: text('dependent_title').notNull(),
    dependencyType: text('dependency_type').notNull().default('depends_on'),
    reason: text('reason').notNull(),
    isAiSuggestion: boolean('is_ai_suggestion').notNull().default(true),
    approvalStatus: text('approval_status').notNull().default('ai_suggested'),
    dedupKey: text('dedup_key').notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    index('req_deps_project_idx').on(table.projectId),
    uniqueIndex('req_deps_project_dedup_uidx').on(
      table.projectId,
      table.dedupKey
    ),
  ]
);

export const scopeChangeReports = pgTable(
  'scope_change_reports',
  {
    id: serial('id').primaryKey(),
    projectId: integer('project_id')
      .references(() => projects.id, { onDelete: 'cascade' })
      .notNull(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    requestText: text('request_text').notNull(),
    requestHash: text('request_hash').notNull(),
    newFeatureTitle: text('new_feature_title').notNull(),
    newFeatureDescription: text('new_feature_description').notNull(),
    originalScopeRefs: jsonb('original_scope_refs')
      .$type<string[]>()
      .notNull()
      .default([]),
    affectedRequirements: jsonb('affected_requirements')
      .$type<ScopeChangeAffectedItem[]>()
      .notNull()
      .default([]),
    newDependencies: jsonb('new_dependencies')
      .$type<string[]>()
      .notNull()
      .default([]),
    technicalImpact: text('technical_impact').notNull(),
    timelineImpact: text('timeline_impact').notNull(),
    costImpact: text('cost_impact').notNull(),
    risks: jsonb('risks').$type<string[]>().notNull().default([]),
    clarificationQuestions: jsonb('clarification_questions')
      .$type<string[]>()
      .notNull()
      .default([]),
    approvalStatus: text('approval_status').notNull().default('awaiting_review'),
    reviewedByUserId: integer('reviewed_by_user_id').references(() => users.id, {
      onDelete: 'set null',
    }),
    reviewNote: text('review_note'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    index('scope_changes_project_idx').on(table.projectId),
    uniqueIndex('scope_changes_project_hash_uidx').on(
      table.projectId,
      table.requestHash
    ),
  ]
);

// ============================================================================
// Phase 4: Centralized Project Knowledge System Tables
// ============================================================================

export const projectKnowledgeItems = pgTable(
  'project_knowledge_items',
  {
    id: serial('id').primaryKey(),
    projectId: integer('project_id')
      .references(() => projects.id, { onDelete: 'cascade' })
      .notNull(),
    sourceType: text('source_type').notNull(),
    sourceRecordId: integer('source_record_id'),
    title: text('title').notNull(),
    content: text('content').notNull(),
    sourceQuote: text('source_quote'),
    sourceAuthor: text('source_author'),
    sourceLocation: text('source_location'),
    approvalStatus: text('approval_status').notNull().default('awaiting_review'),
    isAiSuggestion: boolean('is_ai_suggestion').notNull().default(false),
    confidenceScore: integer('confidence_score').notNull().default(80),
    metadataJson: jsonb('metadata_json')
      .$type<Record<string, unknown>>()
      .notNull()
      .default({}),
    dedupKey: text('dedup_key').notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    index('pki_project_source_idx').on(table.projectId, table.sourceType),
    uniqueIndex('pki_project_dedup_uidx').on(table.projectId, table.dedupKey),
  ]
);

export const projectKnowledgeLinks = pgTable(
  'project_knowledge_links',
  {
    id: serial('id').primaryKey(),
    projectId: integer('project_id')
      .references(() => projects.id, { onDelete: 'cascade' })
      .notNull(),
    sourceKind: text('source_kind').notNull(),
    sourceId: integer('source_id'),
    sourceLabel: text('source_label').notNull(),
    relationType: text('relation_type').notNull(),
    targetKind: text('target_kind').notNull(),
    targetId: integer('target_id'),
    targetLabel: text('target_label').notNull(),
    isAiSuggestion: boolean('is_ai_suggestion').notNull().default(true),
    approvalStatus: text('approval_status').notNull().default('ai_suggested'),
    dedupKey: text('dedup_key').notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    index('pkl_project_idx').on(table.projectId),
    uniqueIndex('pkl_project_dedup_uidx').on(table.projectId, table.dedupKey),
  ]
);

export const projectDecisions = pgTable(
  'project_decisions',
  {
    id: serial('id').primaryKey(),
    projectId: integer('project_id')
      .references(() => projects.id, { onDelete: 'cascade' })
      .notNull(),
    title: text('title').notNull(),
    description: text('description').notNull(),
    decisionType: text('decision_type').notNull().default('scope'),
    status: text('status').notNull().default('pending'),
    relatedRequirementId: integer('related_requirement_id').references(
      () => requirements.id,
      { onDelete: 'set null' }
    ),
    sourceType: text('source_type').notNull().default('manual'),
    sourceMeetingId: integer('source_meeting_id').references(() => meetings.id, {
      onDelete: 'set null',
    }),
    sourceRef: text('source_ref').notNull(),
    sourceQuote: text('source_quote'),
    decisionMaker: text('decision_maker'),
    reason: text('reason'),
    supersededByDecisionId: integer('superseded_by_decision_id'),
    version: integer('version').notNull().default(1),
    isAiSuggestion: boolean('is_ai_suggestion').notNull().default(false),
    dedupKey: text('dedup_key').notNull(),
    decidedAt: timestamp('decided_at'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    index('pd_project_status_idx').on(table.projectId, table.status),
    uniqueIndex('pd_project_dedup_uidx').on(table.projectId, table.dedupKey),
  ]
);

export const projectDecisionHistory = pgTable(
  'project_decision_history',
  {
    id: serial('id').primaryKey(),
    decisionId: integer('decision_id')
      .references(() => projectDecisions.id, { onDelete: 'cascade' })
      .notNull(),
    projectId: integer('project_id')
      .references(() => projects.id, { onDelete: 'cascade' })
      .notNull(),
    versionNumber: integer('version_number').notNull(),
    title: text('title').notNull(),
    description: text('description').notNull(),
    status: text('status').notNull(),
    reason: text('reason'),
    changedByLabel: text('changed_by_label'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    index('pdh_decision_idx').on(table.decisionId, table.versionNumber),
    index('pdh_project_idx').on(table.projectId),
  ]
);

export const projectActivityEvents = pgTable(
  'project_activity_events',
  {
    id: serial('id').primaryKey(),
    projectId: integer('project_id')
      .references(() => projects.id, { onDelete: 'cascade' })
      .notNull(),
    eventType: text('event_type').notNull(),
    title: text('title').notNull(),
    description: text('description'),
    actorLabel: text('actor_label'),
    sourceType: text('source_type'),
    relatedEntityKind: text('related_entity_kind'),
    relatedEntityId: integer('related_entity_id'),
    dedupKey: text('dedup_key').notNull(),
    occurredAt: timestamp('occurred_at').defaultNow().notNull(),
  },
  (table) => [
    index('pae_project_time_idx').on(table.projectId, table.occurredAt),
    uniqueIndex('pae_project_dedup_uidx').on(table.projectId, table.dedupKey),
  ]
);

export const usersRelations = relations(users, ({ many }) => ({
  projects: many(projects),
  meetings: many(meetings),
  briefUpdates: many(briefUpdateHistory),
}));

export const projectsRelations = relations(projects, ({ one, many }) => ({
  owner: one(users, {
    fields: [projects.userId],
    references: [users.id],
  }),
  requirements: many(requirements),
  clarificationQuestions: many(clarificationQuestions),
  brief: one(briefs, {
    fields: [projects.id],
    references: [briefs.projectId],
  }),
  meetings: many(meetings),
  briefUpdates: many(briefUpdateHistory),
  requirementVersions: many(requirementVersions),
  acceptanceCriteria: many(requirementAcceptanceCriteria),
  conflicts: many(requirementConflicts),
  duplicates: many(requirementDuplicates),
  dependencyEdges: many(requirementDependencies),
  scopeChangeReports: many(scopeChangeReports),
  knowledgeItems: many(projectKnowledgeItems),
  knowledgeLinks: many(projectKnowledgeLinks),
  decisions: many(projectDecisions),
  activityEvents: many(projectActivityEvents),
  actionItems: many(meetingActionItems),
}));

export const requirementsRelations = relations(requirements, ({ one, many }) => ({
  project: one(projects, {
    fields: [requirements.projectId],
    references: [projects.id],
  }),
  clarificationQuestions: many(clarificationQuestions),
  versions: many(requirementVersions),
  acceptanceCriteria: many(requirementAcceptanceCriteria),
}));

export const clarificationQuestionsRelations = relations(
  clarificationQuestions,
  ({ one }) => ({
    project: one(projects, {
      fields: [clarificationQuestions.projectId],
      references: [projects.id],
    }),
    requirement: one(requirements, {
      fields: [clarificationQuestions.requirementId],
      references: [requirements.id],
    }),
  })
);

export const briefsRelations = relations(briefs, ({ one }) => ({
  project: one(projects, {
    fields: [briefs.projectId],
    references: [projects.id],
  }),
}));

export const meetingsRelations = relations(meetings, ({ one, many }) => ({
  owner: one(users, {
    fields: [meetings.userId],
    references: [users.id],
  }),
  project: one(projects, {
    fields: [meetings.projectId],
    references: [projects.id],
  }),
  transcript: one(meetingTranscripts, {
    fields: [meetings.id],
    references: [meetingTranscripts.meetingId],
  }),
  captions: many(meetingCaptions),
  analysis: one(meetingAnalyses, {
    fields: [meetings.id],
    references: [meetingAnalyses.meetingId],
  }),
  requirements: many(meetingRequirements),
  gaps: many(requirementGaps),
  actionItems: many(meetingActionItems),
  questions: many(meetingClarificationQuestions),
  updateHistory: many(briefUpdateHistory),
}));

export const meetingCaptionsRelations = relations(
  meetingCaptions,
  ({ one }) => ({
    meeting: one(meetings, {
      fields: [meetingCaptions.meetingId],
      references: [meetings.id],
    }),
  })
);

export const meetingTranscriptsRelations = relations(
  meetingTranscripts,
  ({ one }) => ({
    meeting: one(meetings, {
      fields: [meetingTranscripts.meetingId],
      references: [meetings.id],
    }),
  })
);

export const meetingAnalysesRelations = relations(
  meetingAnalyses,
  ({ one }) => ({
    meeting: one(meetings, {
      fields: [meetingAnalyses.meetingId],
      references: [meetings.id],
    }),
  })
);

export const meetingRequirementsRelations = relations(
  meetingRequirements,
  ({ one }) => ({
    meeting: one(meetings, {
      fields: [meetingRequirements.meetingId],
      references: [meetings.id],
    }),
  })
);

export const requirementGapsRelations = relations(
  requirementGaps,
  ({ one }) => ({
    meeting: one(meetings, {
      fields: [requirementGaps.meetingId],
      references: [meetings.id],
    }),
  })
);

export const meetingActionItemsRelations = relations(
  meetingActionItems,
  ({ one }) => ({
    meeting: one(meetings, {
      fields: [meetingActionItems.meetingId],
      references: [meetings.id],
    }),
    project: one(projects, {
      fields: [meetingActionItems.projectId],
      references: [projects.id],
    }),
    requirement: one(requirements, {
      fields: [meetingActionItems.requirementId],
      references: [requirements.id],
    }),
  })
);

export const meetingClarificationQuestionsRelations = relations(
  meetingClarificationQuestions,
  ({ one }) => ({
    meeting: one(meetings, {
      fields: [meetingClarificationQuestions.meetingId],
      references: [meetings.id],
    }),
  })
);

export const briefUpdateHistoryRelations = relations(
  briefUpdateHistory,
  ({ one }) => ({
    project: one(projects, {
      fields: [briefUpdateHistory.projectId],
      references: [projects.id],
    }),
    meeting: one(meetings, {
      fields: [briefUpdateHistory.meetingId],
      references: [meetings.id],
    }),
    user: one(users, {
      fields: [briefUpdateHistory.userId],
      references: [users.id],
    }),
  })
);

export const requirementVersionsRelations = relations(
  requirementVersions,
  ({ one }) => ({
    requirement: one(requirements, {
      fields: [requirementVersions.requirementId],
      references: [requirements.id],
    }),
    project: one(projects, {
      fields: [requirementVersions.projectId],
      references: [projects.id],
    }),
  })
);

export const requirementAcceptanceCriteriaRelations = relations(
  requirementAcceptanceCriteria,
  ({ one }) => ({
    requirement: one(requirements, {
      fields: [requirementAcceptanceCriteria.requirementId],
      references: [requirements.id],
    }),
    project: one(projects, {
      fields: [requirementAcceptanceCriteria.projectId],
      references: [projects.id],
    }),
  })
);

export const requirementConflictsRelations = relations(
  requirementConflicts,
  ({ one }) => ({
    project: one(projects, {
      fields: [requirementConflicts.projectId],
      references: [projects.id],
    }),
  })
);

export const requirementDuplicatesRelations = relations(
  requirementDuplicates,
  ({ one }) => ({
    project: one(projects, {
      fields: [requirementDuplicates.projectId],
      references: [projects.id],
    }),
  })
);

export const requirementDependenciesRelations = relations(
  requirementDependencies,
  ({ one }) => ({
    project: one(projects, {
      fields: [requirementDependencies.projectId],
      references: [projects.id],
    }),
  })
);

export const scopeChangeReportsRelations = relations(
  scopeChangeReports,
  ({ one }) => ({
    project: one(projects, {
      fields: [scopeChangeReports.projectId],
      references: [projects.id],
    }),
  })
);

export const projectKnowledgeItemsRelations = relations(
  projectKnowledgeItems,
  ({ one }) => ({
    project: one(projects, {
      fields: [projectKnowledgeItems.projectId],
      references: [projects.id],
    }),
  })
);

export const projectKnowledgeLinksRelations = relations(
  projectKnowledgeLinks,
  ({ one }) => ({
    project: one(projects, {
      fields: [projectKnowledgeLinks.projectId],
      references: [projects.id],
    }),
  })
);

export const projectDecisionsRelations = relations(
  projectDecisions,
  ({ one, many }) => ({
    project: one(projects, {
      fields: [projectDecisions.projectId],
      references: [projects.id],
    }),
    history: many(projectDecisionHistory),
  })
);

export const projectDecisionHistoryRelations = relations(
  projectDecisionHistory,
  ({ one }) => ({
    decision: one(projectDecisions, {
      fields: [projectDecisionHistory.decisionId],
      references: [projectDecisions.id],
    }),
    project: one(projects, {
      fields: [projectDecisionHistory.projectId],
      references: [projects.id],
    }),
  })
);

export const projectActivityEventsRelations = relations(
  projectActivityEvents,
  ({ one }) => ({
    project: one(projects, {
      fields: [projectActivityEvents.projectId],
      references: [projects.id],
    }),
  })
);
