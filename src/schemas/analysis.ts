import { z } from 'zod';

export const AnalyzeRequestSchema = z.object({
  originalRequest: z
    .string()
    .trim()
    .min(10, 'Please enter at least 10 characters of the client request so BriefReady can analyze it.')
    .max(20000, 'Client request exceeds the 20,000-character limit. Please shorten the text and try again.'),
  projectTitle: z.string().trim().max(160).optional(),
});

export const GroqConfirmedRequirementSchema = z.object({
  title: z.string().trim().min(1),
  description: z.string().trim().min(1),
  source_quote: z.string().trim().min(1),
  category: z.string().trim().default('Functional'),
  status: z.literal('confirmed').default('confirmed'),
});

export const GroqUnclearRequirementSchema = z.object({
  title: z.string().trim().min(1),
  description: z.string().trim().optional().default(''),
  source_quote: z.string().trim().optional().default(''),
  reason: z.string().trim().min(1),
  what_needs_clarification: z.string().trim().optional().default(''),
  clarification_question: z.string().trim().min(1),
  category: z.string().trim().optional().default('Scope'),
  status: z.literal('unclear').default('unclear'),
});

export const GroqMissingInfoSchema = z.object({
  field: z.string().trim().min(1),
  reason: z.string().trim().min(1),
  clarification_question: z.string().trim().min(1),
  category: z.string().trim().optional().default('Planning'),
  status: z.literal('missing').default('missing'),
});

export const GroqDependencySchema = z.object({
  decision: z.string().trim().min(1),
  related_requirement: z.string().trim().min(1),
  reason: z.string().trim().min(1),
});

export const GroqClarificationQuestionSchema = z.object({
  question: z.string().trim().min(1),
  related_requirement: z.string().trim().min(1),
  why_it_matters: z.string().trim().optional().default('Needed to avoid assumptions during planning and estimation.'),
  priority: z.enum(['critical', 'important', 'optional']),
  priority_reason: z.string().trim().optional().default('Impacts implementation scope or planning accuracy.'),
});

export const GroqReadinessSchema = z.object({
  status: z.enum([
    'ready_for_planning',
    'needs_clarification',
    'critical_decisions_pending',
  ]),
  blocking_decisions: z.array(z.string().trim().min(1)).default([]),
});

export const GroqAnalysisResponseSchema = z.object({
  project_title: z.string().trim().min(1).max(160),
  summary: z.string().trim().min(1),
  confirmed_requirements: z.array(GroqConfirmedRequirementSchema).default([]),
  unclear_requirements: z.array(GroqUnclearRequirementSchema).default([]),
  missing_information: z.array(GroqMissingInfoSchema).default([]),
  dependencies: z.array(GroqDependencySchema).default([]),
  clarification_questions: z.array(GroqClarificationQuestionSchema).default([]),
  readiness: GroqReadinessSchema.default({
    status: 'needs_clarification',
    blocking_decisions: [],
  }),
});

export type GroqAnalysisResponse = z.infer<typeof GroqAnalysisResponseSchema>;

export const ProjectIdParamSchema = z.coerce.number().int().positive();

export const CreateProjectSchema = z.object({
  title: z.string().trim().min(1).max(160),
  originalRequest: z.string().trim().min(10).max(20000),
  summary: z.string().trim().max(4000).optional(),
});

export const UpdateProjectSchema = z.object({
  title: z.string().trim().min(1).max(160).optional(),
  summary: z.string().trim().min(1).max(4000).optional(),
});

