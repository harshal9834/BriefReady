import { relations } from 'drizzle-orm';
import {
  boolean,
  integer,
  jsonb,
  pgTable,
  serial,
  text,
  timestamp,
} from 'drizzle-orm/pg-core';
import type {
  BriefQuestionItem,
  BriefRequirementItem,
  BriefScopeItem,
  ConstraintItem,
  DeliverableItem,
  DependencyItem,
  UnresolvedDecisionItem,
} from '../types/briefready.ts';
import type {
  BriefAppliedChangeSummary,
  MeetingDependencyItem,
} from '../types/meetings.ts';

export const users = pgTable('users', {
  id: serial('id').primaryKey(),
  uid: text('uid').notNull().unique(),
  email: text('email').notNull(),
  displayName: text('display_name'),
  passwordHash: text('password_hash'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const projects = pgTable('projects', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  title: text('title').notNull(),
  originalRequest: text('original_request').notNull(),
  summary: text('summary').notNull(),
  readinessStatus: text('readiness_status').notNull(),
  blockingDecisions: jsonb('blocking_decisions').$type<string[]>().notNull().default([]),
  dependencies: jsonb('dependencies').$type<DependencyItem[]>().notNull().default([]),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const requirements = pgTable('requirements', {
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
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const clarificationQuestions = pgTable('clarification_questions', {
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
});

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

export const meetings = pgTable('meetings', {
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
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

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

export const meetingRequirements = pgTable('meeting_requirements', {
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
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const requirementGaps = pgTable('requirement_gaps', {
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
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const meetingActionItems = pgTable('meeting_action_items', {
  id: serial('id').primaryKey(),
  meetingId: integer('meeting_id')
    .references(() => meetings.id, { onDelete: 'cascade' })
    .notNull(),
  task: text('task').notNull(),
  owner: text('owner'),
  deadline: text('deadline'),
  evidenceQuote: text('evidence_quote'),
  speaker: text('speaker'),
  timestamp: text('timestamp'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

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
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  }
);

export const briefUpdateHistory = pgTable('brief_update_history', {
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
});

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
}));

export const requirementsRelations = relations(requirements, ({ one, many }) => ({
  project: one(projects, {
    fields: [requirements.projectId],
    references: [projects.id],
  }),
  clarificationQuestions: many(clarificationQuestions),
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
