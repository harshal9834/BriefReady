import { useCallback, useState } from 'react';
import {
  analyzeMeetingStream,
  applyMeetingUpdatesApi,
  deleteMeetingApi,
  deleteMeetingQuestionApi,
  fetchMeetingById,
  fetchMeetings,
  updateMeetingGapApi,
  updateMeetingQuestionApi,
  uploadMeetingTranscript,
} from '../services/meetingService.ts';
import type {
  ClarificationPriority,
  GapStatus,
  MeetingAnalysisStageId,
  MeetingDetailRecord,
  MeetingSourceType,
  MeetingSummaryRecord,
} from '../types/meeting.types.ts';

interface UseMeetingsOptions {
  getIdToken: () => Promise<string>;
  notify: (message: string, tone: 'success' | 'error' | 'info') => void;
  onBriefUpdated?: (projectId: number) => Promise<void>;
}

export function useMeetings({
  getIdToken,
  notify,
  onBriefUpdated,
}: UseMeetingsOptions) {
  const [meetings, setMeetings] = useState<MeetingSummaryRecord[]>([]);
  const [loadingMeetings, setLoadingMeetings] = useState(false);
  const [activeMeeting, setActiveMeeting] =
    useState<MeetingDetailRecord | null>(null);
  const [loadingMeetingDetail, setLoadingMeetingDetail] = useState(false);
  const [uploadingMeeting, setUploadingMeeting] = useState(false);
  const [analyzingMeeting, setAnalyzingMeeting] = useState(false);
  const [meetingStage, setMeetingStage] =
    useState<MeetingAnalysisStageId | null>(null);
  const [completedMeetingStages, setCompletedMeetingStages] = useState<
    MeetingAnalysisStageId[]
  >([]);
  const [meetingError, setMeetingError] = useState<string | null>(null);
  const [meetingNotFound, setMeetingNotFound] = useState(false);

  const resetMeetingsState = useCallback(() => {
    setMeetings([]);
    setActiveMeeting(null);
    setMeetingError(null);
    setMeetingNotFound(false);
  }, []);

  const loadMeetings = useCallback(async () => {
    setLoadingMeetings(true);
    try {
      const token = await getIdToken();
      const list = await fetchMeetings(token);
      setMeetings(list);
    } catch (err) {
      notify(
        err instanceof Error ? err.message : 'Unable to load meeting history.',
        'error'
      );
    } finally {
      setLoadingMeetings(false);
    }
  }, [getIdToken, notify]);

  const refreshMeetingSilently = useCallback(
    async (meetingId: number) => {
      try {
        const token = await getIdToken();
        const detail = await fetchMeetingById(token, meetingId);
        setActiveMeeting(detail);
      } catch {
        // silent background refresh
      }
    },
    [getIdToken]
  );

  const selectMeeting = useCallback(
    async (meetingId: number): Promise<boolean> => {
      setLoadingMeetingDetail(true);
      setMeetingError(null);
      setMeetingNotFound(false);
      try {
        const token = await getIdToken();
        const detail = await fetchMeetingById(token, meetingId);
        setActiveMeeting(detail);
        return true;
      } catch (err) {
        const status =
          typeof err === 'object' && err !== null && 'status' in err
            ? Number((err as { status?: number }).status)
            : 500;
        if (status === 404 || status === 400) {
          setActiveMeeting(null);
          setMeetingNotFound(true);
        } else {
          notify(
            err instanceof Error
              ? err.message
              : 'Unable to load meeting report.',
            'error'
          );
        }
        return false;
      } finally {
        setLoadingMeetingDetail(false);
      }
    },
    [getIdToken, notify]
  );

  const runMeetingAnalysis = useCallback(
    async (meetingId: number) => {
      setMeetingError(null);
      setAnalyzingMeeting(true);
      setMeetingStage('loading_transcript');
      setCompletedMeetingStages([]);

      const order: MeetingAnalysisStageId[] = [
        'loading_transcript',
        'analyzing_meeting',
        'verifying_evidence',
        'detecting_gaps',
        'saving_report',
      ];

      try {
        const token = await getIdToken();
        const analyzed = await analyzeMeetingStream(
          token,
          meetingId,
          (stage) => {
            const idx = order.indexOf(stage);
            if (idx > 0) {
              setCompletedMeetingStages(order.slice(0, idx));
            }
            setMeetingStage(stage);
          }
        );
        setCompletedMeetingStages(order);
        setActiveMeeting(analyzed);
        await loadMeetings();
        notify('Meeting analysis and gap report saved.', 'success');
      } catch (err) {
        const msg =
          err instanceof Error
            ? err.message
            : 'Unable to analyze meeting transcript.';
        setMeetingError(msg);
        notify(msg, 'error');
        try {
          const token = await getIdToken();
          const latest = await fetchMeetingById(token, meetingId);
          setActiveMeeting(latest);
        } catch {
          // ignore refresh fallback error
        }
      } finally {
        setAnalyzingMeeting(false);
        setMeetingStage(null);
      }
    },
    [getIdToken, loadMeetings, notify]
  );

  const uploadAndAnalyzeMeeting = useCallback(
    async (input: {
      file: File;
      projectName: string;
      meetingTitle: string;
      meetingDate: string;
      projectId: number | null;
      consentConfirmed: boolean;
      sourceType?: MeetingSourceType;
    }): Promise<number | null> => {
      setMeetingError(null);
      setMeetingNotFound(false);
      setUploadingMeeting(true);
      let createdMeetingId: number | null = null;
      try {
        const token = await getIdToken();
        const { meeting, truncated } = await uploadMeetingTranscript(
          token,
          input
        );
        createdMeetingId = meeting.id;
        setActiveMeeting(meeting);
        await loadMeetings();
        if (truncated) {
          notify(
            'Transcript uploaded (truncated to 80,000 characters for safe analysis).',
            'info'
          );
        }
      } catch (err) {
        const msg =
          err instanceof Error
            ? err.message
            : 'Failed to upload meeting transcript.';
        setMeetingError(msg);
        notify(msg, 'error');
        setUploadingMeeting(false);
        return null;
      } finally {
        setUploadingMeeting(false);
      }

      if (createdMeetingId) {
        await runMeetingAnalysis(createdMeetingId);
      }
      return createdMeetingId;
    },
    [getIdToken, loadMeetings, notify, runMeetingAnalysis]
  );

  const updateQuestion = useCallback(
    async (
      meetingId: number,
      questionId: number,
      updates: {
        question?: string;
        status?: 'pending' | 'resolved';
        clientAnswer?: string | null;
        priority?: ClarificationPriority;
      }
    ) => {
      try {
        const token = await getIdToken();
        const updated = await updateMeetingQuestionApi(
          token,
          meetingId,
          questionId,
          updates
        );
        setActiveMeeting(updated);
        await loadMeetings();
        notify('Clarification question updated.', 'success');
      } catch (err) {
        notify(
          err instanceof Error ? err.message : 'Unable to update question.',
          'error'
        );
      }
    },
    [getIdToken, loadMeetings, notify]
  );

  const deleteQuestion = useCallback(
    async (meetingId: number, questionId: number) => {
      try {
        const token = await getIdToken();
        const updated = await deleteMeetingQuestionApi(
          token,
          meetingId,
          questionId
        );
        setActiveMeeting(updated);
        await loadMeetings();
        notify('Question removed.', 'info');
      } catch (err) {
        notify(
          err instanceof Error ? err.message : 'Unable to delete question.',
          'error'
        );
      }
    },
    [getIdToken, loadMeetings, notify]
  );

  const updateGapStatus = useCallback(
    async (meetingId: number, gapId: number, status: GapStatus) => {
      try {
        const token = await getIdToken();
        const updated = await updateMeetingGapApi(
          token,
          meetingId,
          gapId,
          status
        );
        setActiveMeeting(updated);
        await loadMeetings();
        notify(
          status === 'dismissed'
            ? 'Requirement gap dismissed.'
            : status === 'open'
              ? 'Requirement gap reopened.'
              : 'Requirement gap updated.',
          'success'
        );
      } catch (err) {
        notify(
          err instanceof Error ? err.message : 'Unable to update gap status.',
          'error'
        );
      }
    },
    [getIdToken, loadMeetings, notify]
  );

  const applyUpdatesToBrief = useCallback(
    async (
      meetingId: number,
      payload: {
        projectId: number;
        selectedRequirementIds: number[];
        selectedGapIds: number[];
        selectedQuestionIds: number[];
      }
    ) => {
      try {
        const token = await getIdToken();
        const result = await applyMeetingUpdatesApi(token, meetingId, payload);
        setActiveMeeting(result.meeting);
        await loadMeetings();
        if (onBriefUpdated) {
          await onBriefUpdated(payload.projectId);
        }
        notify(result.historyEntry.summary, 'success');
      } catch (err) {
        notify(
          err instanceof Error
            ? err.message
            : 'Unable to apply updates to project brief.',
          'error'
        );
      }
    },
    [getIdToken, loadMeetings, notify, onBriefUpdated]
  );

  const deleteMeeting = useCallback(
    async (meetingId: number) => {
      const token = await getIdToken();
      await deleteMeetingApi(token, meetingId);
      if (activeMeeting?.id === meetingId) {
        setActiveMeeting(null);
      }
      await loadMeetings();
      notify('Meeting transcript and analysis permanently deleted.', 'info');
    },
    [activeMeeting?.id, getIdToken, loadMeetings, notify]
  );

  return {
    meetings,
    loadingMeetings,
    activeMeeting,
    setActiveMeeting,
    loadingMeetingDetail,
    uploadingMeeting,
    analyzingMeeting,
    meetingStage,
    completedMeetingStages,
    meetingError,
    meetingNotFound,
    setMeetingNotFound,
    resetMeetingsState,
    loadMeetings,
    selectMeeting,
    refreshMeetingSilently,
    runMeetingAnalysis,
    uploadAndAnalyzeMeeting,
    updateQuestion,
    deleteQuestion,
    updateGapStatus,
    applyUpdatesToBrief,
    deleteMeeting,
  };
}
