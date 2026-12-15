import { z } from 'zod';

export const MeetingIdParamSchema = z.coerce.number().int().positive();
export const QuestionIdParamSchema = z.coerce.number().int().positive();
export const GapIdParamSchema = z.coerce.number().int().positive();

const optionalProjectIdSchema = z
  .union([z.coerce.number().int().positive(), z.literal(''), z.null()])
  .optional()
  .transform((val) => (typeof val === 'number' ? val : null));

export const MeetingUploadMetadataSchema = z.object({
  projectName: z
    .string()
    .trim()
    .min(1, 'Please enter a project name.')
    .max(160, 'Project name must be 160 characters or fewer.'),
  meetingTitle: z
    .string()
    .trim()
    .min(1, 'Please enter a meeting title.')
    .max(200, 'Meeting title must be 200 characters or fewer.'),
  meetingDate: z
    .string()
    .trim()
    .regex(/^\d{4}-\d{2}-\d{2}$/, 'Meeting date must be in YYYY-MM-DD format.'),
  projectId: optionalProjectIdSchema,
  consentConfirmed: z
    .union([z.boolean(), z.literal('true'), z.literal('false')])
    .transform((val) => val === true || val === 'true')
    .refine((val) => val === true, {
      message:
        'Please confirm participant consent before uploading and analyzing a meeting transcript.',
    }),
});

export const MeetingIngestSchema = z.object({
  projectName: z
    .string()
    .trim()
    .min(1, 'Please enter a project name.')
    .max(160, 'Project name must be 160 characters or fewer.'),
  meetingTitle: z
    .string()
    .trim()
    .min(1, 'Please enter a meeting title.')
    .max(200, 'Meeting title must be 200 characters or fewer.'),
  meetingDate: z
    .string()
    .trim()
    .regex(/^\d{4}-\d{2}-\d{2}$/, 'Meeting date must be in YYYY-MM-DD format.'),
  projectId: optionalProjectIdSchema,
  sourceType: z
    .enum([
      'transcript_upload',
      'google_meet',
      'zoom',
      'microsoft_teams',
      'chrome_extension',
    ])
    .default('chrome_extension'),
  originalFilename: z
    .string()
    .trim()
    .min(1)
    .max(200)
    .optional(),
  fileType: z
    .enum(['txt', 'docx', 'pdf', 'google_doc', 'live_capture'])
    .optional(),
  transcriptText: z
    .string()
    .trim()
    .min(
      30,
      'Transcript text must be at least 30 characters for reliable requirement analysis.'
    )
    .max(
      120000,
      'Transcript text exceeds maximum ingestion size (120,000 characters).'
    ),
  consentConfirmed: z
    .boolean()
    .refine((val) => val === true, {
      message:
        'Explicit participant consent is required before ingesting a meeting transcript.',
    }),
  autoAnalyze: z.boolean().optional().default(false),
});

const nullableCleanString = z
  .string()
  .trim()
  .nullable()
  .optional()
  .transform((val) => {
    if (!val) return null;
    const lower = val.toLowerCase();
    if (
      lower === 'null' ||
      lower === 'none' ||
      lower === 'n/a' ||
      lower === 'unknown' ||
      lower === 'unavailable' ||
      lower === 'not specified'
    ) {
      return null;
    }
    return val;
  });

export const GroqMeetingRequirementItemSchema = z.object({
  title: z.string().trim().min(1),
  description: z.string().trim().min(1),
  evidence_quote: nullableCleanString,
  category: z.string().trim().optional().default('General'),
  speaker: nullableCleanString,
  timestamp: nullableCleanString,
  confidence: z.enum(['high', 'medium', 'low']).optional().default('medium'),
  conflict_detail: nullableCleanString,
});

export const GroqMeetingActionItemSchema = z.object({
  task: z.string().trim().min(1),
  owner: nullableCleanString,
  deadline: nullableCleanString,
  evidence_quote: nullableCleanString,
  speaker: nullableCleanString,
  timestamp: nullableCleanString,
});

export const GroqMeetingDependencySchema = z.object({
  decision: z.string().trim().min(1),
  related_requirement: z.string().trim().min(1),
  reason: z.string().trim().min(1),
});

export const GroqMeetingGapSchema = z.object({
  gap_type: z.enum([
    'existing_not_discussed',
    'new_from_meeting',
    'unresolved_existing',
    'conflict_with_brief',
    'decision_needed',
    'dependency_gap',
  ]),
  title: z.string().trim().min(1),
  description: z.string().trim().min(1),
  existing_brief_reference: nullableCleanString,
  meeting_evidence: nullableCleanString,
  recommended_action: z.string().trim().min(1),
  severity: z.enum(['critical', 'important', 'optional']).optional().default('important'),
});

export const GroqMeetingQuestionSchema = z.object({
  question: z.string().trim().min(1),
  why_it_matters: z.string().trim().min(1),
  related_requirement: z.string().trim().min(1),
  priority: z.enum(['critical', 'important', 'optional']).optional().default('important'),
});

