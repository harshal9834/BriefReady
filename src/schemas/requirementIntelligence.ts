import { z } from 'zod';

export const RequirementIdParamSchema = z.coerce.number().int().positive();
export const CriterionIdParamSchema = z.coerce.number().int().positive();
export const ConflictIdParamSchema = z.coerce.number().int().positive();
export const DuplicateIdParamSchema = z.coerce.number().int().positive();
export const DependencyIdParamSchema = z.coerce.number().int().positive();
export const ScopeChangeIdParamSchema = z.coerce.number().int().positive();

export const RunDeepIntelligenceSchema = z.object({
  force: z.boolean().optional().default(false),
});

export const GenerateAcceptanceCriteriaSchema = z.object({
  force: z.boolean().optional().default(false),
});

export const UpdateAcceptanceCriterionSchema = z.object({
  criterionText: z.string().trim().min(3).max(1000).optional(),
  approvalStatus: z.enum(['ai_suggested', 'approved', 'rejected']).optional(),
});

export const RequirementDecisionSchema = z.object({
  action: z.enum(['approve', 'reject', 'propose', 'reset_review']),
  reason: z.string().trim().max(500).optional(),
});

export const ResolveConflictSchema = z.object({
  resolutionStatus: z.enum([
    'open',
    'resolved_keep_a',
    'resolved_keep_b',
    'resolved_merged',
    'dismissed',
  ]),
  resolutionNote: z.string().trim().max(1500).optional(),
  mergedTitle: z.string().trim().min(1).max(240).optional(),
  mergedDescription: z.string().trim().min(1).max(2000).optional(),
});

export const ResolveDuplicateSchema = z.object({
  action: z.enum(['merge', 'retain_separate', 'reject']),
  mergedTitle: z.string().trim().min(1).max(240).optional(),
  mergedDescription: z.string().trim().min(1).max(2000).optional(),
});

export const UpdateDependencyApprovalSchema = z.object({
  approvalStatus: z.enum(['ai_suggested', 'approved', 'rejected']),
});

export const ScopeChangeRequestSchema = z.object({
  requestText: z
    .string()
    .trim()
    .min(10, 'Please enter at least 10 characters describing the new client request.')
    .max(20000, 'Scope change request cannot exceed 20,000 characters.'),
  force: z.boolean().optional().default(false),
});

export const ScopeChangeDecisionSchema = z.object({
  decision: z.enum(['approve', 'reject']),
  reviewNote: z.string().trim().max(1500).optional(),
  addApprovedRequirement: z.boolean().optional().default(true),
});

// ============================================================================
// Groq Structured JSON Response Schemas
// ============================================================================

export const GroqDeepIntelligenceResponseSchema = z.object({
  ambiguities: z
    .array(
      z.object({
        requirement_id: z.number().int().positive().nullable().optional(),
        requirement_title: z.string().trim().min(1),
        vague_phrases: z.array(z.string().trim().min(1)).default([]),
        why_ambiguous: z.string().trim().min(1),
        clarification_questions: z
          .array(
            z.object({
              question: z.string().trim().min(1),
              why_it_matters: z.string().trim().min(1),
              priority: z.enum(['critical', 'important', 'optional']).default('important'),
            })
          )
          .default([]),
      })
    )
    .default([]),
  conflicts: z
    .array(
      z.object({
        requirement_a_id: z.number().int().positive().nullable().optional(),
        source_a_label: z.string().trim().min(1),
        source_a_quote: z.string().trim().nullable().optional(),
        source_a_text: z.string().trim().min(1),
        requirement_b_id: z.number().int().positive().nullable().optional(),
        source_b_label: z.string().trim().min(1),
        source_b_quote: z.string().trim().nullable().optional(),
        source_b_text: z.string().trim().min(1),
        explanation: z.string().trim().min(1),
        severity: z.enum(['critical', 'important']).default('important'),
      })
    )
    .default([]),
  duplicates: z
    .array(
      z.object({
        primary_requirement_id: z.number().int().positive(),
        duplicate_requirement_id: z.number().int().positive(),
        similarity_score: z.number().min(0).max(100).default(80),
        similarity_reason: z.string().trim().min(1),
      })
    )
    .default([]),
  dependencies: z
    .array(
      z.object({
        parent_requirement_id: z.number().int().positive().nullable().optional(),
        parent_title: z.string().trim().min(1),
        dependent_requirement_id: z.number().int().positive().nullable().optional(),
        dependent_title: z.string().trim().min(1),
        dependency_type: z
          .enum(['depends_on', 'blocks', 'related_to', 'needs_clarification'])
          .default('depends_on'),
        reason: z.string().trim().min(1),
      })
    )
    .default([]),
});

export type GroqDeepIntelligenceResponse = z.infer<
  typeof GroqDeepIntelligenceResponseSchema
>;

export const GroqAcceptanceCriteriaResponseSchema = z.object({
  criteria: z.array(z.string().trim().min(5).max(600)).min(1).max(10),
});

export type GroqAcceptanceCriteriaResponse = z.infer<
  typeof GroqAcceptanceCriteriaResponseSchema
>;

export const GroqScopeChangeResponseSchema = z.object({
  is_scope_change: z.boolean(),
  new_feature_title: z.string().trim().min(1).max(200),
  new_feature_description: z.string().trim().min(1).max(2000),
  original_scope_refs: z.array(z.string().trim().min(1)).default([]),
  affected_requirements: z
    .array(
      z.object({
        requirement_id: z.number().int().positive().nullable().optional(),
        title: z.string().trim().min(1),
        impact_type: z.enum(['direct', 'potential']).default('potential'),
        reason: z.string().trim().min(1),
      })
    )
    .default([]),
  new_dependencies: z.array(z.string().trim().min(1)).default([]),
  technical_impact: z.string().trim().min(1),
  timeline_impact: z.string().trim().min(1),
  cost_impact: z.string().trim().min(1),
  risks: z.array(z.string().trim().min(1)).default([]),
  clarification_questions: z.array(z.string().trim().min(1)).default([]),
});

export type GroqScopeChangeResponse = z.infer<
  typeof GroqScopeChangeResponseSchema
>;
