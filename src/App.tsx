import { useCallback, useEffect, useRef, useState } from 'react';
import { MotionConfig, AnimatePresence, motion } from 'motion/react';
import { LogIn, ArrowLeft, ShieldCheck, AlertTriangle } from 'lucide-react';
import { AuthProvider, useAuth } from './context/AuthContext.tsx';
import { LandingPage } from './components/LandingPage.tsx';
import {
  WorkspaceShell,
  type WorkspaceView,
} from './components/WorkspaceShell.tsx';
import { AnalysisPage } from './components/AnalysisPage.tsx';
import { BriefPage } from './components/BriefPage.tsx';
import { ClarificationsPage } from './components/ClarificationsPage.tsx';
import { MeetingIntelligencePage } from './features/meeting-intelligence/pages/MeetingIntelligencePage.tsx';
import { ProjectKnowledgePage } from './features/project-knowledge/ProjectKnowledgePage.tsx';
import { useMeetings } from './features/meeting-intelligence/hooks/useMeetings.ts';
import { useUrlState } from './hooks/useUrlState.ts';
import { ToastContainer, type ToastItem } from './components/Toast.tsx';
import { ConfirmDialog } from './components/ConfirmDialog.tsx';
import { BriefReadyLogo } from './components/BriefReadyLogo.tsx';
import {
  addKnowledgeDocumentApi,
  analyzeRequestStream,
  analyzeScopeChangeApi,
  applyRequirementDecisionApi,
  createActionItemApi,
  createDecisionApi,
  createKnowledgeLinkApi,
  createManualProjectApi,
  createRequirementApi,
  decideScopeChangeApi,
  deleteProjectById,
  deleteRequirementApi,
  fetchDecisionHistoryApi,
  fetchHealth,
  fetchProjectById,
  fetchProjectGaps,
  fetchProjectIntelligenceApi,
  fetchProjectKnowledgeApi,
  fetchProjects,
  fetchRequirementHistoryApi,
  generateAcceptanceCriteriaApi,
  resolveConflictApi,
  resolveDuplicateApi,
  runDeepIntelligenceApi,
  searchProjectKnowledgeApi,
  syncProjectKnowledgeApi,
  updateAcceptanceCriterionApi,
  updateActionItemApi,
  updateClarification,
  updateDecisionApi,
  updateDependencyApprovalApi,
  updateProjectBrief,
  updateProjectKnowledgeMetaApi,
  updateProjectMetaApi,
  updateRequirement,
  type ProjectMeetingGapItem,
} from './lib/apiClient.ts';
import type {
  AnalysisStageId,
  ClarificationPriority,
  ConflictResolutionStatus,
  ProjectBriefRecord,
  ProjectDetailRecord,
  ProjectIntelligenceSnapshot,
  ProjectSummaryRecord,
  RequirementStatus,
} from './types/briefready.ts';
import type { MeetingSummaryRecord } from './types/meetings.ts';
import type { ProjectKnowledgeBundle } from './types/knowledge.ts';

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

  const { urlState, updateUrlState } = useUrlState();
  const mode = urlState.mode;
  const activeView = urlState.view;

  const [authTab, setAuthTab] = useState<'signin' | 'register'>('signin');
  const [authEmail, setAuthEmail] = useState('');
  const [authPassword, setAuthPassword] = useState('');
  const [authDisplayName, setAuthDisplayName] = useState('');

  // Existing BriefReady project states
  const [projects, setProjects] = useState<ProjectSummaryRecord[]>([]);
  const [loadingProjects, setLoadingProjects] = useState(false);
  const [activeProject, setActiveProject] = useState<ProjectDetailRecord | null>(
    null
  );
  const [projectGaps, setProjectGaps] = useState<ProjectMeetingGapItem[]>([]);
  const [intelligenceSnapshot, setIntelligenceSnapshot] =
    useState<ProjectIntelligenceSnapshot | null>(null);
  const [loadingIntelligence, setLoadingIntelligence] = useState(false);
  const [analyzingIntelligence, setAnalyzingIntelligence] = useState(false);
  const [intelligenceError, setIntelligenceError] = useState<string | null>(null);
  const [intelligenceLastCached, setIntelligenceLastCached] = useState(false);
  const [knowledgeBundle, setKnowledgeBundle] =
    useState<ProjectKnowledgeBundle | null>(null);
  const [loadingKnowledge, setLoadingKnowledge] = useState(false);
  const [syncingKnowledge, setSyncingKnowledge] = useState(false);
  const [knowledgeError, setKnowledgeError] = useState<string | null>(null);
  const [loadingProjectDetail, setLoadingProjectDetail] = useState(false);
  const [projectNotFound, setProjectNotFound] = useState(false);

  const [analyzing, setAnalyzing] = useState(false);
  const [activeStage, setActiveStage] = useState<AnalysisStageId | null>(null);
  const [completedStages, setCompletedStages] = useState<AnalysisStageId[]>([]);
  const [analysisError, setAnalysisError] = useState<string | null>(null);

  const [savingBrief, setSavingBrief] = useState(false);
  const [groqConfigured, setGroqConfigured] = useState<boolean | null>(null);
  const [pendingDelete, setPendingDelete] =
    useState<ProjectSummaryRecord | null>(null);
  const [deleting, setDeleting] = useState(false);

  const [pendingDeleteMeeting, setPendingDeleteMeeting] =
    useState<MeetingSummaryRecord | null>(null);
  const [deletingMeeting, setDeletingMeeting] = useState(false);

  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const activeProjectRef = useRef<ProjectDetailRecord | null>(null);
  activeProjectRef.current = activeProject;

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

  const loadProjectDetailById = useCallback(
    async (projectId: number) => {
      setLoadingProjectDetail(true);
      setLoadingIntelligence(true);
      setAnalysisError(null);
      setIntelligenceError(null);
      setProjectNotFound(false);
      try {
        const token = await getIdToken();
        const [detail, gaps, intel] = await Promise.all([
          fetchProjectById(token, projectId),
          fetchProjectGaps(token, projectId).catch(() => []),
          fetchProjectIntelligenceApi(token, projectId).catch(() => null),
        ]);
        setActiveProject(detail);
        setProjectGaps(gaps);
        setIntelligenceSnapshot(intel);
        fetchProjectKnowledgeApi(token, projectId)
          .then((kb) => setKnowledgeBundle(kb))
          .catch(() => setKnowledgeBundle(null));
      } catch (err) {
        const status =
          typeof err === 'object' && err !== null && 'status' in err
            ? Number((err as { status?: number }).status)
            : 500;
        if (status === 404 || status === 400) {
          setActiveProject(null);
          setProjectGaps([]);
          setIntelligenceSnapshot(null);
          setProjectNotFound(true);
        } else {
          notify(
            err instanceof Error ? err.message : 'Failed to open project.',
            'error'
          );
        }
      } finally {
        setLoadingProjectDetail(false);
        setLoadingIntelligence(false);
      }
    },
    [getIdToken, notify]
  );

  const refreshIntelligenceSilently = useCallback(
    async (projectId: number) => {
      try {
        const token = await getIdToken();
        const [detail, intel] = await Promise.all([
          fetchProjectById(token, projectId),
          fetchProjectIntelligenceApi(token, projectId),
        ]);
        setActiveProject(detail);
        setIntelligenceSnapshot(intel);
      } catch {
        // non-blocking refresh
      }
    },
    [getIdToken]
  );

  const {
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
  } = useMeetings({
    getIdToken,
    notify,
    onBriefUpdated: async (projectId) => {
      await loadProjects();
      if (activeProjectRef.current?.id === projectId) {
        await loadProjectDetailById(projectId);
      }
    },
  });

  useEffect(() => {
    if (user && mode === 'workspace') {
      loadProjects();
      loadMeetings();
    } else if (!user) {
      setProjects([]);
      setActiveProject(null);
      setProjectGaps([]);
      setIntelligenceSnapshot(null);
      setProjectNotFound(false);
      resetMeetingsState();
    }
  }, [user, mode, loadProjects, loadMeetings, resetMeetingsState]);

  // Synchronize URL projectId & meetingId with loaded state (handles refresh, direct URLs, Back/Forward)
  useEffect(() => {
    if (!user || mode !== 'workspace') return;

    if (urlState.invalidProjectId) {
      setActiveProject(null);
      setProjectGaps([]);
      setIntelligenceSnapshot(null);
      setKnowledgeBundle(null);
      setProjectNotFound(true);
    } else if (urlState.projectId === null) {
      setProjectNotFound(false);
      if (activeProject) {
        setActiveProject(null);
        setProjectGaps([]);
        setIntelligenceSnapshot(null);
        setKnowledgeBundle(null);
      }
    } else if (
      !loadingProjectDetail &&
      activeProject?.id !== urlState.projectId
    ) {
      loadProjectDetailById(urlState.projectId);
    }
  }, [
    user,
    mode,
    urlState.projectId,
    urlState.invalidProjectId,
    loadProjectDetailById,
  ]);

  useEffect(() => {
    if (!user || mode !== 'workspace') return;

    if (urlState.invalidMeetingId) {
      setActiveMeeting(null);
      setMeetingNotFound(true);
    } else if (urlState.meetingId === null) {
      setMeetingNotFound(false);
      if (activeMeeting) {
        setActiveMeeting(null);
      }
    } else if (
      !loadingMeetingDetail &&
      activeMeeting?.id !== urlState.meetingId
    ) {
      selectMeeting(urlState.meetingId);
    }
  }, [
    user,
    mode,
    urlState.meetingId,
    urlState.invalidMeetingId,
    selectMeeting,
    setActiveMeeting,
    setMeetingNotFound,
  ]);

  const handleSelectProject = useCallback(
    async (projectId: number) => {
      setProjectNotFound(false);
      updateUrlState((prev) => ({
        ...prev,
        mode: 'workspace',
        projectId,
        invalidProjectId: null,
        view: prev.view === 'meetings' ? 'analysis' : prev.view,
        reqStatus: 'confirmed',
        reqCategory: 'All',
      }));
    },
    [updateUrlState]
  );

  const handleSelectMeeting = useCallback(
    async (meetingId: number) => {
      setMeetingNotFound(false);
      updateUrlState((prev) => ({
        ...prev,
        mode: 'workspace',
        view: 'meetings',
        meetingId,
        invalidMeetingId: null,
      }));
    },
    [updateUrlState, setMeetingNotFound]
  );

  const handleSelectView = useCallback(
    (view: WorkspaceView) => {
      updateUrlState((prev) => ({
        ...prev,
        mode: 'workspace',
        view,
      }));
    },
    [updateUrlState]
  );

  const handleEnterWorkspace = (startFresh = false) => {
    setProjectNotFound(false);
    setAnalysisError(null);
    updateUrlState((prev) => ({
      ...prev,
      mode: 'workspace',
      view: 'analysis',
      projectId: startFresh ? null : prev.projectId,
      invalidProjectId: null,
      reqStatus: 'confirmed',
      reqCategory: 'All',
    }));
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
      setProjectGaps([]);
      updateUrlState((prev) => ({
        ...prev,
        mode: 'workspace',
        view: 'analysis',
        projectId: created.id,
        invalidProjectId: null,
        reqStatus: 'confirmed',
        reqCategory: 'All',
      }));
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

  const handleCreateManualProject = async (input: {
    title: string;
    originalRequest: string;
  }) => {
    setAnalysisError(null);
    try {
      const token = await getIdToken();
      const created = await createManualProjectApi(token, input);
      setActiveProject(created);
      setProjectGaps([]);
      updateUrlState((prev) => ({
        ...prev,
        mode: 'workspace',
        view: 'analysis',
        projectId: created.id,
        invalidProjectId: null,
      }));
      await loadProjects();
      notify('Project saved without AI analysis.', 'success');
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Unable to save project.';
      setAnalysisError(msg);
      notify(msg, 'error');
    }
  };

  const handleUpdateProjectMeta = async (
    projectId: number,
    updates: { title?: string; summary?: string }
  ) => {
    try {
      const token = await getIdToken();
      const updated = await updateProjectMetaApi(token, projectId, updates);
      setActiveProject(updated);
      await loadProjects();
      notify('Project details updated.', 'success');
    } catch (err) {
      notify(
        err instanceof Error ? err.message : 'Unable to update project.',
        'error'
      );
    }
  };

  const handleCreateRequirement = async (
    projectId: number,
    payload: {
      title: string;
      description: string;
      status: RequirementStatus;
      category: string;
    }
  ) => {
    try {
      const token = await getIdToken();
      const result = await createRequirementApi(token, projectId, payload);
      setActiveProject(result.project);
      await Promise.all([loadProjects(), refreshIntelligenceSilently(projectId)]);
      notify('Requirement added.', 'success');
    } catch (err) {
      notify(
        err instanceof Error ? err.message : 'Unable to add requirement.',
        'error'
      );
    }
  };

  const handleUpdateRequirement = async (
    projectId: number,
    requirementId: number,
    updates: {
      title?: string;
      description?: string;
      status?: RequirementStatus;
      category?: string;
    }
  ) => {
    try {
      const token = await getIdToken();
      const updated = await updateRequirement(
        token,
        projectId,
        requirementId,
        updates
      );
      setActiveProject(updated);
      await Promise.all([loadProjects(), refreshIntelligenceSilently(projectId)]);
      notify('Requirement updated.', 'success');
    } catch (err) {
      notify(
        err instanceof Error ? err.message : 'Unable to update requirement.',
        'error'
      );
    }
  };

  const handleDeleteRequirement = async (
    projectId: number,
    requirementId: number
  ) => {
    try {
      const token = await getIdToken();
      const updated = await deleteRequirementApi(
        token,
        projectId,
        requirementId
      );
      setActiveProject(updated);
      await Promise.all([loadProjects(), refreshIntelligenceSilently(projectId)]);
      notify('Requirement deleted.', 'info');
    } catch (err) {
      notify(
        err instanceof Error ? err.message : 'Unable to delete requirement.',
        'error'
      );
    }
  };

  // --- Phase 3 Requirement Intelligence Handlers ---
  const handleRunDeepIntelligence = async (projectId: number, force = false) => {
    setAnalyzingIntelligence(true);
    setIntelligenceError(null);
    try {
      const token = await getIdToken();
      const res = await runDeepIntelligenceApi(token, projectId, { force });
      setIntelligenceSnapshot(res.intelligence);
      setIntelligenceLastCached(res.cached);
      await loadProjects();
      const detail = await fetchProjectById(token, projectId);
      setActiveProject(detail);
      notify(
        res.cached
          ? 'Intelligence is already up to date.'
          : 'Requirement intelligence scan completed.',
        'success'
      );
    } catch (err) {
      const message =
        err instanceof Error
          ? err.message
          : 'Unable to run deep requirement intelligence.';
      setIntelligenceError(message);
      notify(message, 'error');
    } finally {
      setAnalyzingIntelligence(false);
    }
  };

  const handleRequirementDecision = async (
    projectId: number,
    requirementId: number,
    action: 'approve' | 'reject' | 'propose' | 'reset_review',
    reason?: string
  ) => {
    try {
      const token = await getIdToken();
      const res = await applyRequirementDecisionApi(
        token,
        projectId,
        requirementId,
        action,
        reason
      );
      setActiveProject(res.project);
      await Promise.all([loadProjects(), refreshIntelligenceSilently(projectId)]);
      notify(
        `Requirement ${action === 'approve' ? 'approved' : action === 'reject' ? 'rejected' : 'updated'}.`,
        'success'
      );
    } catch (err) {
      notify(
        err instanceof Error ? err.message : 'Unable to update requirement decision.',
        'error'
      );
    }
  };

  const handleGenerateCriteria = async (
    projectId: number,
    requirementId: number,
    force = false
  ) => {
    try {
      const token = await getIdToken();
      const res = await generateAcceptanceCriteriaApi(
        token,
        projectId,
        requirementId,
        { force }
      );
      await refreshIntelligenceSilently(projectId);
      notify(
        res.cached
          ? 'Loaded saved acceptance criteria.'
          : 'Acceptance criteria generated (tagged as AI Suggestion).',
        'success'
      );
    } catch (err) {
      notify(
        err instanceof Error ? err.message : 'Unable to generate acceptance criteria.',
        'error'
      );
    }
  };

  const handleUpdateCriterion = async (
    projectId: number,
    criterionId: number,
    updates: {
      criterionText?: string;
      approvalStatus?: 'ai_suggested' | 'approved' | 'rejected';
    }
  ) => {
    try {
      const token = await getIdToken();
      await updateAcceptanceCriterionApi(token, projectId, criterionId, updates);
      await refreshIntelligenceSilently(projectId);
      notify('Acceptance criterion updated.', 'success');
    } catch (err) {
      notify(
        err instanceof Error ? err.message : 'Unable to update acceptance criterion.',
        'error'
      );
    }
  };

  const handleLoadRequirementHistory = async (
    projectId: number,
    requirementId: number
  ) => {
    const token = await getIdToken();
    return fetchRequirementHistoryApi(token, projectId, requirementId);
  };

  const handleResolveConflict = async (
    projectId: number,
    conflictId: number,
    payload: {
      resolutionStatus: Exclude<ConflictResolutionStatus, 'open'>;
      resolutionNote?: string;
    }
  ) => {
    try {
      const token = await getIdToken();
      await resolveConflictApi(token, projectId, conflictId, payload);
      await Promise.all([loadProjects(), refreshIntelligenceSilently(projectId)]);
      notify('Conflict resolution saved.', 'success');
    } catch (err) {
      notify(
        err instanceof Error ? err.message : 'Unable to resolve conflict.',
        'error'
      );
    }
  };

  const handleResolveDuplicate = async (
    projectId: number,
    duplicateId: number,
    payload: { action: 'merge' | 'retain_separate' | 'reject' }
  ) => {
    try {
      const token = await getIdToken();
      await resolveDuplicateApi(token, projectId, duplicateId, payload);
      await Promise.all([loadProjects(), refreshIntelligenceSilently(projectId)]);
      notify('Duplicate resolution saved.', 'success');
    } catch (err) {
      notify(
        err instanceof Error ? err.message : 'Unable to resolve duplicate.',
        'error'
      );
    }
  };

  const handleUpdateDependencyApproval = async (
    projectId: number,
    dependencyId: number,
    approvalStatus: 'ai_suggested' | 'approved' | 'rejected'
  ) => {
    try {
      const token = await getIdToken();
      await updateDependencyApprovalApi(token, projectId, dependencyId, approvalStatus);
      await refreshIntelligenceSilently(projectId);
      notify('Dependency edge updated.', 'success');
    } catch (err) {
      notify(
        err instanceof Error ? err.message : 'Unable to update dependency.',
        'error'
      );
    }
  };

  const handleAnalyzeScopeChange = async (
    projectId: number,
    requestText: string,
    force = false
  ) => {
    const token = await getIdToken();
    const res = await analyzeScopeChangeApi(token, projectId, requestText, {
      force,
    });
    await refreshIntelligenceSilently(projectId);
    notify(
      res.deduplicated
        ? 'Loaded existing scope change report for this request.'
        : 'Scope change impact report generated.',
      'success'
    );
  };

  const handleDecideScopeChange = async (
    projectId: number,
    reportId: number,
    payload: {
      decision: 'approve' | 'reject';
      reviewNote?: string;
      addApprovedRequirement?: boolean;
    }
  ) => {
    try {
      const token = await getIdToken();
      await decideScopeChangeApi(token, projectId, reportId, payload);
      await Promise.all([loadProjects(), refreshIntelligenceSilently(projectId)]);
      notify(
        payload.decision === 'approve'
          ? 'Scope change approved.'
          : 'Scope change rejected.',
        'success'
      );
    } catch (err) {
      notify(
        err instanceof Error ? err.message : 'Unable to apply scope change decision.',
        'error'
      );
    }
  };

  // --- Phase 4: Centralized Project Knowledge Handlers ---
  const reloadKnowledgeBundle = useCallback(
    async (projectId: number) => {
      setLoadingKnowledge(true);
      setKnowledgeError(null);
      try {
        const token = await getIdToken();
        const kb = await fetchProjectKnowledgeApi(token, projectId);
        setKnowledgeBundle(kb);
      } catch (err) {
        setKnowledgeError(
          err instanceof Error
            ? err.message
            : 'Unable to load project knowledge.'
        );
      } finally {
        setLoadingKnowledge(false);
      }
    },
    [getIdToken]
  );

  useEffect(() => {
    if (
      user &&
      mode === 'workspace' &&
      activeView === 'knowledge' &&
      activeProject?.id
    ) {
      void reloadKnowledgeBundle(activeProject.id);
    }
  }, [user, mode, activeView, activeProject?.id, reloadKnowledgeBundle]);

  const handleSyncKnowledge = async (projectId: number) => {
    setSyncingKnowledge(true);
    setKnowledgeError(null);
    try {
      const token = await getIdToken();
      const kb = await syncProjectKnowledgeApi(token, projectId);
      setKnowledgeBundle(kb);
      notify('Project knowledge base synchronized.', 'success');
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Unable to synchronize knowledge.';
      setKnowledgeError(msg);
      notify(msg, 'error');
    } finally {
      setSyncingKnowledge(false);
    }
  };

  const handleUpdateKnowledgeMeta = async (
    projectId: number,
    updates: {
      clientName?: string | null;
      targetTimeline?: string | null;
      budgetInfo?: string | null;
    }
  ) => {
    const token = await getIdToken();
    const kb = await updateProjectKnowledgeMetaApi(token, projectId, updates);
    setKnowledgeBundle(kb);
    notify('Project context saved.', 'success');
  };

  const handleSearchProjectKnowledge = async (
    projectId: number,
    query: string
  ) => {
    const token = await getIdToken();
    return searchProjectKnowledgeApi(token, projectId, query);
  };

  const handleAddKnowledgeDocument = async (
    projectId: number,
    payload: {
      sourceType: 'document' | 'client_request';
      title: string;
      content: string;
      sourceAuthor?: string;
      autoExtract?: boolean;
    }
  ) => {
    const token = await getIdToken();
    const res = await addKnowledgeDocumentApi(token, projectId, payload);
    await Promise.all([
      reloadKnowledgeBundle(projectId),
      refreshIntelligenceSilently(projectId),
    ]);
    notify(
      `Document saved (${res.extractedCounts.requirements} req(s), ${res.extractedCounts.decisions} decision(s), ${res.extractedCounts.actionItems} action item(s) extracted).`,
      'success'
    );
  };

  const handleCreateKnowledgeLink = async (
    projectId: number,
    payload: Parameters<typeof createKnowledgeLinkApi>[2]
  ) => {
    const token = await getIdToken();
    await createKnowledgeLinkApi(token, projectId, payload);
    await reloadKnowledgeBundle(projectId);
    notify('Knowledge graph link added.', 'success');
  };

  const handleCreateDecision = async (
    projectId: number,
    payload: Parameters<typeof createDecisionApi>[2]
  ) => {
    const token = await getIdToken();
    await createDecisionApi(token, projectId, payload);
    await reloadKnowledgeBundle(projectId);
    notify('Decision recorded.', 'success');
  };

  const handleUpdateDecision = async (
    projectId: number,
    decisionId: number,
    payload: Parameters<typeof updateDecisionApi>[3]
  ) => {
    const token = await getIdToken();
    await updateDecisionApi(token, projectId, decisionId, payload);
    await reloadKnowledgeBundle(projectId);
    notify('Decision updated with immutable history preserved.', 'success');
  };

  const handleLoadDecisionHistory = async (
    projectId: number,
    decisionId: number
  ) => {
    const token = await getIdToken();
    return fetchDecisionHistoryApi(token, projectId, decisionId);
  };

  const handleCreateActionItem = async (
    projectId: number,
    payload: Parameters<typeof createActionItemApi>[2]
  ) => {
    const token = await getIdToken();
    await createActionItemApi(token, projectId, payload);
    await reloadKnowledgeBundle(projectId);
    notify('Action item added.', 'success');
  };

  const handleUpdateActionItem = async (
    projectId: number,
    actionItemId: number,
    payload: Parameters<typeof updateActionItemApi>[3]
  ) => {
    const token = await getIdToken();
    await updateActionItemApi(token, projectId, actionItemId, payload);
    await reloadKnowledgeBundle(projectId);
    notify('Action item updated.', 'success');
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
        setProjectGaps([]);
        updateUrlState(
          (prev) => ({ ...prev, projectId: null, invalidProjectId: null }),
          { replace: true }
        );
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

  const handleUploadAndAnalyzeMeeting = async (
    input: Parameters<typeof uploadAndAnalyzeMeeting>[0]
  ) => {
    const id = await uploadAndAnalyzeMeeting(input);
    if (id) {
      updateUrlState((prev) => ({
        ...prev,
        mode: 'workspace',
        view: 'meetings',
        meetingId: id,
        invalidMeetingId: null,
      }));
    }
  };

  const handleConfirmDeleteMeeting = async () => {
    if (!pendingDeleteMeeting) return;
    setDeletingMeeting(true);
    try {
      const deletedId = pendingDeleteMeeting.id;
      await deleteMeeting(deletedId);
      if (urlState.meetingId === deletedId) {
        updateUrlState(
          (prev) => ({ ...prev, meetingId: null, invalidMeetingId: null }),
          { replace: true }
        );
      }
      setPendingDeleteMeeting(null);
    } catch (err) {
      notify(
        err instanceof Error ? err.message : 'Unable to delete meeting.',
        'error'
      );
    } finally {
      setDeletingMeeting(false);
    }
  };

  const handleOpenProjectBriefFromMeeting = (projectId: number) => {
    setProjectNotFound(false);
    updateUrlState((prev) => ({
      ...prev,
      mode: 'workspace',
      view: 'brief',
      projectId,
      invalidProjectId: null,
    }));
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

  // Workspace Auth Loading Gate (prevents flashing empty views while validating JWT)
  if (authLoading) {
    return (
      <div className="min-h-screen bg-[#FAF9FC] flex items-center justify-center px-6">
        <div className="w-full max-w-md rounded-2xl bg-white border border-[#E6E2EE] p-8 space-y-4 shadow-sm animate-pulse">
          <div className="h-6 w-32 rounded-lg bg-[#EDE9FE]" />
          <div className="h-4 w-full rounded bg-[#F3F1F7]" />
          <div className="h-4 w-2/3 rounded bg-[#F3F1F7]" />
        </div>
      </div>
    );
  }

  // Workspace Auth Gate when unauthenticated
  if (!user) {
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
          <div className="flex items-center justify-between gap-4">
            <BriefReadyLogo variant="full" size="md" />
            <button
              type="button"
              onClick={() => updateUrlState({ mode: 'landing' })}
              className="inline-flex items-center gap-1 text-xs font-medium text-[#475569] hover:text-[#0F172A] cursor-pointer shrink-0"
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

          <div className="rounded-xl bg-[#FAF9FC] border border-[#E6E2EE] p-3.5 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-[#0F172A]">
                Demo Account
              </span>
              <button
                type="button"
                onClick={() => {
                  setAuthTab('signin');
                  setAuthEmail('demo@briefready.app');
                  setAuthPassword('DemoPass123!');
                  clearAuthError();
                }}
                className="text-xs font-semibold text-[#4C1D95] hover:underline cursor-pointer"
              >
                Use Demo Credentials
              </button>
            </div>
            <div className="grid grid-cols-1 gap-1 text-xs text-[#475569] font-mono">
              <div>
                <span className="text-[#64748B] font-sans">Email: </span>
                demo@briefready.app
              </div>
              <div>
                <span className="text-[#64748B] font-sans">Password: </span>
                DemoPass123!
              </div>
            </div>
          </div>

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

  const effectiveProjectNotFound =
    projectNotFound || Boolean(urlState.invalidProjectId);
  const effectiveMeetingNotFound =
    meetingNotFound || Boolean(urlState.invalidMeetingId);

  return (
    <>
      <WorkspaceShell
        activeView={activeView}
        projects={projects}
        activeProject={activeProject}
        loadingProjects={loadingProjects || authLoading}
        onSelectView={handleSelectView}
        onSelectProject={handleSelectProject}
        onNewAnalysis={() => {
          setActiveProject(null);
          setProjectGaps([]);
          setProjectNotFound(false);
          setAnalysisError(null);
          updateUrlState((prev) => ({
            ...prev,
            mode: 'workspace',
            view: 'analysis',
            projectId: null,
            invalidProjectId: null,
            reqStatus: 'confirmed',
            reqCategory: 'All',
          }));
        }}
        onRequestDeleteProject={setPendingDelete}
        onGoHome={() => updateUrlState({ mode: 'landing' })}
      >
        {loadingProjectDetail ? (
          <div className="max-w-4xl mx-auto py-12 px-6 space-y-4">
            <div className="h-8 w-64 rounded-lg bg-[#EDE9FE]/60 animate-pulse" />
            <div className="h-24 rounded-xl bg-white border border-[#E6E2EE] animate-pulse" />
            <div className="h-64 rounded-2xl bg-white border border-[#E6E2EE] animate-pulse" />
          </div>
        ) : activeView !== 'meetings' && effectiveProjectNotFound ? (
          <div className="max-w-2xl mx-auto py-16 px-6 text-center space-y-4">
            <div className="w-11 h-11 rounded-xl bg-[#FEF2F2] border border-[#FECACA] flex items-center justify-center mx-auto">
              <AlertTriangle className="w-5 h-5 text-[#B91C1C]" />
            </div>
            <h2 className="text-xl font-semibold text-[#0F172A]">
              Project not found or access denied
            </h2>
            <p className="text-sm text-[#475569]">
              This project does not exist or belongs to another account.
            </p>
            <button
              type="button"
              onClick={() => {
                setProjectNotFound(false);
                updateUrlState(
                  (prev) => ({
                    ...prev,
                    view: 'analysis',
                    projectId: null,
                    invalidProjectId: null,
                  }),
                  { replace: true }
                );
              }}
              className="px-4 py-2 text-xs font-semibold text-white bg-[#4C1D95] hover:bg-[#3B0764] rounded-xl cursor-pointer"
            >
              Return to Workspace
            </button>
          </div>
        ) : activeView === 'meetings' && effectiveMeetingNotFound ? (
          <div className="max-w-2xl mx-auto py-16 px-6 text-center space-y-4">
            <div className="w-11 h-11 rounded-xl bg-[#FEF2F2] border border-[#FECACA] flex items-center justify-center mx-auto">
              <AlertTriangle className="w-5 h-5 text-[#B91C1C]" />
            </div>
            <h2 className="text-xl font-semibold text-[#0F172A]">
              Meeting report not found or access denied
            </h2>
            <p className="text-sm text-[#475569]">
              This meeting record does not exist or belongs to another account.
            </p>
            <button
              type="button"
              onClick={() => {
                setMeetingNotFound(false);
                updateUrlState(
                  (prev) => ({
                    ...prev,
                    meetingId: null,
                    invalidMeetingId: null,
                  }),
                  { replace: true }
                );
              }}
              className="px-4 py-2 text-xs font-semibold text-white bg-[#4C1D95] hover:bg-[#3B0764] rounded-xl cursor-pointer"
            >
              View Meeting Intelligence
            </button>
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
                  projectGaps={projectGaps}
                  intelligence={intelligenceSnapshot}
                  loadingIntelligence={loadingIntelligence}
                  analyzingIntelligence={analyzingIntelligence}
                  intelligenceError={intelligenceError}
                  intelligenceLastCached={intelligenceLastCached}
                  analyzing={analyzing}
                  activeStage={activeStage}
                  completedStages={completedStages}
                  errorMessage={analysisError}
                  groqConfigured={groqConfigured}
                  activeTab={urlState.reqStatus}
                  selectedCategory={urlState.reqCategory}
                  onChangeTab={(reqStatus) =>
                    updateUrlState(
                      { reqStatus, reqCategory: 'All' },
                      { replace: true }
                    )
                  }
                  onChangeCategory={(reqCategory) =>
                    updateUrlState({ reqCategory }, { replace: true })
                  }
                  onRunAnalysis={handleRunAnalysis}
                  onCreateManualProject={handleCreateManualProject}
                  onUpdateProjectMeta={handleUpdateProjectMeta}
                  onCreateRequirement={handleCreateRequirement}
                  onUpdateRequirement={handleUpdateRequirement}
                  onDeleteRequirement={handleDeleteRequirement}
                  onRunDeepIntelligence={handleRunDeepIntelligence}
                  onRequirementDecision={handleRequirementDecision}
                  onGenerateCriteria={handleGenerateCriteria}
                  onUpdateCriterion={handleUpdateCriterion}
                  onLoadRequirementHistory={handleLoadRequirementHistory}
                  onResolveConflict={handleResolveConflict}
                  onResolveDuplicate={handleResolveDuplicate}
                  onUpdateDependencyApproval={handleUpdateDependencyApproval}
                  onAnalyzeScopeChange={handleAnalyzeScopeChange}
                  onDecideScopeChange={handleDecideScopeChange}
                  onStartNewInput={() => {
                    setActiveProject(null);
                    setProjectGaps([]);
                    setIntelligenceSnapshot(null);
                    setAnalysisError(null);
                    updateUrlState((prev) => ({
                      ...prev,
                      projectId: null,
                      invalidProjectId: null,
                    }));
                  }}
                  onNavigateView={handleSelectView}
                />
              )}

              {activeView === 'brief' && (
                <BriefPage
                  project={activeProject}
                  saving={savingBrief}
                  onSaveBrief={handleSaveBrief}
                  onNotify={notify}
                  onNavigateView={handleSelectView}
                />
              )}

              {activeView === 'clarifications' && (
                <ClarificationsPage
                  project={activeProject}
                  priorityFilter={urlState.cPriority}
                  stateFilter={urlState.cState}
                  onChangePriorityFilter={(cPriority) =>
                    updateUrlState({ cPriority }, { replace: true })
                  }
                  onChangeStateFilter={(cState) =>
                    updateUrlState({ cState }, { replace: true })
                  }
                  onUpdateClarification={handleUpdateClarification}
                  onNotify={notify}
                  onNavigateView={handleSelectView}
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
                  reqTab={urlState.mTab}
                  gapStatusFilter={urlState.mGapStatus}
                  onChangeReqTab={(mTab) =>
                    updateUrlState({ mTab }, { replace: true })
                  }
                  onChangeGapStatusFilter={(mGapStatus) =>
                    updateUrlState({ mGapStatus }, { replace: true })
                  }
                  onUploadAndAnalyze={handleUploadAndAnalyzeMeeting}
                  onReanalyzeMeeting={runMeetingAnalysis}
                  onSelectMeeting={handleSelectMeeting}
                  onRefreshMeeting={refreshMeetingSilently}
                  onRequestDeleteMeeting={setPendingDeleteMeeting}
                  onUpdateQuestion={updateQuestion}
                  onDeleteQuestion={deleteQuestion}
                  onUpdateGapStatus={updateGapStatus}
                  onApplyUpdatesToBrief={applyUpdatesToBrief}
                  onNotify={notify}
                  onOpenProjectBrief={handleOpenProjectBriefFromMeeting}
                  onCreateProject={() => handleSelectView('analysis')}
                />
              )}

              {activeView === 'knowledge' && (
                <ProjectKnowledgePage
                  bundle={knowledgeBundle}
                  loading={loadingKnowledge}
                  syncing={syncingKnowledge}
                  errorMessage={knowledgeError}
                  projects={projects}
                  onSelectProject={handleSelectProject}
                  onSyncKnowledge={handleSyncKnowledge}
                  onUpdateMeta={handleUpdateKnowledgeMeta}
                  onSearch={handleSearchProjectKnowledge}
                  onAddDocument={handleAddKnowledgeDocument}
                  onCreateLink={handleCreateKnowledgeLink}
                  onCreateDecision={handleCreateDecision}
                  onUpdateDecision={handleUpdateDecision}
                  onLoadDecisionHistory={handleLoadDecisionHistory}
                  onCreateActionItem={handleCreateActionItem}
                  onUpdateActionItem={handleUpdateActionItem}
                  onNavigateView={handleSelectView}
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
