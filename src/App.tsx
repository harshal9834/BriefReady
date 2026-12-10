import { useCallback, useEffect, useState } from 'react';
import { MotionConfig, AnimatePresence, motion } from 'motion/react';
import { LogIn, ArrowLeft, ShieldCheck } from 'lucide-react';
import { AuthProvider, useAuth } from './context/AuthContext.tsx';
import { LandingPage } from './components/LandingPage.tsx';
import {
  WorkspaceShell,
  type WorkspaceView,
} from './components/WorkspaceShell.tsx';
import { AnalysisPage } from './components/AnalysisPage.tsx';
import { BriefPage } from './components/BriefPage.tsx';
import { ClarificationsPage } from './components/ClarificationsPage.tsx';
import { MeetingIntelligencePage } from './components/MeetingIntelligencePage.tsx';
import { ToastContainer, type ToastItem } from './components/Toast.tsx';
import { ConfirmDialog } from './components/ConfirmDialog.tsx';
import {
  analyzeRequestStream,
  deleteProjectById,
  fetchHealth,
  fetchProjectById,
  fetchProjects,
  updateClarification,
  updateProjectBrief,
} from './lib/apiClient.ts';
import {
  analyzeMeetingStream,
  applyMeetingUpdatesApi,
  deleteMeetingApi,
  deleteMeetingQuestionApi,
  fetchMeetingById,
  fetchMeetings,
  ingestMeetingTranscript,
  updateMeetingQuestionApi,
  uploadMeetingTranscript,
} from './lib/meetingsApi.ts';
import type {
  AnalysisStageId,
  ClarificationPriority,
  ProjectBriefRecord,
  ProjectDetailRecord,
  ProjectSummaryRecord,
  RequirementStatus,
} from './types/briefready.ts';
import type {
  IngestMeetingPayload,
  MeetingAnalysisStageId,
  MeetingDetailRecord,
  MeetingSourceType,
  MeetingSummaryRecord,
} from './types/meetings.ts';

