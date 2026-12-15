import { useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  CheckCircle2,
  AlertTriangle,
  HelpCircle,
  Eye,
  EyeOff,
  GitBranch,
  ArrowRight,
  Loader2,
  FileText,
  Sparkles,
  Plus,
  Edit3,
  Trash2,
  Save,
  X,
} from 'lucide-react';
import type {
  AnalysisStageId,
  ConflictResolutionStatus,
  ProjectDetailRecord,
  ProjectIntelligenceSnapshot,
  RequirementRecord,
  RequirementStatus,
  RequirementVersionRecord,
} from '../types/briefready.ts';
import type { ProjectMeetingGapItem } from '../lib/apiClient.ts';
import { ReadinessBanner } from './ReadinessBanner.tsx';
import { RequirementIntelligenceDashboard } from '../features/requirement-intelligence/RequirementIntelligenceDashboard.tsx';
import { RequirementIntelExtras } from '../features/requirement-intelligence/RequirementIntelExtras.tsx';
import { ConflictsAndDuplicatesPanel } from '../features/requirement-intelligence/ConflictsAndDuplicatesPanel.tsx';
import { DependencyGraphPanel } from '../features/requirement-intelligence/DependencyGraphPanel.tsx';
import { ScopeChangePanel } from '../features/requirement-intelligence/ScopeChangePanel.tsx';

type IntelWorkspaceSection =
  | 'requirements'
  | 'conflicts_duplicates'
  | 'dependencies'
  | 'scope_changes';

interface AnalysisPageProps {
  project: ProjectDetailRecord | null;
  projectGaps?: ProjectMeetingGapItem[];
  intelligence?: ProjectIntelligenceSnapshot | null;
  loadingIntelligence?: boolean;
  analyzingIntelligence?: boolean;
  intelligenceError?: string | null;
  intelligenceLastCached?: boolean;
  analyzing: boolean;
  activeStage: AnalysisStageId | null;
  completedStages: AnalysisStageId[];
  errorMessage: string | null;
  groqConfigured: boolean | null;
  activeTab: RequirementStatus;
  selectedCategory: string;
  onChangeTab: (tab: RequirementStatus) => void;
  onChangeCategory: (category: string) => void;
  onRunAnalysis: (originalRequest: string, projectTitle?: string) => Promise<void>;
  onCreateManualProject: (input: {
    title: string;
    originalRequest: string;
  }) => Promise<void>;
  onUpdateProjectMeta: (
    projectId: number,
    updates: { title?: string; summary?: string }
  ) => Promise<void>;
  onCreateRequirement: (
    projectId: number,
    payload: {
      title: string;
      description: string;
      status: RequirementStatus;
      category: string;
    }
  ) => Promise<void>;
  onUpdateRequirement: (
    projectId: number,
    requirementId: number,
    updates: {
      title?: string;
      description?: string;
      status?: RequirementStatus;
      category?: string;
    }
  ) => Promise<void>;
  onDeleteRequirement: (projectId: number, requirementId: number) => Promise<void>;
  onRunDeepIntelligence?: (projectId: number, force?: boolean) => Promise<void>;
  onRequirementDecision?: (
    projectId: number,
    requirementId: number,
    action: 'approve' | 'reject' | 'propose' | 'reset_review',
    reason?: string
  ) => Promise<void>;
  onGenerateCriteria?: (
    projectId: number,
    requirementId: number,
    force?: boolean
  ) => Promise<void>;
  onUpdateCriterion?: (
    projectId: number,
    criterionId: number,
    updates: {
      criterionText?: string;
      approvalStatus?: 'ai_suggested' | 'approved' | 'rejected';
    }
  ) => Promise<void>;
  onLoadRequirementHistory?: (
    projectId: number,
    requirementId: number
  ) => Promise<RequirementVersionRecord[]>;
  onResolveConflict?: (
    projectId: number,
    conflictId: number,
    payload: {
      resolutionStatus: Exclude<ConflictResolutionStatus, 'open'>;
      resolutionNote?: string;
    }
  ) => Promise<void>;
  onResolveDuplicate?: (
    projectId: number,
    duplicateId: number,
    payload: { action: 'merge' | 'retain_separate' | 'reject' }
  ) => Promise<void>;
  onUpdateDependencyApproval?: (
    projectId: number,
    dependencyId: number,
    approvalStatus: 'ai_suggested' | 'approved' | 'rejected'
  ) => Promise<void>;
  onAnalyzeScopeChange?: (
    projectId: number,
    requestText: string,
    force?: boolean
  ) => Promise<void>;
  onDecideScopeChange?: (
    projectId: number,
    reportId: number,
    payload: {
      decision: 'approve' | 'reject';
      reviewNote?: string;
      addApprovedRequirement?: boolean;
    }
  ) => Promise<void>;
  onStartNewInput: () => void;
  onNavigateView: (
    view: 'analysis' | 'brief' | 'clarifications' | 'meetings' | 'knowledge'
  ) => void;
}

const PIPELINE_STAGES: Array<{ id: AnalysisStageId; label: string }> = [
  { id: 'reading', label: 'Reading project request' },
  { id: 'extracting', label: 'Extracting requirements' },
  { id: 'ambiguity', label: 'Checking ambiguity' },
  { id: 'missing', label: 'Identifying missing information' },
  { id: 'preparing', label: 'Preparing analysis' },
];

const SAMPLE_REQUESTS = [
  {
    label: 'Vague Website + Payment',
    text: 'Build a modern website quickly with login and payment functionality.',
  },
  {
    label: 'Student Attendance Portal',
    text: 'We need a web portal with student login and daily attendance tracking. Teachers should be able to mark classes present or absent and export monthly attendance reports as CSV. Needs to work smoothly on mobile phones too.',
  },
  {
    label: 'Client Booking Redesign',
    text: 'Can you redo our clinic booking site? Patients should book appointments online, receive reminders, and pay a deposit. We want it clean and fast, ready before next quarter if possible.',
  },
];

