import type {
  ClarificationPriority,
  ProjectSummaryRecord,
  ReadinessStatus,
} from '../../../types/briefready.ts';
import type {
  GapStatus,
  MeetingAnalysisStageId,
  MeetingCaptionRecord,
  MeetingCaptureStatus,
  MeetingDetailRecord,
  MeetingRequirementClassification,
  MeetingSourceType,
  MeetingStatus,
  MeetingSummaryRecord,
  RequirementGapType,
} from '../../../types/meetings.ts';

export type {
  ClarificationPriority,
  GapStatus,
  MeetingAnalysisStageId,
  MeetingCaptionRecord,
  MeetingCaptureStatus,
  MeetingDetailRecord,
  MeetingRequirementClassification,
  MeetingSourceType,
  MeetingStatus,
  MeetingSummaryRecord,
  ProjectSummaryRecord,
  ReadinessStatus,
  RequirementGapType,
};

export type ReqTabId = MeetingRequirementClassification | 'action_items';

export interface MeetingIntelligencePageProps {
  projects: ProjectSummaryRecord[];
  activeProjectId: number | null;
  meetings: MeetingSummaryRecord[];
  activeMeeting: MeetingDetailRecord | null;
  loadingMeetings: boolean;
  loadingMeetingDetail: boolean;
  uploading: boolean;
  analyzing: boolean;
  activeStage: MeetingAnalysisStageId | null;
  completedStages: MeetingAnalysisStageId[];
  errorMessage: string | null;
  groqConfigured: boolean | null;
  reqTab?: ReqTabId;
  gapStatusFilter?: 'all' | GapStatus;
  onChangeReqTab?: (tab: ReqTabId) => void;
  onChangeGapStatusFilter?: (status: 'all' | GapStatus) => void;
  onUploadAndAnalyze: (input: {
    file: File;
    projectName: string;
    meetingTitle: string;
    meetingDate: string;
    projectId: number | null;
    consentConfirmed: boolean;
    sourceType?: MeetingSourceType;
  }) => Promise<void>;
  onReanalyzeMeeting: (meetingId: number) => Promise<void>;
  onSelectMeeting: (meetingId: number) => Promise<void>;
  onRefreshMeeting?: (meetingId: number) => Promise<void>;
  onRequestDeleteMeeting: (meeting: MeetingSummaryRecord) => void;
  onUpdateQuestion: (
    meetingId: number,
    questionId: number,
    updates: {
      question?: string;
      status?: 'pending' | 'resolved';
      clientAnswer?: string | null;
      priority?: ClarificationPriority;
    }
  ) => Promise<void>;
  onDeleteQuestion: (meetingId: number, questionId: number) => Promise<void>;
  onUpdateGapStatus: (
    meetingId: number,
    gapId: number,
    status: GapStatus
  ) => Promise<void>;
  onApplyUpdatesToBrief: (
    meetingId: number,
    payload: {
      projectId: number;
      selectedRequirementIds: number[];
      selectedGapIds: number[];
      selectedQuestionIds: number[];
    }
  ) => Promise<void>;
  onNotify: (message: string, tone: 'success' | 'error' | 'info') => void;
  onOpenProjectBrief: (projectId: number) => void;
  onCreateProject?: () => void;
}