function BriefReadyApp() {
  const {
    user,
    loading: authLoading,
    signingIn,
    authError,
    signInWithCredentials,
    registerWithCredentials,
    clearAuthError,
    getIdToken,
  } = useAuth();

  const [authTab, setAuthTab] = useState<'signin' | 'register'>('signin');
  const [authEmail, setAuthEmail] = useState('');
  const [authPassword, setAuthPassword] = useState('');
  const [authDisplayName, setAuthDisplayName] = useState('');

  const [mode, setMode] = useState<'landing' | 'workspace'>('landing');
  const [activeView, setActiveView] = useState<WorkspaceView>('analysis');

  // Existing BriefReady project states
  const [projects, setProjects] = useState<ProjectSummaryRecord[]>([]);
  const [loadingProjects, setLoadingProjects] = useState(false);
  const [activeProject, setActiveProject] = useState<ProjectDetailRecord | null>(
    null
  );
  const [loadingProjectDetail, setLoadingProjectDetail] = useState(false);

  const [analyzing, setAnalyzing] = useState(false);
  const [activeStage, setActiveStage] = useState<AnalysisStageId | null>(null);
  const [completedStages, setCompletedStages] = useState<AnalysisStageId[]>([]);
  const [analysisError, setAnalysisError] = useState<string | null>(null);

  const [savingBrief, setSavingBrief] = useState(false);
  const [groqConfigured, setGroqConfigured] = useState<boolean | null>(null);
  const [pendingDelete, setPendingDelete] =
    useState<ProjectSummaryRecord | null>(null);
  const [deleting, setDeleting] = useState(false);

  // Meeting Intelligence states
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
  const [pendingDeleteMeeting, setPendingDeleteMeeting] =
    useState<MeetingSummaryRecord | null>(null);
  const [deletingMeeting, setDeletingMeeting] = useState(false);

  const [toasts, setToasts] = useState<ToastItem[]>([]);

  const notify = useCallback(
    (message: string, tone: 'success' | 'error' | 'info' = 'info') => {
      const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      setToasts((prev) => [...prev, { id, message, tone }]);
      window.setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== id));
      }, 4200);
    },
    []
  );

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  useEffect(() => {
    fetchHealth()
      .then((h) => setGroqConfigured(h.groqConfigured))
      .catch(() => setGroqConfigured(null));
  }, []);

  const loadProjects = useCallback(async () => {
    if (!user) return;
    setLoadingProjects(true);
    try {
      const token = await getIdToken();
      const list = await fetchProjects(token);
      setProjects(list);
    } catch (err) {
      notify(
        err instanceof Error ? err.message : 'Unable to load saved projects.',
        'error'
      );
    } finally {
      setLoadingProjects(false);
    }
  }, [user, getIdToken, notify]);

  const loadMeetings = useCallback(async () => {
    if (!user) return;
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
  }, [user, getIdToken, notify]);

  useEffect(() => {
    if (user && mode === 'workspace') {
      loadProjects();
      loadMeetings();
    } else if (!user) {
      setProjects([]);
      setActiveProject(null);
      setMeetings([]);
      setActiveMeeting(null);
    }
  }, [user, mode, loadProjects, loadMeetings]);

  const handleSelectProject = useCallback(
    async (projectId: number) => {
      setLoadingProjectDetail(true);
      setAnalysisError(null);
      try {
        const token = await getIdToken();
        const detail = await fetchProjectById(token, projectId);
        setActiveProject(detail);
        if (activeView === 'meetings') {
          setActiveView('analysis');
        }
      } catch (err) {
        notify(
          err instanceof Error ? err.message : 'Failed to open project.',
          'error'
        );
      } finally {
        setLoadingProjectDetail(false);
      }
    },
    [getIdToken, notify, activeView]
  );

  const handleSelectMeeting = useCallback(
    async (meetingId: number) => {
      setLoadingMeetingDetail(true);
      setMeetingError(null);
      try {
        const token = await getIdToken();
        const detail = await fetchMeetingById(token, meetingId);
        setActiveMeeting(detail);
      } catch (err) {
        notify(
          err instanceof Error ? err.message : 'Unable to load meeting report.',
          'error'
        );
      } finally {
        setLoadingMeetingDetail(false);
      }
    },
    [getIdToken, notify]
  );

  const handleEnterWorkspace = (startFresh = false) => {
    setMode('workspace');
    setActiveView('analysis');
    if (startFresh) {
      setActiveProject(null);
      setAnalysisError(null);
    }
  };

  const handleRunAnalysis = async (
    originalRequest: string,
    projectTitle?: string
  ) => {
    setAnalysisError(null);
    setAnalyzing(true);
    setActiveStage('reading');
    setCompletedStages([]);

    try {
      const token = await getIdToken();
      const stageOrder: AnalysisStageId[] = [
        'reading',
        'extracting',
        'ambiguity',
        'missing',
        'preparing',
      ];

      const created = await analyzeRequestStream(
        token,
        { originalRequest, projectTitle },
        (stage) => {
          const idx = stageOrder.indexOf(stage);
          if (idx > 0) {
            setCompletedStages(stageOrder.slice(0, idx));
          }
          setActiveStage(stage);
        }
      );

      setCompletedStages(stageOrder);
      setActiveProject(created);
      setActiveView('analysis');
      await loadProjects();
      notify('Requirement analysis completed and saved.', 'success');
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : 'Unable to complete requirement analysis.';
      setAnalysisError(msg);
      notify(msg, 'error');
    } finally {
      setAnalyzing(false);
      setActiveStage(null);
    }
  };

  const handleSaveBrief = async (
    briefPayload: Omit<ProjectBriefRecord, 'id' | 'projectId' | 'updatedAt'>
  ) => {
    if (!activeProject) return;
    setSavingBrief(true);
    try {
      const token = await getIdToken();
      const savedBrief = await updateProjectBrief(
        token,
        activeProject.id,
        briefPayload
      );
      setActiveProject((prev) =>
        prev
          ? {
              ...prev,
              title: savedBrief.projectTitle,
              brief: savedBrief,
              updatedAt: savedBrief.updatedAt,
            }
          : prev
      );
      await loadProjects();
      notify('Project brief saved to PostgreSQL.', 'success');
    } catch (err) {
      notify(
        err instanceof Error ? err.message : 'Unable to save brief changes.',
        'error'
      );
    } finally {
      setSavingBrief(false);
    }
  };

  const handleUpdateClarification = async (payload: {
    clarificationId: number;
    question?: string;
    isResolved?: boolean;
    clientAnswer?: string | null;
    priority?: ClarificationPriority;
    relatedRequirementUpdate?: {
      requirementId: number;
      title?: string;
      description?: string;
      status?: RequirementStatus;
    };
  }) => {
    if (!activeProject) return;
    try {
      const token = await getIdToken();
      const updated = await updateClarification(token, activeProject.id, payload);
      setActiveProject(updated);
      await loadProjects();
    } catch (err) {
      notify(
        err instanceof Error ? err.message : 'Unable to update clarification.',
        'error'
      );
    }
  };

  const handleConfirmDelete = async () => {
    if (!pendingDelete) return;
    setDeleting(true);
    try {
      const token = await getIdToken();
      await deleteProjectById(token, pendingDelete.id);
      if (activeProject?.id === pendingDelete.id) {
        setActiveProject(null);
      }
      setPendingDelete(null);
      await loadProjects();
      notify('Project deleted.', 'info');
    } catch (err) {
      notify(
        err instanceof Error ? err.message : 'Unable to delete project.',
        'error'
      );
    } finally {
      setDeleting(false);
    }
  };

  // Meeting Intelligence Handlers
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
        const analyzed = await analyzeMeetingStream(token, meetingId, (stage) => {
          const idx = order.indexOf(stage);
          if (idx > 0) {
            setCompletedMeetingStages(order.slice(0, idx));
          }
          setMeetingStage(stage);
        });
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
        // Still load the uploaded meeting record so user can retry without re-uploading
        try {
          const token = await getIdToken();
          const latest = await fetchMeetingById(token, meetingId);
          setActiveMeeting(latest);
        } catch {
          // ignore
        }
      } finally {
        setAnalyzingMeeting(false);
        setMeetingStage(null);
      }
    },
    [getIdToken, loadMeetings, notify]
  );

  const handleUploadAndAnalyzeMeeting = async (input: {
    file: File;
    projectName: string;
    meetingTitle: string;
    meetingDate: string;
    projectId: number | null;
    consentConfirmed: boolean;
    sourceType?: MeetingSourceType;
  }) => {
    setMeetingError(null);
    setUploadingMeeting(true);
    let createdMeetingId: number | null = null;
    try {
      const token = await getIdToken();
      const { meeting, truncated } = await uploadMeetingTranscript(token, input);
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
      return;
    } finally {
      setUploadingMeeting(false);
    }

    if (createdMeetingId) {
      await runMeetingAnalysis(createdMeetingId);
    }
  };

  const handleIngestAndAnalyzeMeeting = async (
    payload: IngestMeetingPayload
  ) => {
    setMeetingError(null);
    setUploadingMeeting(true);
    let createdMeetingId: number | null = null;
    try {
      const token = await getIdToken();
      const { meeting, truncated } = await ingestMeetingTranscript(token, {
        ...payload,
        autoAnalyze: false,
      });
      createdMeetingId = meeting.id;
      setActiveMeeting(meeting);
      await loadMeetings();
      if (truncated) {
        notify(
          'Transcript imported (truncated to 80,000 characters for safe analysis).',
          'info'
        );
      }
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : 'Failed to import meeting transcript.';
      setMeetingError(msg);
      notify(msg, 'error');
      setUploadingMeeting(false);
      return;
    } finally {
      setUploadingMeeting(false);
    }

    if (createdMeetingId) {
      await runMeetingAnalysis(createdMeetingId);
    }
  };

  const handleUpdateMeetingQuestion = async (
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
  };

  const handleDeleteMeetingQuestion = async (
    meetingId: number,
    questionId: number
  ) => {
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
  };

  const handleApplyMeetingUpdates = async (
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
      await Promise.all([loadMeetings(), loadProjects()]);
      if (activeProject?.id === payload.projectId) {
        const refreshedProject = await fetchProjectById(token, payload.projectId);
        setActiveProject(refreshedProject);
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
  };

  const handleConfirmDeleteMeeting = async () => {
    if (!pendingDeleteMeeting) return;
    setDeletingMeeting(true);
    try {
      const token = await getIdToken();
      await deleteMeetingApi(token, pendingDeleteMeeting.id);
      if (activeMeeting?.id === pendingDeleteMeeting.id) {
        setActiveMeeting(null);
      }
      setPendingDeleteMeeting(null);
      await loadMeetings();
      notify('Meeting transcript and analysis permanently deleted.', 'info');
    } catch (err) {
      notify(
        err instanceof Error ? err.message : 'Unable to delete meeting.',
        'error'
      );
    } finally {
      setDeletingMeeting(false);
    }
  };

  const handleOpenProjectBriefFromMeeting = async (projectId: number) => {
    setLoadingProjectDetail(true);
    try {
      const token = await getIdToken();
      const detail = await fetchProjectById(token, projectId);
      setActiveProject(detail);
      setActiveView('brief');
    } catch (err) {
      notify(
        err instanceof Error ? err.message : 'Unable to open project brief.',
        'error'
      );
    } finally {
      setLoadingProjectDetail(false);
    }
  };

  // Landing Page View
  if (mode === 'landing') {
    return (
      <>
        <LandingPage onEnterWorkspace={handleEnterWorkspace} />
        <ToastContainer toasts={toasts} onDismiss={dismissToast} />
      </>
    );
  }

  // Workspace Auth Gate when unauthenticated
  if (!authLoading && !user) {
    const handleAuthSubmit = async (e: React.FormEvent) => {
      e.preventDefault();
      if (authTab === 'signin') {
        await signInWithCredentials(authEmail, authPassword);
      } else {
        await registerWithCredentials(
          authEmail,
          authPassword,
          authDisplayName || undefined
        );
      }
    };

    return (
      <div className="min-h-screen bg-[#FAF9FC] flex flex-col items-center justify-center px-6 py-12">
        <div className="w-full max-w-md rounded-2xl bg-white border border-[#E6E2EE] p-8 space-y-6 shadow-sm">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2.5 text-base font-bold tracking-tight text-[#0F172A]">
              <span className="w-7 h-7 rounded-lg bg-[#4C1D95] text-white flex items-center justify-center text-xs font-bold">
                B
              </span>
              BriefReady
            </div>
            <button
              type="button"
              onClick={() => setMode('landing')}
              className="inline-flex items-center gap-1 text-xs font-medium text-[#475569] hover:text-[#0F172A] cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              Back
            </button>
          </div>

          <div className="space-y-2">
            <h1 className="text-2xl font-bold tracking-tight text-[#0F172A]">
              {authTab === 'signin'
                ? 'Sign in to your workspace'
                : 'Create your workspace account'}
            </h1>
            <p className="text-sm text-[#475569] leading-relaxed">
              Analyze client requests and meeting transcripts with Groq AI,
              detect requirement gaps, and persist structured project briefs
              securely.
            </p>
          </div>

          <div className="grid grid-cols-2 gap-1 p-1 bg-[#F3F1F7] rounded-xl">
            <button
              type="button"
              onClick={() => {
                setAuthTab('signin');
                clearAuthError();
              }}
              className={`py-2 text-xs font-semibold rounded-lg transition-colors cursor-pointer ${
                authTab === 'signin'
                  ? 'bg-white text-[#4C1D95] shadow-xs'
                  : 'text-[#475569] hover:text-[#0F172A]'
              }`}
            >
              Sign In
            </button>
            <button
              type="button"
              onClick={() => {
                setAuthTab('register');
                clearAuthError();
              }}
              className={`py-2 text-xs font-semibold rounded-lg transition-colors cursor-pointer ${
                authTab === 'register'
                  ? 'bg-white text-[#4C1D95] shadow-xs'
                  : 'text-[#475569] hover:text-[#0F172A]'
              }`}
            >
              Create Account
            </button>
          </div>

          {authError && (
            <div className="rounded-lg bg-[#FEF2F2] border border-[#FECACA] p-3 text-xs text-[#991B1B]">
              {authError}
            </div>
          )}

          <form onSubmit={handleAuthSubmit} className="space-y-4">
            {authTab === 'register' && (
              <div className="space-y-1.5">
                <label
                  htmlFor="auth-display-name"
                  className="block text-xs font-medium text-[#475569]"
                >
                  Full Name (optional)
                </label>
                <input
                  id="auth-display-name"
                  type="text"
                  maxLength={100}
                  value={authDisplayName}
                  onChange={(e) => setAuthDisplayName(e.target.value)}
                  placeholder="Alex Rivera"
                  className="w-full rounded-xl border border-[#E6E2EE] bg-[#FAF9FC] px-3.5 py-2.5 text-sm text-[#0F172A] placeholder:text-[#94A3B8] focus:bg-white focus:border-[#4C1D95] focus:outline-none"
                />
              </div>
            )}

            <div className="space-y-1.5">
              <label
                htmlFor="auth-email"
                className="block text-xs font-medium text-[#475569]"
              >
                Email Address
              </label>
              <input
                id="auth-email"
                type="email"
                required
                autoComplete="email"
                value={authEmail}
                onChange={(e) => setAuthEmail(e.target.value)}
                placeholder="you@company.com"
                className="w-full rounded-xl border border-[#E6E2EE] bg-[#FAF9FC] px-3.5 py-2.5 text-sm text-[#0F172A] placeholder:text-[#94A3B8] focus:bg-white focus:border-[#4C1D95] focus:outline-none"
              />
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="auth-password"
                className="block text-xs font-medium text-[#475569]"
              >
                Password
              </label>
              <input
                id="auth-password"
                type="password"
                required
                minLength={authTab === 'register' ? 8 : 1}
                autoComplete={
                  authTab === 'signin' ? 'current-password' : 'new-password'
                }
                value={authPassword}
                onChange={(e) => setAuthPassword(e.target.value)}
                placeholder={
                  authTab === 'register'
                    ? 'Minimum 8 characters'
                    : 'Enter your password'
                }
                className="w-full rounded-xl border border-[#E6E2EE] bg-[#FAF9FC] px-3.5 py-2.5 text-sm text-[#0F172A] placeholder:text-[#94A3B8] focus:bg-white focus:border-[#4C1D95] focus:outline-none"
              />
            </div>

            <button
              type="submit"
              disabled={signingIn}
              className="w-full inline-flex items-center justify-center gap-2.5 px-5 py-3 text-sm font-semibold text-white bg-[#4C1D95] hover:bg-[#3B0764] disabled:opacity-60 rounded-xl transition-colors cursor-pointer"
            >
              <LogIn className="w-4 h-4" />
              {signingIn
                ? authTab === 'signin'
                  ? 'Signing in...'
                  : 'Creating account...'
                : authTab === 'signin'
                  ? 'Sign In'
                  : 'Create Account'}
            </button>
          </form>

          <div className="flex items-start gap-2.5 pt-2 border-t border-[#E6E2EE] text-xs text-[#64748B]">
            <ShieldCheck className="w-4 h-4 text-[#4C1D95] shrink-0 mt-0.5" />
            <span>
              Authenticated with signed JWT sessions. Your client requests,
              meeting transcripts, and project briefs remain private to your
              account in PostgreSQL.
            </span>
          </div>
        </div>
        <ToastContainer toasts={toasts} onDismiss={dismissToast} />
      </div>
    );
  }

  return (
    <>
      <WorkspaceShell
        activeView={activeView}
        projects={projects}
        activeProject={activeProject}
        loadingProjects={loadingProjects || authLoading}
        onSelectView={setActiveView}
        onSelectProject={handleSelectProject}
        onNewAnalysis={() => {
          setActiveProject(null);
          setActiveView('analysis');
          setAnalysisError(null);
        }}
        onRequestDeleteProject={setPendingDelete}
        onGoHome={() => setMode('landing')}
      >
        {loadingProjectDetail ? (
          <div className="max-w-4xl mx-auto py-12 px-6 space-y-4">
            <div className="h-8 w-64 rounded-lg bg-[#EDE9FE]/60 animate-pulse" />
            <div className="h-24 rounded-xl bg-white border border-[#E6E2EE] animate-pulse" />
            <div className="h-64 rounded-2xl bg-white border border-[#E6E2EE] animate-pulse" />
          </div>
        ) : (
          <AnimatePresence mode="wait">
            <motion.div
              key={`${activeView}-${activeProject?.id ?? 'new'}-${activeMeeting?.id ?? 'none'}`}
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -4 }}
              transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
            >
              {activeView === 'analysis' && (
                <AnalysisPage
                  project={activeProject}
                  analyzing={analyzing}
                  activeStage={activeStage}
                  completedStages={completedStages}
                  errorMessage={analysisError}
                  groqConfigured={groqConfigured}
                  onRunAnalysis={handleRunAnalysis}
                  onStartNewInput={() => {
                    setActiveProject(null);
                    setAnalysisError(null);
                  }}
                  onNavigateView={setActiveView}
                />
              )}

              {activeView === 'brief' && (
                <BriefPage
                  project={activeProject}
                  saving={savingBrief}
                  onSaveBrief={handleSaveBrief}
                  onNotify={notify}
                  onNavigateView={setActiveView}
                />
              )}

              {activeView === 'clarifications' && (
                <ClarificationsPage
                  project={activeProject}
                  onUpdateClarification={handleUpdateClarification}
                  onNotify={notify}
                  onNavigateView={setActiveView}
                />
              )}

              {activeView === 'meetings' && (
                <MeetingIntelligencePage
                  projects={projects}
                  activeProjectId={activeProject?.id ?? null}
                  meetings={meetings}
                  activeMeeting={activeMeeting}
                  loadingMeetings={loadingMeetings}
                  loadingMeetingDetail={loadingMeetingDetail}
                  uploading={uploadingMeeting}
                  analyzing={analyzingMeeting}
                  activeStage={meetingStage}
                  completedStages={completedMeetingStages}
                  errorMessage={meetingError}
                  groqConfigured={groqConfigured}
                  onUploadAndAnalyze={handleUploadAndAnalyzeMeeting}
                  onIngestAndAnalyze={handleIngestAndAnalyzeMeeting}
                  onReanalyzeMeeting={runMeetingAnalysis}
                  onSelectMeeting={handleSelectMeeting}
                  onRequestDeleteMeeting={setPendingDeleteMeeting}
                  onUpdateQuestion={handleUpdateMeetingQuestion}
                  onDeleteQuestion={handleDeleteMeetingQuestion}
                  onApplyUpdatesToBrief={handleApplyMeetingUpdates}
                  onNotify={notify}
                  onOpenProjectBrief={handleOpenProjectBriefFromMeeting}
                />
              )}
            </motion.div>
          </AnimatePresence>
        )}
      </WorkspaceShell>

      <ConfirmDialog
        open={Boolean(pendingDelete)}
        title="Delete saved project?"
        description={
          pendingDelete
            ? `This permanently deletes "${pendingDelete.title}", its original client request, extracted requirements, clarification list, and edited brief.`
            : ''
        }
        confirmLabel="Delete Project"
        destructive
        busy={deleting}
        onConfirm={handleConfirmDelete}
        onCancel={() => setPendingDelete(null)}
      />

      <ConfirmDialog
        open={Boolean(pendingDeleteMeeting)}
        title="Delete meeting transcript and analysis?"
        description={
          pendingDeleteMeeting
            ? `This permanently erases "${pendingDeleteMeeting.title}", its uploaded transcript, extracted requirements, gap report, and meeting clarification questions.`
            : ''
        }
        confirmLabel="Delete Meeting"
        destructive
        busy={deletingMeeting}
        onConfirm={handleConfirmDeleteMeeting}
        onCancel={() => setPendingDeleteMeeting(null)}
      />

      <ToastContainer toasts={toasts} onDismiss={dismissToast} />
    </>
  );
}

export default function App() {
  return (
    <MotionConfig reducedMotion="user">
      <AuthProvider>
        <BriefReadyApp />
      </AuthProvider>
    </MotionConfig>
  );
}