export const GroqMeetingAnalysisResponseSchema = z.object({
  meeting_summary: z.string().trim().min(1),
  confirmed_requirements: z.array(GroqMeetingRequirementItemSchema).default([]),
  discussed_not_finalized: z.array(GroqMeetingRequirementItemSchema).default([]),
  missing_requirements: z.array(GroqMeetingRequirementItemSchema).default([]),
  unclear_requirements: z.array(GroqMeetingRequirementItemSchema).default([]),
  conflicting_requirements: z.array(GroqMeetingRequirementItemSchema).default([]),
  action_items: z.array(GroqMeetingActionItemSchema).default([]),
  requirement_dependencies: z.array(GroqMeetingDependencySchema).default([]),
  requirement_gaps: z.array(GroqMeetingGapSchema).default([]),
  clarification_questions: z.array(GroqMeetingQuestionSchema).default([]),
  readiness_assessment: z
    .object({
      status: z
        .enum([
          'ready_for_planning',
          'needs_clarification',
          'critical_decisions_pending',
        ])
        .optional()
        .default('needs_clarification'),
      reason: z
        .string()
        .trim()
        .optional()
        .default('Review open decisions and clarification items before finalizing scope.'),
    })
    .default({
      status: 'needs_clarification',
      reason: 'Review open decisions and clarification items before finalizing scope.',
    }),
});

export type GroqMeetingAnalysisResponse = z.infer<
  typeof GroqMeetingAnalysisResponseSchema
>;

export const UpdateMeetingQuestionSchema = z.object({
  question: z.string().trim().min(1).max(1000).optional(),
  whyItMatters: z.string().trim().min(1).max(1500).optional(),
  priority: z.enum(['critical', 'important', 'optional']).optional(),
  status: z.enum(['pending', 'resolved']).optional(),
  clientAnswer: z.string().trim().max(3000).nullable().optional(),
});

export const UpdateMeetingGapSchema = z.object({
  status: z.enum(['open', 'applied', 'dismissed']),
});

export const ApplyMeetingUpdatesSchema = z.object({
  projectId: z.number().int().positive(),
  selectedRequirementIds: z.array(z.number().int().positive()).max(100).default([]),
  selectedGapIds: z.array(z.number().int().positive()).max(100).default([]),
  selectedQuestionIds: z.array(z.number().int().positive()).max(100).default([]),
});

export const MeetingSourceTypeEnum = z.enum([
  'transcript_upload',
  'google_meet',
  'zoom',
  'microsoft_teams',
  'chrome_extension',
]);

export const MeetingSessionCreateSchema = z.object({
  clientSessionId: z.string().trim().min(6).max(120),
  externalMeetingKey: z.string().trim().max(160).optional(),
  projectId: optionalProjectIdSchema,
  projectName: z.string().trim().min(1).max(160).default('Client Project'),
  meetingTitle: z.string().trim().min(1).max(200).default('Live Client Meeting'),
  meetingDate: z
    .string()
    .trim()
    .regex(/^\d{4}-\d{2}-\d{2}$/, 'Meeting date must be in YYYY-MM-DD format.'),
  sourceType: MeetingSourceTypeEnum.default('chrome_extension'),
  consentConfirmed: z
    .boolean()
    .refine((val) => val === true, {
      message: 'Explicit participant consent is required to start a live meeting session.',
    }),
});

export const MeetingCaptionItemSchema = z.object({
  captionId: z.string().trim().min(2).max(160),
  platform: MeetingSourceTypeEnum.default('chrome_extension'),
  speakerId: z.string().trim().max(120).nullable().optional(),
  speakerName: z.string().trim().max(120).nullable().optional(),
  text: z.string().trim().min(1).max(4000),
  timestamp: z.string().trim().max(40).nullable().optional(),
  capturedAt: z.string().trim().max(64).optional(),
  sequenceNumber: z.coerce.number().int().min(1).max(1000000),
  captureStatus: z.enum(['interim', 'final']).default('final'),
  sourceMetadata: z.record(z.string(), z.unknown()).optional(),
});

export const MeetingCaptionBatchSchema = z.object({
  captions: z
    .array(MeetingCaptionItemSchema)
    .min(1, 'At least one caption item is required.')
    .max(100, 'Batch size cannot exceed 100 captions.'),
  captureStatus: z
    .enum([
      'idle',
      'waiting_for_captions',
      'capturing',
      'paused',
      'unavailable',
      'completed',
      'interrupted',
    ])
    .optional(),
  meetingStatus: z
    .enum(['detected', 'active', 'capturing', 'syncing', 'sync_pending', 'completed', 'interrupted'])
    .optional(),
});

export const MeetingCompleteSchema = z.object({
  status: z.enum(['completed', 'interrupted']).default('completed'),
  autoAnalyze: z.boolean().optional().default(false),
  forceReanalyze: z.boolean().optional().default(false),
});

export const MeetingAnalyzeOptionsSchema = z.object({
  forceReanalyze: z.boolean().optional().default(false),
});

export const MeetingCaptionsQuerySchema = z.object({
  afterSeq: z.coerce.number().int().min(0).optional().default(0),
  limit: z.coerce.number().int().min(1).max(1000).optional().default(500),
});
