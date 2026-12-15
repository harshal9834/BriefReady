import { z } from 'zod';

export const KnowledgeSourceTypeEnum = z.enum([
  'client_request',
  'requirement',
  'meeting',
  'transcript_segment',
  'clarification',
  'brief',
  'decision',
  'scope_change',
  'action_item',
  'document',
]);

export const KnowledgeRelationTypeEnum = z.enum([
  'related_to',
  'depends_on',
  'discussed_in',
  'decided_by',
  'introduced_through',
  'clarified_by',
  'assigned_in',
  'conflicts_with',
  'triggers_scope_change',
]);

export const DecisionIdParamSchema = z.coerce.number().int().positive();
export const ActionItemIdParamSchema = z.coerce.number().int().positive();

export const KnowledgeQueryFilterSchema = z.object({
  sourceType: KnowledgeSourceTypeEnum.optional(),
});

export const AddKnowledgeDocumentSchema = z.object({
  sourceType: z.enum(['document', 'client_request']).default('document'),
  title: z.string().trim().min(2).max(200),
  content: z.string().trim().min(10).max(30000),
  sourceAuthor: z.string().trim().max(120).optional(),
  sourceLocation: z.string().trim().max(160).optional(),
  autoExtract: z.boolean().optional().default(true),
});

export const KnowledgeSearchRequestSchema = z.object({
  query: z
    .string()
    .trim()
    .min(2, 'Search query must be at least 2 characters.')
    .max(500),
});

export const CreateKnowledgeLinkSchema = z.object({
  sourceKind: z.string().trim().min(2).max(60),
  sourceId: z.number().int().positive().nullable().optional(),
  sourceLabel: z.string().trim().min(2).max(240),
  relationType: KnowledgeRelationTypeEnum,
  targetKind: z.string().trim().min(2).max(60),
  targetId: z.number().int().positive().nullable().optional(),
  targetLabel: z.string().trim().min(2).max(240),
});

export const CreateDecisionSchema = z.object({
  title: z.string().trim().min(2).max(240),
  description: z.string().trim().min(4).max(2000),
  decisionType: z
    .enum([
      'scope',
      'technical',
      'timeline',
      'budget',
      'conflict_resolution',
      'clarification',
    ])
    .default('scope'),
  relatedRequirementId: z.number().int().positive().nullable().optional(),
  sourceType: z.string().trim().max(60).default('manual'),
  sourceRef: z.string().trim().max(240).default('Workspace'),
  sourceQuote: z.string().trim().max(1000).nullable().optional(),
  decisionMaker: z.string().trim().max(120).nullable().optional(),
  reason: z.string().trim().max(1000).nullable().optional(),
});

export const UpdateDecisionSchema = z.object({
  action: z.enum(['approve', 'reject', 'supersede', 'reset_pending', 'edit']),
  title: z.string().trim().min(2).max(240).optional(),
  description: z.string().trim().min(4).max(2000).optional(),
  reason: z.string().trim().max(1000).optional(),
  decisionMaker: z.string().trim().max(120).optional(),
  supersededByDecisionId: z.number().int().positive().nullable().optional(),
});

export const CreateActionItemSchema = z.object({
  task: z.string().trim().min(3).max(500),
  owner: z.string().trim().max(120).nullable().optional(),
  deadline: z.string().trim().max(120).nullable().optional(),
  dueDateIso: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, 'Due date ISO must use YYYY-MM-DD format.')
    .nullable()
    .optional(),
  requirementId: z.number().int().positive().nullable().optional(),
  meetingId: z.number().int().positive().nullable().optional(),
  priority: z.enum(['high', 'medium', 'low']).default('medium'),
  evidenceQuote: z.string().trim().max(1000).nullable().optional(),
});

export const UpdateActionItemSchema = z.object({
  task: z.string().trim().min(3).max(500).optional(),
  owner: z.string().trim().max(120).nullable().optional(),
  deadline: z.string().trim().max(120).nullable().optional(),
  dueDateIso: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .nullable()
    .optional(),
  requirementId: z.number().int().positive().nullable().optional(),
  priority: z.enum(['high', 'medium', 'low']).optional(),
  status: z.enum(['pending', 'in_progress', 'completed', 'blocked']).optional(),
});

export const UpdateProjectKnowledgeMetaSchema = z.object({
  clientName: z.string().trim().max(160).nullable().optional(),
  targetTimeline: z.string().trim().max(200).nullable().optional(),
  budgetInfo: z.string().trim().max(200).nullable().optional(),
});

export const GroqKnowledgeSearchResponseSchema = z.object({
  answer: z.string().trim().min(1),
  grounded: z.boolean(),
  citations: z
    .array(
      z.object({
        knowledge_item_id: z.number().int().positive(),
        quote: z.string().trim().nullable().optional().default(null),
      })
    )
    .default([]),
  no_answer_reason: z.string().trim().nullable().optional().default(null),
});

export const GroqDocumentExtractSchema = z.object({
  requirements: z
    .array(
      z.object({
        title: z.string().trim().min(2).max(200),
        description: z.string().trim().min(4).max(1000),
        category: z.string().trim().min(2).max(80).default('General'),
        source_quote: z.string().trim().nullable().optional().default(null),
        is_potential_scope_change: z.boolean().optional().default(false),
      })
    )
    .default([]),
  decisions: z
    .array(
      z.object({
        title: z.string().trim().min(2).max(200),
        description: z.string().trim().min(4).max(1000),
        decision_type: z
          .enum(['scope', 'technical', 'timeline', 'budget', 'clarification'])
          .default('scope'),
        decision_maker: z.string().trim().nullable().optional().default(null),
        source_quote: z.string().trim().nullable().optional().default(null),
      })
    )
    .default([]),
  action_items: z
    .array(
      z.object({
        task: z.string().trim().min(3).max(400),
        owner: z.string().trim().nullable().optional().default(null),
        deadline: z.string().trim().nullable().optional().default(null),
        priority: z.enum(['high', 'medium', 'low']).default('medium'),
        evidence_quote: z.string().trim().nullable().optional().default(null),
      })
    )
    .default([]),
  questions: z
    .array(
      z.object({
        question: z.string().trim().min(5).max(500),
        related_requirement: z.string().trim().min(2).max(200),
        why_it_matters: z.string().trim().min(4).max(500),
        priority: z.enum(['critical', 'important', 'optional']).default('important'),
      })
    )
    .default([]),
});

export type GroqDocumentExtractResponse = z.infer<
  typeof GroqDocumentExtractSchema
>;