function renderHighlightedOriginal(originalText: string, highlightQuote: string | null) {
  if (!highlightQuote) {
    return originalText;
  }
  const idx = originalText.indexOf(highlightQuote);
  if (idx === -1) {
    const lowerIdx = originalText.toLowerCase().indexOf(highlightQuote.toLowerCase());
    if (lowerIdx === -1) return originalText;
    const before = originalText.slice(0, lowerIdx);
    const match = originalText.slice(lowerIdx, lowerIdx + highlightQuote.length);
    const after = originalText.slice(lowerIdx + highlightQuote.length);
    return (
      <>
        {before}
        <mark className="bg-[#EDE9FE] text-[#3B0764] px-1 rounded font-medium">
          {match}
        </mark>
        {after}
      </>
    );
  }
  const before = originalText.slice(0, idx);
  const match = originalText.slice(idx, idx + highlightQuote.length);
  const after = originalText.slice(idx + highlightQuote.length);
  return (
    <>
      {before}
      <mark className="bg-[#EDE9FE] text-[#3B0764] px-1 rounded font-medium">
        {match}
      </mark>
      {after}
    </>
  );
}

export function AnalysisPage({
  project,
  projectGaps = [],
  intelligence = null,
  loadingIntelligence = false,
  analyzingIntelligence = false,
  intelligenceError = null,
  intelligenceLastCached = false,
  analyzing,
  activeStage,
  completedStages,
  errorMessage,
  groqConfigured,
  activeTab,
  selectedCategory,
  onChangeTab,
  onChangeCategory,
  onRunAnalysis,
  onCreateManualProject,
  onUpdateProjectMeta,
  onCreateRequirement,
  onUpdateRequirement,
  onDeleteRequirement,
  onRunDeepIntelligence,
  onRequirementDecision,
  onGenerateCriteria,
  onUpdateCriterion,
  onLoadRequirementHistory,
  onResolveConflict,
  onResolveDuplicate,
  onUpdateDependencyApproval,
  onAnalyzeScopeChange,
  onDecideScopeChange,
  onStartNewInput,
  onNavigateView,
}: AnalysisPageProps) {
  const [intelSection, setIntelSection] =
    useState<IntelWorkspaceSection>('requirements');
  const [draftRequest, setDraftRequest] = useState('');
  const [draftTitle, setDraftTitle] = useState('');
  const [savingManualProject, setSavingManualProject] = useState(false);
  const [showOriginalDrawer, setShowOriginalDrawer] = useState(false);
  const [highlightedQuote, setHighlightedQuote] = useState<string | null>(null);

  // Project metadata editing state
  const [editingMeta, setEditingMeta] = useState(false);
  const [metaTitleDraft, setMetaTitleDraft] = useState('');
  const [metaSummaryDraft, setMetaSummaryDraft] = useState('');
  const [savingMeta, setSavingMeta] = useState(false);

  // Requirement CRUD state
  const [showAddReq, setShowAddReq] = useState(false);
  const [newReqTitle, setNewReqTitle] = useState('');
  const [newReqDesc, setNewReqDesc] = useState('');
  const [newReqStatus, setNewReqStatus] = useState<RequirementStatus>('confirmed');
  const [newReqCategory, setNewReqCategory] = useState('Functional');
  const [creatingReq, setCreatingReq] = useState(false);

  const [editingReqId, setEditingReqId] = useState<number | null>(null);
  const [editReqTitle, setEditReqTitle] = useState('');
  const [editReqDesc, setEditReqDesc] = useState('');
  const [editReqStatus, setEditReqStatus] = useState<RequirementStatus>('confirmed');
  const [editReqCategory, setEditReqCategory] = useState('Functional');
  const [busyReqId, setBusyReqId] = useState<number | null>(null);

  useEffect(() => {
    setEditingMeta(false);
    setEditingReqId(null);
    setShowAddReq(false);
    setHighlightedQuote(null);
    setIntelSection('requirements');
  }, [project?.id]);

  const grouped = useMemo<Record<RequirementStatus, RequirementRecord[]>>(() => {
    const reqs = project?.requirements ?? [];
    return {
      confirmed: reqs.filter((r) => r.status === 'confirmed'),
      approved: reqs.filter((r) => r.status === 'approved'),
      unclear: reqs.filter((r) => r.status === 'unclear'),
      missing: reqs.filter((r) => r.status === 'missing'),
      conflicting: reqs.filter((r) => r.status === 'conflicting'),
      proposed: reqs.filter((r) => r.status === 'proposed'),
      duplicate: reqs.filter((r) => r.status === 'duplicate'),
      rejected: reqs.filter((r) => r.status === 'rejected'),
    };
  }, [project]);

  const categoriesForTab = useMemo(() => {
    const items = grouped[activeTab] ?? [];
    const unique = Array.from(
      new Set(items.map((i) => i.category).filter((c): c is string => Boolean(c)))
    );
    return ['All', ...unique];
  }, [grouped, activeTab]);

  const criteriaByReqId = useMemo(() => {
    const map = new Map<
      number,
      NonNullable<ProjectIntelligenceSnapshot['acceptanceCriteria']>
    >();
    for (const c of intelligence?.acceptanceCriteria ?? []) {
      const list = map.get(c.requirementId) ?? [];
      list.push(c);
      map.set(c.requirementId, list);
    }
    return map;
  }, [intelligence]);

  const filteredItems: RequirementRecord[] = useMemo(() => {
    const items = grouped[activeTab] ?? [];
    if (selectedCategory === 'All') return items;
    return items.filter((i) => i.category === selectedCategory);
  }, [grouped, activeTab, selectedCategory]);

  const handleTabChange = (nextTab: RequirementStatus) => {
    onChangeTab(nextTab);
    setHighlightedQuote(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!draftRequest.trim() || analyzing || savingManualProject) return;
    await onRunAnalysis(draftRequest.trim(), draftTitle.trim() || undefined);
  };

  const handleSaveManual = async () => {
    if (draftRequest.trim().length < 10 || analyzing || savingManualProject) return;
    setSavingManualProject(true);
    try {
      const derivedTitle =
        draftTitle.trim() ||
        draftRequest.trim().split('\n')[0].slice(0, 80) ||
        'Untitled Project';
      await onCreateManualProject({
        title: derivedTitle,
        originalRequest: draftRequest.trim(),
      });
    } finally {
      setSavingManualProject(false);
    }
  };

  // Loading Stage Interface (strictly driven by real backend SSE stage events)
  if (analyzing) {
    return (
      <div className="max-w-2xl mx-auto py-12 px-4">
        <motion.div
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.2 }}
          className="rounded-2xl bg-white border border-[#E6E2EE] p-8 space-y-6"
        >
          <div className="space-y-1.5">
            <div className="flex items-center gap-2 text-sm font-semibold text-[#4C1D95]">
              <Loader2 className="w-4 h-4 animate-spin" />
              <span>Analyzing Client Request with Groq AI</span>
            </div>
            <p className="text-sm text-[#475569]">
              Extracting evidence-backed requirements, checking ambiguities, and
              building your structured project brief.
            </p>
          </div>

          <div className="divide-y divide-[#E6E2EE] border-t border-b border-[#E6E2EE]">
            {PIPELINE_STAGES.map((stage, idx) => {
              const isDone = completedStages.includes(stage.id);
              const isCurrent = activeStage === stage.id && !isDone;
              return (
                <div
                  key={stage.id}
                  className="py-3.5 flex items-center justify-between gap-4"
                >
                  <div className="flex items-center gap-3">
                    <span className="font-mono text-xs text-[#94A3B8] tabular-nums w-5">
                      0{idx + 1}
                    </span>
                    <span
                      className={`text-sm ${
                        isCurrent
                          ? 'font-semibold text-[#0F172A]'
                          : isDone
                            ? 'font-medium text-[#334155]'
                            : 'text-[#94A3B8]'
                      }`}
                    >
                      {stage.label}
                    </span>
                  </div>
                  <div className="shrink-0">
                    {isDone ? (
                      <span className="inline-flex items-center gap-1 text-xs font-medium text-[#15803D]">
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        Done
                      </span>
                    ) : isCurrent ? (
                      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#4C1D95]">
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        Running
                      </span>
                    ) : (
                      <span className="text-xs text-[#94A3B8]">Pending</span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </motion.div>
      </div>
    );
  }

  // Input Screen (before analysis or when starting a new analysis)
  if (!project) {
    return (
      <div className="max-w-4xl mx-auto py-8 px-4 sm:px-6 space-y-6">
        <div className="space-y-2">
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-[#0F172A]">
            AI Requirement Analysis
          </h1>
          <p className="text-sm sm:text-base text-[#475569] leading-relaxed max-w-2xl">
            Paste a client email, message, or call summary. BriefReady separates
            confirmed requirements with verbatim source quotes from ambiguities
            and missing decisions.
          </p>
        </div>

        {groqConfigured === false && (
          <div className="rounded-xl bg-[#FFFBEB] border border-[#FDE68A] p-4 flex items-start gap-3 text-sm text-[#92400E]">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-[#B45309]" />
            <div>
              <span className="font-semibold">Groq API key not configured: </span>
              Add <code className="font-mono text-xs bg-white/80 px-1.5 py-0.5 rounded">GROQ_API_KEY</code>{' '}
              in AI Studio Settings → Secrets to run live Groq requirement analysis.
            </div>
          </div>
        )}

        {errorMessage && (
          <div
            role="alert"
            className="rounded-xl bg-[#FEF2F2] border border-[#FECACA] p-4 flex items-start gap-3 text-sm text-[#991B1B]"
          >
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-[#B91C1C]" />
            <span>{errorMessage}</span>
          </div>
        )}

        <form
          onSubmit={handleSubmit}
          className="rounded-2xl bg-white border border-[#E6E2EE] p-6 space-y-5"
        >
          <div className="space-y-1.5">
            <label
              htmlFor="project-title-input"
              className="block text-xs font-medium text-[#475569]"
            >
              Project Title (optional — AI will generate one from the request if left blank)
            </label>
            <input
              id="project-title-input"
              type="text"
              maxLength={160}
              value={draftTitle}
              onChange={(e) => setDraftTitle(e.target.value)}
              placeholder="e.g., Client Web Portal Redesign"
              className="w-full rounded-lg border border-[#E6E2EE] bg-[#FAF9FC] px-3.5 py-2.5 text-sm text-[#0F172A] placeholder:text-[#94A3B8] focus:bg-white focus:border-[#4C1D95] focus:outline-none transition-colors"
            />
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between gap-4">
              <label
                htmlFor="client-request-textarea"
                className="text-xs font-medium text-[#475569]"
              >
                Original Client Project Request
              </label>
              <span className="text-xs font-mono text-[#94A3B8] tabular-nums">
                {draftRequest.length.toLocaleString()} / 20,000
              </span>
            </div>
            <textarea
              id="client-request-textarea"
              rows={9}
              maxLength={20000}
              value={draftRequest}
              onChange={(e) => setDraftRequest(e.target.value)}
              placeholder="Paste your client's project request here..."
              className="w-full rounded-xl border border-[#E6E2EE] bg-[#FAF9FC] p-4 text-sm text-[#0F172A] leading-relaxed placeholder:text-[#94A3B8] focus:bg-white focus:border-[#4C1D95] focus:outline-none transition-colors resize-y"
            />
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 pt-2 border-t border-[#E6E2EE]">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs text-[#64748B]">Try an example:</span>
              {SAMPLE_REQUESTS.map((sample) => (
                <button
                  key={sample.label}
                  type="button"
                  onClick={() => setDraftRequest(sample.text)}
                  className="text-xs font-medium text-[#4C1D95] hover:text-[#3B0764] hover:underline underline-offset-4 px-1.5 py-1 transition-colors cursor-pointer whitespace-nowrap"
                >
                  {sample.label}
                </button>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                disabled={draftRequest.trim().length < 10 || savingManualProject}
                onClick={handleSaveManual}
                className="inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-semibold text-[#334155] bg-white border border-[#E6E2EE] hover:bg-[#F3F1F7] disabled:opacity-50 disabled:cursor-not-allowed rounded-xl transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                {savingManualProject ? 'Saving...' : 'Save Without AI'}
              </button>
              <button
                type="submit"
                disabled={draftRequest.trim().length < 10 || savingManualProject}
                className="inline-flex items-center justify-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-[#4C1D95] hover:bg-[#3B0764] disabled:bg-[#94A3B8] disabled:cursor-not-allowed rounded-xl transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Sparkles className="w-4 h-4" />
                Analyze Requirements
              </button>
            </div>
          </div>
        </form>
      </div>
    );
  }

  // Post-Analysis Dashboard View
  return (
    <div className="max-w-[1160px] mx-auto py-6 px-4 sm:px-6 space-y-6">
      {/* Header & Summary */}
      <div className="flex flex-col lg:flex-row lg:items-start lg:justify-between gap-4">
        <div className="space-y-1.5 max-w-3xl flex-1">
          <div className="flex flex-wrap items-center gap-2 text-xs text-[#64748B]">
            <span>Requirement Analysis</span>
            <span aria-hidden="true">·</span>
            <span className="tabular-nums">
              {grouped.confirmed.length} Confirmed
            </span>
            <span aria-hidden="true">·</span>
            <span className="tabular-nums">{grouped.unclear.length} Unclear</span>
            <span aria-hidden="true">·</span>
            <span className="tabular-nums">{grouped.missing.length} Missing</span>
          </div>
          {editingMeta ? (
            <div className="space-y-2.5 pt-1">
              <input
                type="text"
                maxLength={160}
                value={metaTitleDraft}
                onChange={(e) => setMetaTitleDraft(e.target.value)}
                aria-label="Project title"
                className="w-full rounded-lg border border-[#4C1D95] bg-white px-3 py-1.5 text-lg font-bold text-[#0F172A] focus:outline-none"
              />
              <textarea
                rows={2}
                maxLength={4000}
                value={metaSummaryDraft}
                onChange={(e) => setMetaSummaryDraft(e.target.value)}
                aria-label="Project summary"
                className="w-full rounded-lg border border-[#E6E2EE] bg-white px-3 py-2 text-sm text-[#475569] focus:border-[#4C1D95] focus:outline-none"
              />
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={savingMeta || !metaTitleDraft.trim()}
                  onClick={async () => {
                    setSavingMeta(true);
                    try {
                      await onUpdateProjectMeta(project.id, {
                        title: metaTitleDraft.trim(),
                        summary: metaSummaryDraft.trim() || undefined,
                      });
                      setEditingMeta(false);
                    } finally {
                      setSavingMeta(false);
                    }
                  }}
                  className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-white bg-[#4C1D95] hover:bg-[#3B0764] disabled:opacity-60 rounded-lg cursor-pointer"
                >
                  <Save className="w-3.5 h-3.5" />
                  {savingMeta ? 'Saving...' : 'Save Details'}
                </button>
                <button
                  type="button"
                  onClick={() => setEditingMeta(false)}
                  className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-[#475569] hover:text-[#0F172A] cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                  Cancel
                </button>
              </div>
            </div>
          ) : (
            <>
              <div className="flex items-center gap-2">
                <h1 className="text-2xl font-bold tracking-tight text-[#0F172A]">
                  {project.title}
                </h1>
                <button
                  type="button"
                  title="Edit project title and summary"
                  onClick={() => {
                    setMetaTitleDraft(project.title);
                    setMetaSummaryDraft(project.summary);
                    setEditingMeta(true);
                  }}
                  className="p-1.5 text-[#64748B] hover:text-[#4C1D95] rounded-lg hover:bg-[#F3F1F7] transition-colors cursor-pointer"
                >
                  <Edit3 className="w-3.5 h-3.5" />
                </button>
              </div>
              <p className="text-sm text-[#475569] leading-relaxed">
                {project.summary}
              </p>
            </>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={() => setShowOriginalDrawer((prev) => !prev)}
            className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold text-[#0F172A] bg-white border border-[#E6E2EE] hover:bg-[#F3F1F7] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            {showOriginalDrawer ? (
              <>
                <EyeOff className="w-3.5 h-3.5" />
                Hide Original Request
              </>
            ) : (
              <>
                <Eye className="w-3.5 h-3.5" />
                View Original Request
              </>
            )}
          </button>

          <button
            type="button"
            onClick={onStartNewInput}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-[#334155] bg-white border border-[#E6E2EE] hover:bg-[#F3F1F7] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            New Analysis
          </button>

          <button
            type="button"
            onClick={() => onNavigateView('brief')}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#4C1D95] hover:bg-[#3B0764] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            Open Project Brief
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Development Readiness Check */}
      <ReadinessBanner
        status={project.readinessStatus}
        blockingDecisions={project.blockingDecisions}
        onGoToClarifications={() => onNavigateView('clarifications')}
      />

      {/* Phase 3 Requirement Intelligence Dashboard */}
      {onRunDeepIntelligence && (
        <RequirementIntelligenceDashboard
          intelligence={intelligence}
          loading={loadingIntelligence}
          analyzing={analyzingIntelligence}
          errorMessage={intelligenceError}
          lastRunCached={intelligenceLastCached}
          onRunDeepIntelligence={(force) =>
            onRunDeepIntelligence(project.id, force)
          }
          onOpenConflictsTab={() => setIntelSection('conflicts_duplicates')}
          onOpenDependenciesTab={() => setIntelSection('dependencies')}
          onOpenScopeChangeTab={() => setIntelSection('scope_changes')}
        />
      )}

      {/* Workspace Section Navigation */}
      <div className="flex flex-wrap items-center gap-2 border-b border-[#E6E2EE] pb-3">
        {(
          [
            {
              id: 'requirements',
              label: `Requirements (${project.requirements.length})`,
            },
            {
              id: 'conflicts_duplicates',
              label: `Conflicts & Duplicates (${
                (intelligence?.conflicts.length ?? 0) +
                (intelligence?.duplicates.length ?? 0)
              })`,
            },
            {
              id: 'dependencies',
              label: `Dependencies (${intelligence?.dependencies.length ?? 0})`,
            },
            {
              id: 'scope_changes',
              label: `Scope Change Analyzer (${
                intelligence?.scopeChanges.length ?? 0
              })`,
            },
          ] as Array<{ id: IntelWorkspaceSection; label: string }>
        ).map((sec) => (
          <button
            key={sec.id}
            type="button"
            onClick={() => setIntelSection(sec.id)}
            className={`px-3.5 py-2 text-xs font-semibold rounded-xl border transition-colors cursor-pointer ${
              intelSection === sec.id
                ? 'bg-[#4C1D95] text-white border-[#4C1D95]'
                : 'bg-white text-[#475569] border-[#E6E2EE] hover:bg-[#F3F1F7] hover:text-[#0F172A]'
            }`}
          >
            {sec.label}
          </button>
        ))}
      </div>

      {/* Collapsible Original Request Comparison Panel */}
      <AnimatePresence>
        {showOriginalDrawer && (
          <motion.div
            initial={{ opacity: 0, y: -6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: 0.18 }}
            className="rounded-xl bg-white border border-[#E6E2EE] p-5 space-y-2.5"
          >
            <div className="flex items-center justify-between gap-4">
              <div className="flex items-center gap-2 text-xs font-semibold text-[#0F172A]">
                <FileText className="w-4 h-4 text-[#4C1D95]" />
                <span>Original Client Request (Verbatim — Preserved Read-Only)</span>
              </div>
              {highlightedQuote && (
                <button
                  type="button"
                  onClick={() => setHighlightedQuote(null)}
                  className="text-xs text-[#4C1D95] hover:underline cursor-pointer"
                >
                  Clear highlight
                </button>
              )}
            </div>
            <div className="rounded-lg bg-[#FAF9FC] border border-[#E6E2EE] p-4 text-sm text-[#1E293B] leading-relaxed whitespace-pre-wrap font-mono">
              {renderHighlightedOriginal(project.originalRequest, highlightedQuote)}
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Main Requirements Section: Tabs + Independent Category Filter */}
      {intelSection === 'requirements' && (
      <div className="rounded-2xl bg-white border border-[#E6E2EE] overflow-hidden">
        <div className="px-5 py-4 border-b border-[#E6E2EE] flex flex-col md:flex-row md:items-center md:justify-between gap-4">
          {/* Status Tabs */}
          <div
            role="tablist"
            aria-label="Requirement classification tabs"
            className="flex flex-wrap items-center gap-1 p-1 bg-[#F3F1F7] rounded-lg self-start"
          >
            {(
              [
                { id: 'confirmed', label: 'Confirmed', activeClass: 'text-[#15803D]' },
                { id: 'approved', label: 'Approved', activeClass: 'text-[#15803D]' },
                { id: 'unclear', label: 'Unclear', activeClass: 'text-[#B45309]' },
                { id: 'missing', label: 'Missing', activeClass: 'text-[#B91C1C]' },
                { id: 'conflicting', label: 'Conflicting', activeClass: 'text-[#B91C1C]' },
                { id: 'proposed', label: 'Proposed', activeClass: 'text-[#4C1D95]' },
                { id: 'duplicate', label: 'Duplicate', activeClass: 'text-[#B45309]' },
                { id: 'rejected', label: 'Rejected', activeClass: 'text-[#64748B]' },
              ] as Array<{
                id: RequirementStatus;
                label: string;
                activeClass: string;
              }>
            )
              .filter(
                (tab) =>
                  tab.id === 'confirmed' ||
                  tab.id === 'unclear' ||
                  tab.id === 'missing' ||
                  grouped[tab.id].length > 0 ||
                  activeTab === tab.id
              )
              .map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={activeTab === tab.id}
                  onClick={() => handleTabChange(tab.id)}
                  className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer tabular-nums ${
                    activeTab === tab.id
                      ? `bg-white ${tab.activeClass} shadow-sm`
                      : 'text-[#475569] hover:text-[#0F172A]'
                  }`}
                >
                  {tab.label} ({grouped[tab.id].length})
                </button>
              ))}
          </div>

          <div className="flex flex-wrap items-center gap-3">
            {/* Independent Category Filter */}
            {categoriesForTab.length > 2 && (
              <div className="flex items-center gap-2 overflow-x-auto pb-1 md:pb-0">
                <span className="text-xs text-[#64748B] whitespace-nowrap shrink-0">
                  Category:
                </span>
                <div className="flex items-center gap-1">
                  {categoriesForTab.map((cat) => (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => onChangeCategory(cat)}
                      className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                        selectedCategory === cat
                          ? 'bg-[#EDE9FE] text-[#4C1D95]'
                          : 'text-[#475569] hover:bg-[#F3F1F7] hover:text-[#0F172A]'
                      }`}
                    >
                      {cat}
                    </button>
                  ))}
                </div>
              </div>
            )}

            <button
              type="button"
              onClick={() => {
                setNewReqStatus(activeTab);
                setShowAddReq((prev) => !prev);
              }}
              className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-[#4C1D95] bg-[#EDE9FE] hover:bg-[#DDD6FE] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              Add Requirement
            </button>
          </div>
        </div>

        {/* Inline Add Requirement Form */}
        {showAddReq && (
          <div className="px-5 py-4 bg-[#FAF9FC] border-b border-[#E6E2EE] space-y-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-[#0F172A]">
                Add Project Requirement
              </span>
              <button
                type="button"
                onClick={() => setShowAddReq(false)}
                className="text-xs text-[#64748B] hover:text-[#0F172A] cursor-pointer"
              >
                Cancel
              </button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
              <input
                type="text"
                maxLength={240}
                value={newReqTitle}
                onChange={(e) => setNewReqTitle(e.target.value)}
                placeholder="Requirement title..."
                className="sm:col-span-6 rounded-lg border border-[#E6E2EE] bg-white px-3 py-2 text-xs text-[#0F172A] focus:border-[#4C1D95] focus:outline-none"
              />
              <select
                value={newReqStatus}
                onChange={(e) =>
                  setNewReqStatus(e.target.value as RequirementStatus)
                }
                className="sm:col-span-3 rounded-lg border border-[#E6E2EE] bg-white px-3 py-2 text-xs font-medium text-[#0F172A] focus:border-[#4C1D95] focus:outline-none"
              >
                <option value="confirmed">Confirmed</option>
                <option value="approved">Approved</option>
                <option value="proposed">Proposed</option>
                <option value="unclear">Unclear</option>
                <option value="missing">Missing</option>
                <option value="conflicting">Conflicting</option>
                <option value="duplicate">Duplicate</option>
                <option value="rejected">Rejected</option>
              </select>
              <input
                type="text"
                maxLength={100}
                value={newReqCategory}
                onChange={(e) => setNewReqCategory(e.target.value)}
                placeholder="Category (e.g. Functional)"
                className="sm:col-span-3 rounded-lg border border-[#E6E2EE] bg-white px-3 py-2 text-xs text-[#0F172A] focus:border-[#4C1D95] focus:outline-none"
              />
            </div>
            <textarea
              rows={2}
              maxLength={2000}
              value={newReqDesc}
              onChange={(e) => setNewReqDesc(e.target.value)}
              placeholder="Plain factual requirement description..."
              className="w-full rounded-lg border border-[#E6E2EE] bg-white px-3 py-2 text-xs text-[#0F172A] focus:border-[#4C1D95] focus:outline-none"
            />
            <div className="flex justify-end">
              <button
                type="button"
                disabled={
                  creatingReq || !newReqTitle.trim() || !newReqDesc.trim()
                }
                onClick={async () => {
                  setCreatingReq(true);
                  try {
                    await onCreateRequirement(project.id, {
                      title: newReqTitle.trim(),
                      description: newReqDesc.trim(),
                      status: newReqStatus,
                      category: newReqCategory.trim() || 'General',
                    });
                    setNewReqTitle('');
                    setNewReqDesc('');
                    setShowAddReq(false);
                    onChangeTab(newReqStatus);
                  } finally {
                    setCreatingReq(false);
                  }
                }}
                className="inline-flex items-center gap-1.5 px-4 py-1.5 text-xs font-semibold text-white bg-[#4C1D95] hover:bg-[#3B0764] disabled:opacity-50 rounded-lg cursor-pointer"
              >
                <Save className="w-3.5 h-3.5" />
                {creatingReq ? 'Adding...' : 'Save Requirement'}
              </button>
            </div>
          </div>
        )}

        {/* Requirement Rows */}
        <div className="divide-y divide-[#E6E2EE]">
          {filteredItems.length === 0 ? (
            <div className="p-10 text-center space-y-1.5">
              <p className="text-sm font-medium text-[#0F172A]">
                No {activeTab} items in this category
              </p>
              <p className="text-xs text-[#64748B]">
                {activeTab === 'confirmed'
                  ? 'The original request did not contain explicitly verifiable requirements for this filter.'
                  : activeTab === 'unclear'
                    ? 'No ambiguous phrases were flagged under this category.'
                    : 'No missing decisions were flagged under this category.'}
              </p>
            </div>
          ) : (
            filteredItems.map((item) => (
              <motion.div
                key={item.id}
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                transition={{ duration: 0.16 }}
                className="p-5 hover:bg-[#FAF9FC]/70 transition-colors space-y-3"
              >
                <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-2">
                  <div className="space-y-0.5">
                    <h3 className="text-base font-semibold text-[#0F172A]">
                      {item.title}
                    </h3>
                    <div className="flex items-center gap-2 text-xs text-[#64748B]">
                      <span>{item.category}</span>
                      <span aria-hidden="true">·</span>
                      {item.status === 'confirmed' && (
                        <span className="inline-flex items-center gap-1 font-medium text-[#15803D]">
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          Confirmed
                        </span>
                      )}
                      {item.status === 'unclear' && (
                        <span className="inline-flex items-center gap-1 font-medium text-[#B45309]">
                          <AlertTriangle className="w-3.5 h-3.5" />
                          Unclear
                        </span>
                      )}
                      {item.status === 'missing' && (
                        <span className="inline-flex items-center gap-1 font-medium text-[#B91C1C]">
                          <HelpCircle className="w-3.5 h-3.5" />
                          Missing · Not stated in original request
                        </span>
                      )}
                      {item.status === 'approved' && (
                        <span className="inline-flex items-center gap-1 font-medium text-[#15803D]">
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          Approved Scope
                        </span>
                      )}
                      {item.status === 'conflicting' && (
                        <span className="inline-flex items-center gap-1 font-medium text-[#B91C1C]">
                          <AlertTriangle className="w-3.5 h-3.5" />
                          Conflicting
                        </span>
                      )}
                      {item.status === 'proposed' && (
                        <span className="inline-flex items-center gap-1 font-medium text-[#4C1D95]">
                          <Sparkles className="w-3.5 h-3.5" />
                          Proposed Scope Addition
                        </span>
                      )}
                      {item.status === 'duplicate' && (
                        <span className="inline-flex items-center gap-1 font-medium text-[#B45309]">
                          <AlertTriangle className="w-3.5 h-3.5" />
                          Duplicate Candidate
                        </span>
                      )}
                      {item.status === 'rejected' && (
                        <span className="inline-flex items-center gap-1 font-medium text-[#64748B]">
                          <X className="w-3.5 h-3.5" />
                          Rejected
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0 self-start">
                    {item.sourceQuote && (
                      <button
                        type="button"
                        onClick={() => {
                          setShowOriginalDrawer(true);
                          setHighlightedQuote(item.sourceQuote);
                        }}
                        className="text-xs font-medium text-[#4C1D95] hover:underline underline-offset-4 whitespace-nowrap cursor-pointer"
                      >
                        Trace in original text
                      </button>
                    )}
                    <button
                      type="button"
                      disabled={busyReqId === item.id}
                      onClick={() => {
                        setEditingReqId(item.id);
                        setEditReqTitle(item.title);
                        setEditReqDesc(item.description);
                        setEditReqStatus(item.status);
                        setEditReqCategory(item.category);
                      }}
                      title="Edit requirement"
                      className="p-1.5 text-[#64748B] hover:text-[#0F172A] border border-[#E6E2EE] rounded-lg cursor-pointer"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      disabled={busyReqId === item.id}
                      onClick={async () => {
                        setBusyReqId(item.id);
                        try {
                          await onDeleteRequirement(project.id, item.id);
                        } finally {
                          setBusyReqId(null);
                        }
                      }}
                      title="Delete requirement"
                      className="p-1.5 text-[#94A3B8] hover:text-[#B91C1C] border border-[#E6E2EE] rounded-lg cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                {editingReqId === item.id && (
                  <div className="rounded-xl bg-[#FAF9FC] border border-[#E6E2EE] p-4 space-y-2.5">
                    <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
                      <input
                        type="text"
                        maxLength={240}
                        value={editReqTitle}
                        onChange={(e) => setEditReqTitle(e.target.value)}
                        className="sm:col-span-6 rounded-lg border border-[#E6E2EE] bg-white px-3 py-1.5 text-xs text-[#0F172A] focus:border-[#4C1D95] focus:outline-none"
                      />
                      <select
                        value={editReqStatus}
                        onChange={(e) =>
                          setEditReqStatus(e.target.value as RequirementStatus)
                        }
                        className="sm:col-span-3 rounded-lg border border-[#E6E2EE] bg-white px-2.5 py-1.5 text-xs font-medium text-[#0F172A] focus:border-[#4C1D95] focus:outline-none"
                      >
                        <option value="confirmed">Confirmed</option>
                        <option value="approved">Approved</option>
                        <option value="proposed">Proposed</option>
                        <option value="unclear">Unclear</option>
                        <option value="missing">Missing</option>
                        <option value="conflicting">Conflicting</option>
                        <option value="duplicate">Duplicate</option>
                        <option value="rejected">Rejected</option>
                      </select>
                      <input
                        type="text"
                        maxLength={100}
                        value={editReqCategory}
                        onChange={(e) => setEditReqCategory(e.target.value)}
                        className="sm:col-span-3 rounded-lg border border-[#E6E2EE] bg-white px-3 py-1.5 text-xs text-[#0F172A] focus:border-[#4C1D95] focus:outline-none"
                      />
                    </div>
                    <textarea
                      rows={2}
                      maxLength={2000}
                      value={editReqDesc}
                      onChange={(e) => setEditReqDesc(e.target.value)}
                      className="w-full rounded-lg border border-[#E6E2EE] bg-white px-3 py-2 text-xs text-[#334155] focus:border-[#4C1D95] focus:outline-none"
                    />
                    <div className="flex items-center justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => setEditingReqId(null)}
                        className="px-3 py-1 text-xs text-[#475569] hover:text-[#0F172A] cursor-pointer"
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        disabled={
                          busyReqId === item.id ||
                          !editReqTitle.trim() ||
                          !editReqDesc.trim()
                        }
                        onClick={async () => {
                          setBusyReqId(item.id);
                          try {
                            await onUpdateRequirement(project.id, item.id, {
                              title: editReqTitle.trim(),
                              description: editReqDesc.trim(),
                              status: editReqStatus,
                              category: editReqCategory.trim() || 'General',
                            });
                            setEditingReqId(null);
                          } finally {
                            setBusyReqId(null);
                          }
                        }}
                        className="inline-flex items-center gap-1 px-3 py-1 text-xs font-semibold text-white bg-[#4C1D95] hover:bg-[#3B0764] disabled:opacity-50 rounded-lg cursor-pointer"
                      >
                        <Save className="w-3 h-3" />
                        Save
                      </button>
                    </div>
                  </div>
                )}

                {/* Confirmed details */}
                {item.status === 'confirmed' && (
                  <>
                    <p className="text-sm text-[#334155] leading-relaxed">
                      {item.description}
                    </p>
                    {item.sourceQuote && (
                      <div className="rounded-lg bg-[#F0FDF4]/70 border border-[#DCFCE7] px-3.5 py-2.5 text-xs text-[#166534]">
                        <span className="font-semibold">Original evidence: </span>
                        <span className="font-mono">&ldquo;{item.sourceQuote}&rdquo;</span>
                      </div>
                    )}
                  </>
                )}

                {/* Unclear details */}
                {item.status === 'unclear' && (
                  <div className="space-y-2.5 text-sm">
                    {item.reason && (
                      <p className="text-[#334155] leading-relaxed">
                        <span className="font-semibold text-[#0F172A]">
                          Why it is unclear:{' '}
                        </span>
                        {item.reason}
                      </p>
                    )}
                    {item.whatNeedsClarification && (
                      <p className="text-[#475569] leading-relaxed">
                        <span className="font-semibold text-[#0F172A]">
                          Needs clarification:{' '}
                        </span>
                        {item.whatNeedsClarification}
                      </p>
                    )}
                    {item.sourceQuote ? (
                      <div className="rounded-lg bg-[#FFFBEB] border border-[#FDE68A] px-3.5 py-2.5 text-xs text-[#92400E]">
                        <span className="font-semibold">Supporting phrase: </span>
                        <span className="font-mono">&ldquo;{item.sourceQuote}&rdquo;</span>
                      </div>
                    ) : (
                      <p className="text-xs text-[#64748B]">
                        No verbatim quote matched in the original request; confirm directly with the client.
                      </p>
                    )}
                    {item.clarificationQuestion && (
                      <div className="text-xs text-[#334155] pt-1">
                        <span className="font-semibold text-[#4C1D95]">
                          Suggested client question:{' '}
                        </span>
                        {item.clarificationQuestion}
                      </div>
                    )}
                  </div>
                )}

                {/* Missing Information details (STRICTLY NO QUOTATION) */}
                {item.status === 'missing' && (
                  <div className="space-y-2 text-sm">
                    <p className="text-[#334155] leading-relaxed">
                      <span className="font-semibold text-[#0F172A]">
                        Why it matters:{' '}
                      </span>
                      {item.reason || item.description}
                    </p>
                    {item.clarificationQuestion && (
                      <p className="text-xs text-[#334155]">
                        <span className="font-semibold text-[#4C1D95]">
                          Recommended clarification question:{' '}
                        </span>
                        {item.clarificationQuestion}
                      </p>
                    )}
                  </div>
                )}

                {/* Other Phase 3 statuses (approved / proposed / conflicting / duplicate / rejected) */}
                {(item.status === 'approved' ||
                  item.status === 'proposed' ||
                  item.status === 'conflicting' ||
                  item.status === 'duplicate' ||
                  item.status === 'rejected') && (
                  <div className="space-y-2 text-sm">
                    <p className="text-[#334155] leading-relaxed">
                      {item.description}
                    </p>
                    {item.reason && (
                      <p className="text-xs text-[#475569]">
                        <span className="font-semibold text-[#0F172A]">Notes: </span>
                        {item.reason}
                      </p>
                    )}
                    {item.sourceQuote && (
                      <div className="rounded-lg bg-[#FAF9FC] border border-[#E6E2EE] px-3.5 py-2.5 text-xs text-[#334155]">
                        <span className="font-semibold">Source evidence: </span>
                        <span className="font-mono">&ldquo;{item.sourceQuote}&rdquo;</span>
                      </div>
                    )}
                  </div>
                )}

                {onRequirementDecision &&
                  onGenerateCriteria &&
                  onUpdateCriterion &&
                  onLoadRequirementHistory && (
                    <RequirementIntelExtras
                      requirement={item}
                      criteria={criteriaByReqId.get(item.id) ?? []}
                      busy={busyReqId === item.id}
                      onDecision={(reqId, action, reason) =>
                        onRequirementDecision(project.id, reqId, action, reason)
                      }
                      onGenerateCriteria={(reqId, force) =>
                        onGenerateCriteria(project.id, reqId, force)
                      }
                      onUpdateCriterion={(critId, updates) =>
                        onUpdateCriterion(project.id, critId, updates)
                      }
                      onLoadHistory={(reqId) =>
                        onLoadRequirementHistory(project.id, reqId)
                      }
                    />
                  )}
              </motion.div>
            ))
          )}
        </div>
      </div>
      )}

      {intelSection === 'conflicts_duplicates' && (
        <ConflictsAndDuplicatesPanel
          requirements={project.requirements}
          conflicts={intelligence?.conflicts ?? []}
          duplicates={intelligence?.duplicates ?? []}
          onResolveConflict={async (conflictId, payload) => {
            if (onResolveConflict) {
              await onResolveConflict(project.id, conflictId, payload);
            }
          }}
          onResolveDuplicate={async (duplicateId, payload) => {
            if (onResolveDuplicate) {
              await onResolveDuplicate(project.id, duplicateId, payload);
            }
          }}
        />
      )}

      {intelSection === 'dependencies' && (
        <DependencyGraphPanel
          requirements={project.requirements}
          dependencies={intelligence?.dependencies ?? []}
          onUpdateDependencyApproval={async (dependencyId, approvalStatus) => {
            if (onUpdateDependencyApproval) {
              await onUpdateDependencyApproval(
                project.id,
                dependencyId,
                approvalStatus
              );
            }
          }}
        />
      )}

      {intelSection === 'scope_changes' && (
        <ScopeChangePanel
          reports={intelligence?.scopeChanges ?? []}
          onAnalyzeScopeChange={async (requestText, force) => {
            if (onAnalyzeScopeChange) {
              await onAnalyzeScopeChange(project.id, requestText, force);
            }
          }}
          onDecideScopeChange={async (reportId, payload) => {
            if (onDecideScopeChange) {
              await onDecideScopeChange(project.id, reportId, payload);
            }
          }}
        />
      )}

      {/* Feature 2: Requirement Dependency Detection */}
      {project.dependencies.length > 0 && (
        <section className="rounded-2xl bg-white border border-[#E6E2EE] overflow-hidden">
          <div className="px-5 py-4 border-b border-[#E6E2EE] flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
            <div className="flex items-center gap-2">
              <GitBranch className="w-4 h-4 text-[#4C1D95]" />
              <h2 className="text-base font-semibold text-[#0F172A]">
                Related Decisions to Clarify
              </h2>
            </div>
            <span className="text-xs font-medium text-[#64748B]">
              AI Suggestions · Not confirmed client requirements
            </span>
          </div>

          <div className="divide-y divide-[#E6E2EE]">
            {project.dependencies.map((dep) => (
              <div key={dep.id} className="p-5 space-y-1.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-sm font-semibold text-[#0F172A]">
                    {dep.decision}
                  </h3>
                  <span className="text-xs text-[#64748B]">
                    Triggered by: <strong className="font-medium text-[#334155]">{dep.relatedRequirement}</strong>
                  </span>
                </div>
                <p className="text-sm text-[#475569] leading-relaxed">
                  {dep.reason}
                </p>
              </div>
            ))}
          </div>
        </section>
      )}
      {/* Linked Meeting Requirement Gaps */}
      {projectGaps.length > 0 && (
        <section className="rounded-2xl bg-white border border-[#E6E2EE] overflow-hidden">
          <div className="px-5 py-4 border-b border-[#E6E2EE] flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
            <div>
              <h2 className="text-base font-semibold text-[#0F172A]">
                Meeting Requirement Gaps ({projectGaps.length})
              </h2>
              <p className="text-xs text-[#64748B]">
                Gaps detected across meetings linked to this project.
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigateView('meetings')}
              className="text-xs font-semibold text-[#4C1D95] hover:underline cursor-pointer self-start sm:self-auto"
            >
              Manage in Meeting Intelligence →
            </button>
          </div>
          <div className="divide-y divide-[#E6E2EE]">
            {projectGaps.slice(0, 8).map((gap) => (
              <div key={gap.id} className="p-4 space-y-1">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-sm font-semibold text-[#0F172A]">
                    {gap.title}
                  </span>
                  <span className="text-xs text-[#64748B] capitalize">
                    {gap.severity} · {gap.status} · {gap.meetingTitle}
                  </span>
                </div>
                <p className="text-xs text-[#475569] leading-relaxed">
                  {gap.description}
                </p>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