export const UpdateBriefSchema = z.object({
  projectTitle: z.string().trim().min(1).max(160),
  projectOverview: z.string().trim().max(8000),
  projectObjectives: z.array(z.string().trim().max(500)).max(50),
  confirmedScope: z
    .array(
      z.object({
        id: z.string().min(1).max(80),
        title: z.string().trim().min(1).max(240),
        description: z.string().trim().max(2000),
        sourceQuote: z.string().trim().max(1000).nullable(),
        category: z.string().trim().max(100),
        sourceType: z.enum(['confirmed', 'ai_suggestion']),
      })
    )
    .max(100),
  functionalRequirements: z
    .array(
      z.object({
        id: z.string().min(1).max(80),
        title: z.string().trim().min(1).max(240),
        description: z.string().trim().max(2000),
        sourceQuote: z.string().trim().max(1000).nullable(),
        category: z.string().trim().max(100),
        status: z.enum(['confirmed', 'to_be_confirmed']),
      })
    )
    .max(100),
  nonFunctionalRequirements: z
    .array(
      z.object({
        id: z.string().min(1).max(80),
        title: z.string().trim().min(1).max(240),
        description: z.string().trim().max(2000),
        sourceQuote: z.string().trim().max(1000).nullable(),
        category: z.string().trim().max(100),
        status: z.enum(['confirmed', 'to_be_confirmed']),
      })
    )
    .max(100),
  deliverablesChecklist: z
    .array(
      z.object({
        id: z.string().min(1).max(80),
        label: z.string().trim().min(1).max(400),
        completed: z.boolean(),
        sourceType: z.enum(['confirmed', 'ai_suggestion']),
      })
    )
    .max(100),
  constraintsAndResponsibilities: z
    .array(
      z.object({
        id: z.string().min(1).max(80),
        area: z.string().trim().min(1).max(160),
        detail: z.string().trim().max(2000),
        status: z.enum(['confirmed', 'to_be_confirmed']),
      })
    )
    .max(50),
  unresolvedDecisions: z
    .array(
      z.object({
        id: z.string().min(1).max(80),
        topic: z.string().trim().min(1).max(240),
        reason: z.string().trim().max(2000),
        status: z.literal('To Be Confirmed'),
      })
    )
    .max(100),
  clientClarificationQuestions: z
    .array(
      z.object({
        id: z.string().min(1).max(80),
        question: z.string().trim().min(1).max(1000),
        relatedRequirement: z.string().trim().max(240),
        priority: z.enum(['critical', 'important', 'optional']),
        isResolved: z.boolean(),
      })
    )
    .max(100),
});

export const UpdateClarificationSchema = z.object({
  clarificationId: z.number().int().positive(),
  question: z.string().trim().min(1).max(1000).optional(),
  isResolved: z.boolean().optional(),
  clientAnswer: z.string().trim().max(3000).nullable().optional(),
  priority: z.enum(['critical', 'important', 'optional']).optional(),
  relatedRequirementUpdate: z
    .object({
      requirementId: z.number().int().positive(),
      title: z.string().trim().min(1).max(240).optional(),
      description: z.string().trim().min(1).max(2000).optional(),
      status: z.enum(['confirmed', 'unclear', 'missing']).optional(),
    })
    .optional(),
});

export const RequirementStatusEnum = z.enum([
  'confirmed',
  'unclear',
  'missing',
  'conflicting',
  'duplicate',
  'proposed',
  'rejected',
  'approved',
]);

export const UpdateRequirementSchema = z.object({
  title: z.string().trim().min(1).max(240).optional(),
  description: z.string().trim().min(1).max(2000).optional(),
  status: RequirementStatusEnum.optional(),
  category: z.string().trim().min(1).max(100).optional(),
  changeReason: z.string().trim().max(500).optional(),
});

export const CreateRequirementSchema = z.object({
  title: z.string().trim().min(1, 'Requirement title is required.').max(240),
  description: z
    .string()
    .trim()
    .min(1, 'Requirement description is required.')
    .max(2000),
  status: RequirementStatusEnum.default('unclear'),
  category: z.string().trim().min(1).max(100).default('Functional'),
  sourceQuote: z.string().trim().max(1000).nullable().optional(),
  reason: z.string().trim().max(1000).nullable().optional(),
  whatNeedsClarification: z.string().trim().max(1000).nullable().optional(),
  clarificationQuestion: z.string().trim().max(1000).nullable().optional(),
  sourceType: z
    .enum([
      'client_message',
      'meeting_transcript',
      'uploaded_document',
      'manual',
      'ai_suggestion',
    ])
    .optional(),
  sourceAuthor: z.string().trim().max(120).nullable().optional(),
  sourceLocation: z.string().trim().max(120).nullable().optional(),
});

export const RequirementFilterQuerySchema = z.object({
  status: RequirementStatusEnum.optional(),
});
