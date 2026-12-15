import type { ClarificationPriority, ReadinessStatus } from './briefready.ts';

export type MeetingSourceType =
  | 'transcript_upload'
  | 'google_meet'
  | 'zoom'
  | 'microsoft_teams'
  | 'chrome_extension';

export type MeetingStatus =
  | 'detected'
  | 'active'
  | 'capturing'
  | 'syncing'
  | 'sync_pending'
  | 'completed'
  | 'interrupted'
  | 'uploaded'
  | 'analyzing'
  | 'analyzed'
  | 'failed';

export type MeetingCaptureStatus =
  | 'idle'
  | 'waiting_for_captions'
  | 'capturing'
  | 'paused'
  | 'unavailable'
  | 'completed'
  | 'interrupted';

export type CaptionSegmentStatus = 'interim' | 'final';

export interface MeetingCaptionRecord {
  id: number;
  meetingId: number;
  captionId: string;
  platform: MeetingSourceType;
  speakerId: string | null;
  speakerName: string | null;
  text: string;
  timestamp: string | null;
  capturedAt: string;
  sequenceNumber: number;
  captureStatus: CaptionSegmentStatus;
  sourceMetadata: Record<string, unknown> | null;
}

export interface CaptionBatchAckResponse {
  meetingId: number;
  acceptedCaptionIds: string[];
  alreadyExistingCaptionIds: string[];
  rejectedCaptions: Array<{ captionId: string; reason: string }>;
  totalCaptions: number;
  wordCount: number;
  lastSyncedAt: string;
  meetingStatus: MeetingStatus;
  captureStatus: MeetingCaptureStatus;
}

export type MeetingFileType =
  | 'txt'
  | 'docx'
  | 'pdf'
  | 'google_doc'
  | 'live_capture';

export interface IngestMeetingPayload {
  projectName: string;
  meetingTitle: string;
  meetingDate: string;
  projectId: number | null;
  sourceType: MeetingSourceType;
  originalFilename?: string;
  fileType?: MeetingFileType;
  transcriptText: string;
  consentConfirmed: boolean;
  autoAnalyze?: boolean;
}

export type MeetingRequirementClassification =
  | 'confirmed'
  | 'discussed_not_finalized'
  | 'missing'
  | 'unclear'
  | 'conflicting';

export type RequirementConfidence = 'high' | 'medium' | 'low';

export type RequirementGapType =
  | 'existing_not_discussed'
  | 'new_from_meeting'
  | 'unresolved_existing'
  | 'conflict_with_brief'
  | 'decision_needed'
  | 'dependency_gap';

export type GapStatus = 'open' | 'applied' | 'dismissed';

export type MeetingQuestionStatus = 'pending' | 'resolved';

export interface MeetingDependencyItem {
  id: string;
  decision: string;
  relatedRequirement: string;
  reason: string;
  isAiSuggestion: true;
}

export interface MeetingTranscriptRecord {
  id: number;
  meetingId: number;
  originalFilename: string;
  fileType: MeetingFileType;
  fileSizeBytes: number;
  extractedText: string;
  wordCount: number;
  createdAt: string;
}

export interface MeetingAnalysisRecord {
  id: number;
  meetingId: number;
  meetingSummary: string;
  requirementDependencies: MeetingDependencyItem[];
  readinessStatus: ReadinessStatus;
  readinessReason: string;
  analyzedAt: string;
}

export interface MeetingRequirementRecord {
  id: number;
  meetingId: number;
  classification: MeetingRequirementClassification;
  title: string;
  description: string;
  evidenceQuote: string | null;
  category: string;
  speaker: string | null;
  timestamp: string | null;
  confidence: RequirementConfidence;
  isAiSuggestion: boolean;
  conflictDetail: string | null;
  createdAt: string;
}

export interface RequirementGapRecord {
  id: number;
  meetingId: number;
  gapType: RequirementGapType;
  title: string;
  description: string;
  existingBriefReference: string | null;
  meetingEvidence: string | null;
  recommendedAction: string;
  severity: ClarificationPriority;
  status: GapStatus;
  createdAt: string;
}

export interface MeetingActionItemRecord {
  id: number;
  meetingId: number;
  task: string;
  owner: string | null;
  deadline: string | null;
  evidenceQuote: string | null;
  speaker: string | null;
  timestamp: string | null;
  createdAt: string;
}

export interface MeetingClarificationQuestionRecord {
  id: number;
  meetingId: number;
  question: string;
  whyItMatters: string;
  relatedRequirement: string;
  priority: ClarificationPriority;
  status: MeetingQuestionStatus;
  clientAnswer: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface BriefAppliedChangeSummary {
  addedConfirmedScope: Array<{ title: string; sourceQuote: string | null }>;
  addedUnresolvedDecisions: Array<{ topic: string; reason: string }>;
  addedClarificationQuestions: Array<{ question: string; priority: ClarificationPriority }>;
  resolvedGapIds: number[];
}

export interface BriefUpdateHistoryRecord {
  id: number;
  projectId: number;
  meetingId: number | null;
  summary: string;
  appliedChanges: BriefAppliedChangeSummary;
  appliedAt: string;
}

export interface MeetingSummaryRecord {
  id: number;
  projectId: number | null;
  projectName: string;
  title: string;
  meetingDate: string;
  sourceType: MeetingSourceType;
  status: MeetingStatus;
  captureStatus?: MeetingCaptureStatus | null;
  lastSyncedAt?: string | null;
  syncError?: string | null;
  captionCount?: number;
  filename: string | null;
  wordCount: number;
  readinessStatus: ReadinessStatus | null;
  confirmedCount: number;
  discussedCount: number;
  missingCount: number;
  unclearCount: number;
  conflictingCount: number;
  gapCount: number;
  pendingQuestionCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface MeetingDetailRecord {
  id: number;
  projectId: number | null;
  projectName: string;
  title: string;
  meetingDate: string;
  sourceType: MeetingSourceType;
  consentConfirmed: boolean;
  status: MeetingStatus;
  clientSessionId?: string | null;
  externalMeetingKey?: string | null;
  captureStatus?: MeetingCaptureStatus | null;
  lastSyncedAt?: string | null;
  syncError?: string | null;
  endedAt?: string | null;
  captions?: MeetingCaptionRecord[];
  transcript: MeetingTranscriptRecord | null;
  analysis: MeetingAnalysisRecord | null;
  requirements: MeetingRequirementRecord[];
  gaps: RequirementGapRecord[];
  actionItems: MeetingActionItemRecord[];
  questions: MeetingClarificationQuestionRecord[];
  updateHistory: BriefUpdateHistoryRecord[];
  createdAt: string;
  updatedAt: string;
}

export type MeetingAnalysisStageId =
  | 'loading_transcript'
  | 'analyzing_meeting'
  | 'verifying_evidence'
  | 'detecting_gaps'
  | 'saving_report';
