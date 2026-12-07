import { useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  CheckCircle2,
  AlertTriangle,
  HelpCircle,
  ShieldAlert,
  Clock,
  User,
  FileText,
  Eye,
  EyeOff,
  GitBranch,
  Plus,
  Trash2,
  Copy,
  Edit3,
  Save,
  X,
  Circle,
  Loader2,
  RefreshCw,
  CheckSquare,
  History,
  ListChecks,
} from 'lucide-react';
import type {
  ClarificationPriority,
  ProjectSummaryRecord,
  ReadinessStatus,
} from '../types/briefready.ts';
import type {
  IngestMeetingPayload,
  MeetingAnalysisStageId,
  MeetingClarificationQuestionRecord,
  MeetingDetailRecord,
  MeetingRequirementClassification,
  MeetingSourceType,
  MeetingSummaryRecord,
  RequirementGapType,
} from '../types/meetings.ts';
import { MeetingUploadForm } from './MeetingUploadForm.tsx';

interface MeetingIntelligencePageProps {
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
  onUploadAndAnalyze: (input: {
    file: File;
    projectName: string;
    meetingTitle: string;
    meetingDate: string;
    projectId: number | null;
    consentConfirmed: boolean;
    sourceType?: MeetingSourceType;
  }) => Promise<void>;
  onIngestAndAnalyze: (payload: IngestMeetingPayload) => Promise<void>;
  onReanalyzeMeeting: (meetingId: number) => Promise<void>;
  onSelectMeeting: (meetingId: number) => Promise<void>;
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
}

const MEETING_STAGES: Array<{ id: MeetingAnalysisStageId; label: string }> = [
  { id: 'loading_transcript', label: 'Loading transcript and project brief' },
  { id: 'analyzing_meeting', label: 'Analyzing meeting conversation with Groq' },
  { id: 'verifying_evidence', label: 'Verifying transcript quotations' },
  { id: 'detecting_gaps', label: 'Comparing against existing project brief' },
  { id: 'saving_report', label: 'Saving meeting intelligence report' },
];

type ReqTabId =
  | MeetingRequirementClassification
  | 'action_items';

const REQ_TABS: Array<{
  id: ReqTabId;
  label: string;
  activeColor: string;
}> = [
  { id: 'confirmed', label: 'Confirmed', activeColor: 'text-[#15803D]' },
  {
    id: 'discussed_not_finalized',
    label: 'Not Finalized',
    activeColor: 'text-[#B45309]',
  },
  { id: 'missing', label: 'Missing', activeColor: 'text-[#B91C1C]' },
  { id: 'unclear', label: 'Unclear', activeColor: 'text-[#B45309]' },
  { id: 'conflicting', label: 'Conflicting', activeColor: 'text-[#B91C1C]' },
  { id: 'action_items', label: 'Action Items', activeColor: 'text-[#4C1D95]' },
];

const GAP_TYPE_LABELS: Record<RequirementGapType, string> = {
  conflict_with_brief: 'Conflict with Brief',
  new_from_meeting: 'New from Meeting',
  existing_not_discussed: 'Existing Not Discussed',
  unresolved_existing: 'Unresolved Existing',
  decision_needed: 'Decision Needed',
  dependency_gap: 'Dependent Decision',
};

const READINESS_STYLES: Record<
  ReadinessStatus,
  { label: string; box: string; text: string }
> = {
  ready_for_planning: {
    label: 'Ready for planning',
    box: 'bg-[#F0FDF4] border-[#BBF7D0]',
    text: 'text-[#15803D]',
  },
  needs_clarification: {
    label: 'Needs clarification',
    box: 'bg-[#FFFBEB] border-[#FDE68A]',
    text: 'text-[#B45309]',
  },
  critical_decisions_pending: {
    label: 'Critical decisions pending',
    box: 'bg-[#FEF2F2] border-[#FECACA]',
    text: 'text-[#B91C1C]',
  },
};

function highlightInTranscript(text: string, quote: string | null) {
  if (!quote) return text;
  const idx = text.toLowerCase().indexOf(quote.toLowerCase());
  if (idx === -1) return text;
  return (
    <>
      {text.slice(0, idx)}
      <mark className="bg-[#EDE9FE] text-[#3B0764] px-1 rounded font-medium">
        {text.slice(idx, idx + quote.length)}
      </mark>
      {text.slice(idx + quote.length)}
    </>
  );
}

export function MeetingIntelligencePage({
  projects,
  activeProjectId,
  meetings,
  activeMeeting,
  loadingMeetings,
  loadingMeetingDetail,
  uploading,
  analyzing,
  activeStage,
  completedStages,
  errorMessage,
  groqConfigured,
  onUploadAndAnalyze,
  onIngestAndAnalyze,
  onReanalyzeMeeting,
  onSelectMeeting,
  onRequestDeleteMeeting,
  onUpdateQuestion,
  onDeleteQuestion,
  onApplyUpdatesToBrief,
  onNotify,
  onOpenProjectBrief,
}: MeetingIntelligencePageProps) {
  const [showUploadForm, setShowUploadForm] = useState(false);
  const [reqTab, setReqTab] = useState<ReqTabId>('confirmed');
  const [categoryFilter, setCategoryFilter] = useState('All');
  const [gapTypeFilter, setGapTypeFilter] = useState<'all' | RequirementGapType>('all');
  const [gapSeverityFilter, setGapSeverityFilter] = useState<
    'all' | ClarificationPriority
  >('all');
  const [questionPriorityFilter, setQuestionPriorityFilter] = useState<
    'all' | ClarificationPriority
  >('all');
  const [questionStatusFilter, setQuestionStatusFilter] = useState<
    'all' | 'pending' | 'resolved'
  >('all');

  const [showTranscriptDrawer, setShowTranscriptDrawer] = useState(false);
  const [highlightedQuote, setHighlightedQuote] = useState<string | null>(null);

  // Question editing states
  const [editingQId, setEditingQId] = useState<number | null>(null);
  const [editingQText, setEditingQText] = useState('');
  const [answerDrafts, setAnswerDrafts] = useState<Record<number, string>>({});
  const [busyQuestionId, setBusyQuestionId] = useState<number | null>(null);

  // Human-approved brief update selection state
  const [targetProjectId, setTargetProjectId] = useState<string>('');
  const [selectedReqIds, setSelectedReqIds] = useState<number[]>([]);
  const [selectedGapIds, setSelectedGapIds] = useState<number[]>([]);
  const [selectedQIds, setSelectedQIds] = useState<number[]>([]);
  const [applyingUpdates, setApplyingUpdates] = useState(false);

  const effectiveTargetProjectId =
    targetProjectId ||
    (activeMeeting?.projectId ? String(activeMeeting.projectId) : '') ||
    (activeProjectId ? String(activeProjectId) : '') ||
    (projects[0] ? String(projects[0].id) : '');

  const reqCounts = useMemo(() => {
    const list = activeMeeting?.requirements ?? [];
    return {
      confirmed: list.filter((r) => r.classification === 'confirmed').length,
      discussed_not_finalized: list.filter(
        (r) => r.classification === 'discussed_not_finalized'
      ).length,
      missing: list.filter((r) => r.classification === 'missing').length,
      unclear: list.filter((r) => r.classification === 'unclear').length,
      conflicting: list.filter((r) => r.classification === 'conflicting').length,
      action_items: activeMeeting?.actionItems.length ?? 0,
    };
  }, [activeMeeting]);

  const categoriesForReqTab = useMemo(() => {
    if (reqTab === 'action_items') return ['All'];
    const items = (activeMeeting?.requirements ?? []).filter(
      (r) => r.classification === reqTab
    );
    const cats = Array.from(new Set(items.map((i) => i.category).filter(Boolean)));
    return ['All', ...cats];
  }, [activeMeeting, reqTab]);

  const visibleRequirements = useMemo(() => {
    if (reqTab === 'action_items') return [];
    const items = (activeMeeting?.requirements ?? []).filter(
      (r) => r.classification === reqTab
    );
    if (categoryFilter === 'All') return items;
    return items.filter((i) => i.category === categoryFilter);
  }, [activeMeeting, reqTab, categoryFilter]);

  const visibleGaps = useMemo(() => {
    return (activeMeeting?.gaps ?? []).filter((g) => {
      if (gapTypeFilter !== 'all' && g.gapType !== gapTypeFilter) return false;
      if (gapSeverityFilter !== 'all' && g.severity !== gapSeverityFilter)
        return false;
      return true;
    });
  }, [activeMeeting, gapTypeFilter, gapSeverityFilter]);

  const visibleQuestions = useMemo(() => {
    return (activeMeeting?.questions ?? []).filter((q) => {
      if (
        questionPriorityFilter !== 'all' &&
        q.priority !== questionPriorityFilter
      )
        return false;
      if (questionStatusFilter !== 'all' && q.status !== questionStatusFilter)
        return false;
      return true;
    });
  }, [activeMeeting, questionPriorityFilter, questionStatusFilter]);

  const toggleId = (list: number[], id: number) =>
    list.includes(id) ? list.filter((item) => item !== id) : [...list, id];

  const handleCopyAllPendingQuestions = async () => {
    if (!activeMeeting) return;
    const pending = activeMeeting.questions.filter((q) => q.status === 'pending');
    if (pending.length === 0) {
      onNotify('No pending questions to copy.', 'info');
      return;
    }
    const text = [
      `Follow-up questions from "${activeMeeting.title}" (${activeMeeting.meetingDate}):`,
      '',
      ...pending.map(
        (q, i) => `${i + 1}. [${q.priority.toUpperCase()}] ${q.question}`
      ),
    ].join('\n');
    try {
      await navigator.clipboard.writeText(text);
      onNotify(`Copied ${pending.length} pending client questions.`, 'success');
    } catch {
      onNotify('Unable to copy to clipboard.', 'error');
    }
  };

  const handleCopySingle = async (q: MeetingClarificationQuestionRecord) => {
    try {
      await navigator.clipboard.writeText(q.question);
      onNotify('Question copied to clipboard.', 'success');
    } catch {
      onNotify('Unable to copy to clipboard.', 'error');
    }
  };

  const handleApplyApproved = async () => {
    if (!activeMeeting) return;
    const projectIdNum = Number(effectiveTargetProjectId);
    if (!projectIdNum) {
      onNotify(
        'Select an existing BriefReady project first to apply approved updates.',
        'info'
      );
      return;
    }
    if (
      selectedReqIds.length === 0 &&
      selectedGapIds.length === 0 &&
      selectedQIds.length === 0
    ) {
      onNotify(
        'Select at least one requirement, gap, or question to apply.',
        'info'
      );
      return;
    }

    setApplyingUpdates(true);
    try {
      await onApplyUpdatesToBrief(activeMeeting.id, {
        projectId: projectIdNum,
        selectedRequirementIds: selectedReqIds,
        selectedGapIds: selectedGapIds,
        selectedQuestionIds: selectedQIds,
      });
      setSelectedReqIds([]);
      setSelectedGapIds([]);
      setSelectedQIds([]);
    } finally {
      setApplyingUpdates(false);
    }
  };

  // Live SSE Analysis Progress View
  if (analyzing) {
    return (
      <div className="max-w-2xl mx-auto py-12 px-4">
        <motion.div
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          className="rounded-2xl bg-white border border-[#E6E2EE] p-8 space-y-6"
        >
          <div className="space-y-1.5">
            <div className="flex items-center gap-2 text-sm font-semibold text-[#4C1D95]">
              <Loader2 className="w-4 h-4 animate-spin" />
              <span>Running Meeting Intelligence &amp; Gap Detection</span>
            </div>
            <p className="text-sm text-[#475569]">
              Evaluating transcript context, checking verbatim evidence, and
              comparing decisions against your BriefReady project brief.
            </p>
          </div>

          <div className="divide-y divide-[#E6E2EE] border-t border-b border-[#E6E2EE]">
            {MEETING_STAGES.map((stage, idx) => {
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

  // Show upload screen when explicitly opened or when there are no meetings yet
  if (showUploadForm || (!activeMeeting && !loadingMeetingDetail)) {
    return (
      <div className="space-y-6">
        <MeetingUploadForm
          projects={projects}
          defaultProjectId={activeProjectId}
          groqConfigured={groqConfigured}
          uploading={uploading}
          errorMessage={errorMessage}
          onSubmitUpload={async (input) => {
            await onUploadAndAnalyze(input);
            setShowUploadForm(false);
          }}
          onIngestTextAndAnalyze={async (payload) => {
            await onIngestAndAnalyze(payload);
            setShowUploadForm(false);
          }}
          onNotify={onNotify}
          onCancel={activeMeeting ? () => setShowUploadForm(false) : undefined}
        />

        {/* Meeting History Strip below upload form when prior meetings exist */}
        {meetings.length > 0 && (
          <div className="max-w-4xl mx-auto px-4 sm:px-6 pb-10">
            <section className="rounded-2xl bg-white border border-[#E6E2EE] overflow-hidden">
              <div className="px-5 py-3.5 border-b border-[#E6E2EE] flex items-center justify-between">
                <h2 className="text-sm font-semibold text-[#0F172A]">
                  Recent Meeting History
                </h2>
                <span className="text-xs font-mono text-[#64748B] tabular-nums">
                  {meetings.length} saved
                </span>
              </div>
              <div className="divide-y divide-[#E6E2EE]">
                {meetings.map((m) => (
                  <div
                    key={m.id}
                    className="px-5 py-3.5 flex items-center justify-between gap-4 hover:bg-[#FAF9FC]"
                  >
                    <button
                      type="button"
                      onClick={() => {
                        setShowUploadForm(false);
                        onSelectMeeting(m.id);
                      }}
                      className="flex-1 min-w-0 text-left cursor-pointer"
                    >
                      <div className="text-sm font-semibold text-[#0F172A] truncate">
                        {m.title}
                      </div>
                      <div className="text-xs text-[#64748B] mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 tabular-nums">
                        <span>{m.projectName}</span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono">{m.meetingDate}</span>
                        <span aria-hidden="true">·</span>
                        <span>{m.gapCount} gaps</span>
                        <span aria-hidden="true">·</span>
                        <span>{m.pendingQuestionCount} pending questions</span>
                      </div>
                    </button>
                    <button
                      type="button"
                      aria-label={`Delete meeting ${m.title}`}
                      onClick={() => onRequestDeleteMeeting(m)}
                      className="p-1.5 text-[#94A3B8] hover:text-[#B91C1C] transition-colors cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                ))}
              </div>
            </section>
          </div>
        )}
      </div>
    );
  }

  if (loadingMeetingDetail || !activeMeeting) {
    return (
      <div className="max-w-5xl mx-auto py-10 px-6 space-y-4">
        <div className="h-8 w-72 rounded-lg bg-[#EDE9FE]/60 animate-pulse" />
        <div className="h-28 rounded-xl bg-white border border-[#E6E2EE] animate-pulse" />
        <div className="h-64 rounded-2xl bg-white border border-[#E6E2EE] animate-pulse" />
      </div>
    );
  }

  const readinessMeta = activeMeeting.analysis
    ? READINESS_STYLES[activeMeeting.analysis.readinessStatus] ||
      READINESS_STYLES.needs_clarification
    : null;

  const linkedProject = activeMeeting.projectId
    ? projects.find((p) => p.id === activeMeeting.projectId) ?? null
    : null;

  const totalSelectedCount =
    selectedReqIds.length + selectedGapIds.length + selectedQIds.length;

  return (
    <div className="max-w-[1220px] mx-auto py-6 px-4 sm:px-6 space-y-6">
      {/* Top Strip: Meeting Selector (History) + Upload New Transcript CTA */}
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-3 bg-white border border-[#E6E2EE] rounded-xl px-4 py-3">
        <div className="flex items-center gap-3 min-w-0 flex-1">
          <span className="text-xs font-medium text-[#64748B] whitespace-nowrap shrink-0">
            Meeting History:
          </span>
          <select
            aria-label="Select a saved meeting analysis"
            value={String(activeMeeting.id)}
            disabled={loadingMeetings}
            onChange={(e) => {
              const nextId = Number(e.target.value);
              if (nextId) {
                setSelectedReqIds([]);
                setSelectedGapIds([]);
                setSelectedQIds([]);
                setHighlightedQuote(null);
                onSelectMeeting(nextId);
              }
            }}
            className="flex-1 max-w-md rounded-lg border border-[#E6E2EE] bg-[#FAF9FC] px-3 py-1.5 text-xs font-semibold text-[#0F172A] focus:border-[#4C1D95] focus:outline-none truncate"
          >
            {meetings.map((m) => (
              <option key={m.id} value={String(m.id)}>
                {m.meetingDate} — {m.title} ({m.projectName})
              </option>
            ))}
          </select>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setShowTranscriptDrawer((prev) => !prev)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-[#0F172A] bg-white border border-[#E6E2EE] hover:bg-[#F3F1F7] rounded-lg transition-colors whitespace-nowrap cursor-pointer"
          >
            {showTranscriptDrawer ? (
              <>
                <EyeOff className="w-3.5 h-3.5" />
                Hide Transcript
              </>
            ) : (
              <>
                <Eye className="w-3.5 h-3.5" />
                View Transcript
              </>
            )}
          </button>

          <button
            type="button"
            onClick={() => onReanalyzeMeeting(activeMeeting.id)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-[#334155] bg-white border border-[#E6E2EE] hover:bg-[#F3F1F7] rounded-lg transition-colors whitespace-nowrap cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            Re-analyze
          </button>

          <button
            type="button"
            onClick={() => {
              const summaryMatch = meetings.find(
                (m) => m.id === activeMeeting.id
              );
              if (summaryMatch) onRequestDeleteMeeting(summaryMatch);
            }}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-[#B91C1C] bg-white border border-[#FECACA] hover:bg-[#FEF2F2] rounded-lg transition-colors whitespace-nowrap cursor-pointer"
          >
            <Trash2 className="w-3.5 h-3.5" />
            Delete
          </button>

          <button
            type="button"
            onClick={() => setShowUploadForm(true)}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-white bg-[#4C1D95] hover:bg-[#3B0764] rounded-lg transition-colors whitespace-nowrap cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            Upload Transcript
          </button>
        </div>
      </div>

      {errorMessage && (
        <div
          role="alert"
          className="rounded-xl bg-[#FEF2F2] border border-[#FECACA] p-4 flex items-start gap-3 text-sm text-[#991B1B]"
        >
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-[#B91C1C]" />
          <span>{errorMessage}</span>
        </div>
      )}

      {/* Section 1: Meeting Overview & Readiness */}
      <section className="rounded-2xl bg-white border border-[#E6E2EE] p-6 space-y-5">
        <div className="flex flex-col lg:flex-row lg:items-start lg:justify-between gap-4">
          <div className="space-y-1.5 max-w-3xl">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-[#64748B] tabular-nums">
              <span>{activeMeeting.projectName}</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono">{activeMeeting.meetingDate}</span>
              <span aria-hidden="true">·</span>
              <span className="font-medium text-[#4C1D95]">
                {activeMeeting.sourceType === 'google_meet'
                  ? 'Google Meet / Drive'
                  : activeMeeting.sourceType === 'chrome_extension'
                    ? 'Chrome Extension'
                    : activeMeeting.sourceType === 'zoom'
                      ? 'Zoom'
                      : activeMeeting.sourceType === 'microsoft_teams'
                        ? 'Microsoft Teams'
                        : 'Transcript Upload'}
              </span>
              {activeMeeting.transcript && (
                <>
                  <span aria-hidden="true">·</span>
                  <span>
                    {activeMeeting.transcript.originalFilename} (
                    {activeMeeting.transcript.wordCount.toLocaleString()} words)
                  </span>
                </>
              )}
              {linkedProject && (
                <>
                  <span aria-hidden="true">·</span>
                  <button
                    type="button"
                    onClick={() => onOpenProjectBrief(linkedProject.id)}
                    className="font-medium text-[#4C1D95] hover:underline underline-offset-4 cursor-pointer"
                  >
                    Compared with: {linkedProject.title}
                  </button>
                </>
              )}
            </div>
            <h1 className="text-2xl font-bold tracking-tight text-[#0F172A]">
              {activeMeeting.title}
            </h1>
            {activeMeeting.analysis ? (
              <p className="text-sm text-[#475569] leading-relaxed">
                {activeMeeting.analysis.meetingSummary}
              </p>
            ) : (
              <p className="text-sm text-[#64748B]">
                Transcript uploaded and ready. Run Groq analysis to extract
                requirements and detect project brief gaps.
              </p>
            )}
          </div>

          {!activeMeeting.analysis && (
            <button
              type="button"
              onClick={() => onReanalyzeMeeting(activeMeeting.id)}
              className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-[#4C1D95] hover:bg-[#3B0764] rounded-xl transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Run Meeting Analysis
            </button>
          )}
        </div>

        {/* High-level Metric Strip (clean hairline grid, zero pill badges) */}
        {activeMeeting.analysis && (
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-4 pt-4 border-t border-[#E6E2EE]">
            <div>
              <div className="text-xs text-[#64748B]">Confirmed</div>
              <div className="text-xl font-bold text-[#15803D] font-mono tabular-nums mt-0.5">
                {reqCounts.confirmed}
              </div>
            </div>
            <div>
              <div className="text-xs text-[#64748B]">Not Finalized</div>
              <div className="text-xl font-bold text-[#B45309] font-mono tabular-nums mt-0.5">
                {reqCounts.discussed_not_finalized}
              </div>
            </div>
            <div>
              <div className="text-xs text-[#64748B]">Missing</div>
              <div className="text-xl font-bold text-[#B91C1C] font-mono tabular-nums mt-0.5">
                {reqCounts.missing}
              </div>
            </div>
            <div>
              <div className="text-xs text-[#64748B]">Unclear</div>
              <div className="text-xl font-bold text-[#B45309] font-mono tabular-nums mt-0.5">
                {reqCounts.unclear}
              </div>
            </div>
            <div>
              <div className="text-xs text-[#64748B]">Conflicting</div>
              <div className="text-xl font-bold text-[#B91C1C] font-mono tabular-nums mt-0.5">
                {reqCounts.conflicting}
              </div>
            </div>
            <div>
              <div className="text-xs text-[#64748B]">Detected Gaps</div>
              <div className="text-xl font-bold text-[#4C1D95] font-mono tabular-nums mt-0.5">
                {activeMeeting.gaps.length}
              </div>
            </div>
          </div>
        )}

        {/* Readiness Assessment */}
        {activeMeeting.analysis && readinessMeta && (
          <div className={`rounded-xl border p-4 ${readinessMeta.box}`}>
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="font-medium text-[#475569]">
                Readiness Assessment
              </span>
              <span aria-hidden="true" className="text-[#94A3B8]">
                ·
              </span>
              <span className={`font-semibold ${readinessMeta.text}`}>
                {readinessMeta.label}
              </span>
            </div>
            <p className="text-sm text-[#334155] mt-1 leading-relaxed">
              {activeMeeting.analysis.readinessReason}
            </p>
          </div>
        )}
      </section>

      {/* Collapsible Verbatim Transcript Viewer */}
      <AnimatePresence>
        {showTranscriptDrawer && activeMeeting.transcript && (
          <motion.section
            initial={{ opacity: 0, y: -6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: 0.16 }}
            className="rounded-xl bg-white border border-[#E6E2EE] p-5 space-y-2.5"
          >
            <div className="flex items-center justify-between gap-4">
              <div className="flex items-center gap-2 text-xs font-semibold text-[#0F172A]">
                <FileText className="w-4 h-4 text-[#4C1D95]" />
                <span>
                  Extracted Meeting Transcript (
                  {activeMeeting.transcript.originalFilename})
                </span>
              </div>
              {highlightedQuote && (
                <button
                  type="button"
                  onClick={() => setHighlightedQuote(null)}
                  className="text-xs font-medium text-[#4C1D95] hover:underline cursor-pointer"
                >
                  Clear highlight
                </button>
              )}
            </div>
            <div className="max-h-72 overflow-y-auto rounded-lg bg-[#FAF9FC] border border-[#E6E2EE] p-4 text-xs text-[#1E293B] leading-relaxed whitespace-pre-wrap font-mono">
              {highlightInTranscript(
                activeMeeting.transcript.extractedText,
                highlightedQuote
              )}
            </div>
          </motion.section>
        )}
      </AnimatePresence>

      {/* Sections 2–7: Structured Requirement Classification & Action Items */}
      {activeMeeting.analysis && (
        <section className="rounded-2xl bg-white border border-[#E6E2EE] overflow-hidden">
          <div className="px-5 py-4 border-b border-[#E6E2EE] flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
            <div
              role="tablist"
              aria-label="Meeting requirement classifications"
              className="flex items-center gap-1 p-1 bg-[#F3F1F7] rounded-lg overflow-x-auto"
            >
              {REQ_TABS.map((tab) => {
                const count = reqCounts[tab.id];
                const isActive = reqTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    aria-selected={isActive}
                    onClick={() => {
                      setReqTab(tab.id);
                      setCategoryFilter('All');
                    }}
                    className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer tabular-nums ${
                      isActive
                        ? `bg-white shadow-sm ${tab.activeColor}`
                        : 'text-[#475569] hover:text-[#0F172A]'
                    }`}
                  >
                    {tab.label} ({count})
                  </button>
                );
              })}
            </div>

            {categoriesForReqTab.length > 2 && (
              <div className="flex items-center gap-1.5 overflow-x-auto">
                <span className="text-xs text-[#64748B] shrink-0">
                  Category:
                </span>
                {categoriesForReqTab.map((cat) => (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setCategoryFilter(cat)}
                    className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      categoryFilter === cat
                        ? 'bg-[#EDE9FE] text-[#4C1D95]'
                        : 'text-[#475569] hover:bg-[#F3F1F7]'
                    }`}
                  >
                    {cat}
                  </button>
                ))}
              </div>
            )}
          </div>

          {reqTab === 'action_items' ? (
            activeMeeting.actionItems.length === 0 ? (
              <div className="p-10 text-center text-sm text-[#64748B]">
                No explicit action items were stated in this meeting transcript.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-[#E6E2EE] bg-[#FAF9FC] text-xs font-semibold text-[#475569]">
                      <th className="py-3 px-5">Action Item</th>
                      <th className="py-3 px-4">Responsible</th>
                      <th className="py-3 px-4">Deadline</th>
                      <th className="py-3 px-4">Speaker / Timestamp</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E6E2EE] text-sm">
                    {activeMeeting.actionItems.map((item) => (
                      <tr key={item.id} className="hover:bg-[#FAF9FC]/70">
                        <td className="py-3.5 px-5 align-top space-y-1">
                          <div className="font-medium text-[#0F172A]">
                            {item.task}
                          </div>
                          {item.evidenceQuote && (
                            <div className="text-xs font-mono text-[#64748B]">
                              &ldquo;{item.evidenceQuote}&rdquo;
                            </div>
                          )}
                        </td>
                        <td className="py-3.5 px-4 align-top text-xs text-[#334155] whitespace-nowrap">
                          {item.owner || (
                            <span className="text-[#94A3B8]">Unavailable</span>
                          )}
                        </td>
                        <td className="py-3.5 px-4 align-top text-xs font-mono text-[#334155] whitespace-nowrap">
                          {item.deadline || (
                            <span className="text-[#94A3B8] font-sans">
                              Not specified
                            </span>
                          )}
                        </td>
                        <td className="py-3.5 px-4 align-top text-xs text-[#64748B] whitespace-nowrap">
                          {item.speaker || 'Unavailable'} ·{' '}
                          <span className="font-mono">
                            {item.timestamp || 'Unavailable'}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )
          ) : visibleRequirements.length === 0 ? (
            <div className="p-10 text-center text-sm text-[#64748B]">
              No items classified under this tab for the selected filter.
            </div>
          ) : (
            <div className="divide-y divide-[#E6E2EE]">
              {visibleRequirements.map((req) => {
                const isSelected = selectedReqIds.includes(req.id);
                return (
                  <div
                    key={req.id}
                    className="p-5 hover:bg-[#FAF9FC]/60 transition-colors space-y-3"
                  >
                    <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3">
                      <div className="flex items-start gap-3">
                        <input
                          type="checkbox"
                          checked={isSelected}
                          aria-label={`Select "${req.title}" for brief update`}
                          onChange={() =>
                            setSelectedReqIds((prev) => toggleId(prev, req.id))
                          }
                          className="mt-1 w-4 h-4 accent-[#4C1D95] rounded cursor-pointer shrink-0"
                        />
                        <div className="space-y-1">
                          <h3 className="text-base font-semibold text-[#0F172A]">
                            {req.title}
                          </h3>
                          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-[#64748B]">
                            <span>{req.category}</span>
                            <span aria-hidden="true">·</span>
                            <span className="capitalize">
                              Confidence: {req.confidence}
                            </span>
                            <span aria-hidden="true">·</span>
                            <span className="inline-flex items-center gap-1">
                              <User className="w-3 h-3" />
                              Speaker: {req.speaker || 'Unavailable'}
                            </span>
                            <span aria-hidden="true">·</span>
                            <span className="inline-flex items-center gap-1 font-mono">
                              <Clock className="w-3 h-3" />
                              {req.timestamp || 'Unavailable'}
                            </span>
                            {req.isAiSuggestion && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span className="font-medium text-[#4C1D95]">
                                  AI Suggestion (Not a confirmed client decision)
                                </span>
                              </>
                            )}
                          </div>
                        </div>
                      </div>

                      {req.evidenceQuote && (
                        <button
                          type="button"
                          onClick={() => {
                            setShowTranscriptDrawer(true);
                            setHighlightedQuote(req.evidenceQuote);
                          }}
                          className="text-xs font-medium text-[#4C1D95] hover:underline underline-offset-4 whitespace-nowrap shrink-0 cursor-pointer self-start"
                        >
                          Trace in transcript
                        </button>
                      )}
                    </div>

                    <p className="text-sm text-[#334155] leading-relaxed pl-7">
                      {req.description}
                    </p>

                    {req.conflictDetail && (
                      <div className="ml-7 rounded-lg bg-[#FEF2F2] border border-[#FECACA] px-3.5 py-2.5 text-xs text-[#991B1B]">
                        <span className="font-semibold">Contradiction: </span>
                        {req.conflictDetail}
                      </div>
                    )}

                    {req.classification === 'missing' ? (
                      <div className="ml-7 text-xs text-[#B91C1C] flex items-center gap-1.5">
                        <HelpCircle className="w-3.5 h-3.5 shrink-0" />
                        <span>
                          Not discussed during the meeting (no transcript
                          quotation exists).
                        </span>
                      </div>
                    ) : req.evidenceQuote ? (
                      <div className="ml-7 rounded-lg bg-[#FAF9FC] border border-[#E6E2EE] px-3.5 py-2.5 text-xs text-[#334155]">
                        <span className="font-semibold text-[#0F172A]">
                          Transcript quote:{' '}
                        </span>
                        <span className="font-mono">
                          &ldquo;{req.evidenceQuote}&rdquo;
                        </span>
                      </div>
                    ) : (
                      <div className="ml-7 text-xs text-[#64748B]">
                        No verbatim quote matched; verify against the original
                        transcript before approving.
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </section>
      )}

      {/* Section 8: Requirement Gap Report & Dependencies */}
      {activeMeeting.analysis && (
        <section className="rounded-2xl bg-white border border-[#E6E2EE] overflow-hidden">
          <div className="px-5 py-4 border-b border-[#E6E2EE] flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold text-[#0F172A]">
                Requirement Gap Report
              </h2>
              <p className="text-xs text-[#64748B] mt-0.5">
                {linkedProject
                  ? `Semantic comparison between "${activeMeeting.title}" and BriefReady project "${linkedProject.title}".`
                  : 'Key scope gaps, undecided items, and dependent decisions detected from this meeting.'}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <select
                aria-label="Filter gaps by type"
                value={gapTypeFilter}
                onChange={(e) =>
                  setGapTypeFilter(e.target.value as 'all' | RequirementGapType)
                }
                className="rounded-lg border border-[#E6E2EE] bg-[#FAF9FC] px-2.5 py-1.5 text-xs font-medium text-[#334155] focus:border-[#4C1D95] focus:outline-none"
              >
                <option value="all">All Gap Types</option>
                {Object.entries(GAP_TYPE_LABELS).map(([k, label]) => (
                  <option key={k} value={k}>
                    {label}
                  </option>
                ))}
              </select>

              <select
                aria-label="Filter gaps by priority"
                value={gapSeverityFilter}
                onChange={(e) =>
                  setGapSeverityFilter(
                    e.target.value as 'all' | ClarificationPriority
                  )
                }
                className="rounded-lg border border-[#E6E2EE] bg-[#FAF9FC] px-2.5 py-1.5 text-xs font-medium text-[#334155] focus:border-[#4C1D95] focus:outline-none"
              >
                <option value="all">All Priorities</option>
                <option value="critical">Critical</option>
                <option value="important">Important</option>
                <option value="optional">Optional</option>
              </select>
            </div>
          </div>

          {visibleGaps.length === 0 ? (
            <div className="p-8 text-center text-sm text-[#64748B]">
              No requirement gaps match the selected filters.
            </div>
          ) : (
            <div className="divide-y divide-[#E6E2EE]">
              {visibleGaps.map((gap) => {
                const selected = selectedGapIds.includes(gap.id);
                const severityClass =
                  gap.severity === 'critical'
                    ? 'text-[#B91C1C]'
                    : gap.severity === 'important'
                      ? 'text-[#B45309]'
                      : 'text-[#475569]';
                return (
                  <div key={gap.id} className="p-5 space-y-2.5">
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-start gap-3">
                        <input
                          type="checkbox"
                          checked={selected}
                          disabled={gap.status === 'applied'}
                          aria-label={`Select gap "${gap.title}" to add to brief`}
                          onChange={() =>
                            setSelectedGapIds((prev) => toggleId(prev, gap.id))
                          }
                          className="mt-1 w-4 h-4 accent-[#4C1D95] rounded cursor-pointer disabled:opacity-40 shrink-0"
                        />
                        <div className="space-y-1">
                          <h3 className="text-sm font-semibold text-[#0F172A]">
                            {gap.title}
                          </h3>
                          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-xs text-[#64748B]">
                            <span className="font-medium text-[#4C1D95]">
                              {GAP_TYPE_LABELS[gap.gapType] || gap.gapType}
                            </span>
                            <span aria-hidden="true">·</span>
                            <span
                              className={`font-semibold capitalize ${severityClass}`}
                            >
                              {gap.severity}
                            </span>
                            <span aria-hidden="true">·</span>
                            <span className="capitalize">
                              {gap.status === 'applied'
                                ? 'Applied to brief'
                                : 'Open'}
                            </span>
                          </div>
                        </div>
                      </div>
                    </div>

                    <p className="text-sm text-[#334155] leading-relaxed pl-7">
                      {gap.description}
                    </p>

                    <div className="pl-7 grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                      {gap.existingBriefReference && (
                        <div className="rounded-lg bg-[#FAF9FC] border border-[#E6E2EE] p-3">
                          <span className="font-semibold text-[#0F172A] block mb-0.5">
                            Existing Brief Reference
                          </span>
                          <span className="text-[#475569]">
                            {gap.existingBriefReference}
                          </span>
                        </div>
                      )}
                      {gap.meetingEvidence && (
                        <div className="rounded-lg bg-[#FAF9FC] border border-[#E6E2EE] p-3">
                          <span className="font-semibold text-[#0F172A] block mb-0.5">
                            Meeting Evidence
                          </span>
                          <span className="font-mono text-[#334155]">
                            &ldquo;{gap.meetingEvidence}&rdquo;
                          </span>
                        </div>
                      )}
                    </div>

                    <div className="pl-7 text-xs text-[#334155]">
                      <span className="font-semibold text-[#4C1D95]">
                        Recommended action:{' '}
                      </span>
                      {gap.recommendedAction}
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* Requirement Dependencies */}
          {activeMeeting.analysis.requirementDependencies.length > 0 && (
            <div className="border-t border-[#E6E2EE] bg-[#FAF9FC] p-5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs font-semibold text-[#0F172A]">
                  <GitBranch className="w-4 h-4 text-[#4C1D95]" />
                  <span>Related Decisions to Clarify (Dependencies)</span>
                </div>
                <span className="text-xs text-[#64748B]">
                  AI Suggestions · Not confirmed client requirements
                </span>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {activeMeeting.analysis.requirementDependencies.map((dep) => (
                  <div
                    key={dep.id}
                    className="rounded-xl bg-white border border-[#E6E2EE] p-4 space-y-1"
                  >
                    <div className="text-sm font-semibold text-[#0F172A]">
                      {dep.decision}
                    </div>
                    <div className="text-xs text-[#64748B]">
                      Triggered by: {dep.relatedRequirement}
                    </div>
                    <p className="text-xs text-[#475569] leading-relaxed pt-1">
                      {dep.reason}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          )}
        </section>
      )}

      {/* Section 9: Suggested Client Clarification Questions */}
      {activeMeeting.analysis && (
        <section className="rounded-2xl bg-white border border-[#E6E2EE] overflow-hidden">
          <div className="px-5 py-4 border-b border-[#E6E2EE] flex flex-col md:flex-row md:items-center md:justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold text-[#0F172A]">
                Suggested Client Questions
              </h2>
              <p className="text-xs text-[#64748B] mt-0.5">
                Edit, delete, copy, or mark questions resolved as your client
                confirms open decisions.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <select
                aria-label="Filter questions by priority"
                value={questionPriorityFilter}
                onChange={(e) =>
                  setQuestionPriorityFilter(
                    e.target.value as 'all' | ClarificationPriority
                  )
                }
                className="rounded-lg border border-[#E6E2EE] bg-[#FAF9FC] px-2.5 py-1.5 text-xs font-medium text-[#334155]"
              >
                <option value="all">All Priorities</option>
                <option value="critical">Critical</option>
                <option value="important">Important</option>
                <option value="optional">Optional</option>
              </select>

              <select
                aria-label="Filter questions by status"
                value={questionStatusFilter}
                onChange={(e) =>
                  setQuestionStatusFilter(
                    e.target.value as 'all' | 'pending' | 'resolved'
                  )
                }
                className="rounded-lg border border-[#E6E2EE] bg-[#FAF9FC] px-2.5 py-1.5 text-xs font-medium text-[#334155]"
              >
                <option value="all">All Statuses</option>
                <option value="pending">Pending</option>
                <option value="resolved">Resolved</option>
              </select>

              <button
                type="button"
                onClick={handleCopyAllPendingQuestions}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-[#0F172A] bg-white border border-[#E6E2EE] hover:bg-[#F3F1F7] rounded-lg transition-colors whitespace-nowrap cursor-pointer"
              >
                <Copy className="w-3.5 h-3.5" />
                Copy Pending
              </button>
            </div>
          </div>

          {visibleQuestions.length === 0 ? (
            <div className="p-8 text-center text-sm text-[#64748B]">
              No clarification questions match the current filters.
            </div>
          ) : (
            <div className="divide-y divide-[#E6E2EE]">
              {visibleQuestions.map((q) => {
                const isEditing = editingQId === q.id;
                const isSelected = selectedQIds.includes(q.id);
                const priorityClass =
                  q.priority === 'critical'
                    ? 'text-[#B91C1C]'
                    : q.priority === 'important'
                      ? 'text-[#B45309]'
                      : 'text-[#64748B]';
                return (
                  <div
                    key={q.id}
                    className={`p-5 space-y-2.5 ${
                      q.status === 'resolved' ? 'bg-[#FAF9FC]/70' : 'bg-white'
                    }`}
                  >
                    <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3">
                      <div className="flex items-start gap-3 flex-1">
                        <input
                          type="checkbox"
                          checked={isSelected}
                          aria-label={`Select question "${q.question}" to add to brief`}
                          onChange={() =>
                            setSelectedQIds((prev) => toggleId(prev, q.id))
                          }
                          className="mt-1 w-4 h-4 accent-[#4C1D95] rounded cursor-pointer shrink-0"
                        />
                        <div className="flex-1 space-y-1">
                          {isEditing ? (
                            <div className="space-y-2">
                              <textarea
                                rows={2}
                                value={editingQText}
                                onChange={(e) => setEditingQText(e.target.value)}
                                className="w-full rounded-lg border border-[#4C1D95] px-3 py-2 text-sm text-[#0F172A] focus:outline-none"
                              />
                              <div className="flex items-center gap-2">
                                <button
                                  type="button"
                                  disabled={busyQuestionId === q.id}
                                  onClick={async () => {
                                    if (!editingQText.trim()) return;
                                    setBusyQuestionId(q.id);
                                    try {
                                      await onUpdateQuestion(
                                        activeMeeting.id,
                                        q.id,
                                        { question: editingQText.trim() }
                                      );
                                      setEditingQId(null);
                                    } finally {
                                      setBusyQuestionId(null);
                                    }
                                  }}
                                  className="inline-flex items-center gap-1 px-3 py-1 text-xs font-semibold text-white bg-[#4C1D95] rounded-md cursor-pointer"
                                >
                                  <Save className="w-3 h-3" />
                                  Save
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setEditingQId(null)}
                                  className="inline-flex items-center gap-1 px-2 py-1 text-xs text-[#475569] cursor-pointer"
                                >
                                  <X className="w-3 h-3" />
                                  Cancel
                                </button>
                              </div>
                            </div>
                          ) : (
                            <h3
                              className={`text-sm font-semibold ${
                                q.status === 'resolved'
                                  ? 'line-through text-[#64748B]'
                                  : 'text-[#0F172A]'
                              }`}
                            >
                              {q.question}
                            </h3>
                          )}

                          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-xs text-[#64748B]">
                            <span
                              className={`font-semibold capitalize ${priorityClass}`}
                            >
                              {q.priority}
                            </span>
                            <span aria-hidden="true">·</span>
                            <span>Related: {q.relatedRequirement}</span>
                            <span aria-hidden="true">·</span>
                            <span className="capitalize">
                              Status: {q.status}
                            </span>
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0 pl-7 sm:pl-0">
                        {!isEditing && (
                          <button
                            type="button"
                            onClick={() => {
                              setEditingQId(q.id);
                              setEditingQText(q.question);
                            }}
                            className="p-1.5 text-[#475569] hover:text-[#0F172A] border border-[#E6E2EE] rounded-lg cursor-pointer"
                            title="Edit question"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => handleCopySingle(q)}
                          className="p-1.5 text-[#475569] hover:text-[#0F172A] border border-[#E6E2EE] rounded-lg cursor-pointer"
                          title="Copy question"
                        >
                          <Copy className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          disabled={busyQuestionId === q.id}
                          onClick={async () => {
                            setBusyQuestionId(q.id);
                            try {
                              await onUpdateQuestion(activeMeeting.id, q.id, {
                                status:
                                  q.status === 'resolved'
                                    ? 'pending'
                                    : 'resolved',
                                clientAnswer:
                                  answerDrafts[q.id] ?? q.clientAnswer ?? null,
                              });
                            } finally {
                              setBusyQuestionId(null);
                            }
                          }}
                          className={`inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold rounded-lg border whitespace-nowrap cursor-pointer ${
                            q.status === 'resolved'
                              ? 'bg-[#F0FDF4] text-[#15803D] border-[#BBF7D0]'
                              : 'bg-white text-[#0F172A] border-[#E6E2EE] hover:bg-[#EDE9FE] hover:text-[#4C1D95]'
                          }`}
                        >
                          {q.status === 'resolved' ? (
                            <>
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              Resolved
                            </>
                          ) : (
                            <>
                              <Circle className="w-3.5 h-3.5" />
                              Resolve
                            </>
                          )}
                        </button>
                        <button
                          type="button"
                          disabled={busyQuestionId === q.id}
                          onClick={async () => {
                            setBusyQuestionId(q.id);
                            try {
                              await onDeleteQuestion(activeMeeting.id, q.id);
                            } finally {
                              setBusyQuestionId(null);
                            }
                          }}
                          className="p-1.5 text-[#94A3B8] hover:text-[#B91C1C] border border-[#E6E2EE] rounded-lg cursor-pointer"
                          title="Delete question"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>

                    <p className="text-xs text-[#475569] leading-relaxed pl-7">
                      <span className="font-semibold text-[#0F172A]">
                        Why it matters:{' '}
                      </span>
                      {q.whyItMatters}
                    </p>

                    <div className="pl-7">
                      <input
                        type="text"
                        value={answerDrafts[q.id] ?? q.clientAnswer ?? ''}
                        onChange={(e) =>
                          setAnswerDrafts((prev) => ({
                            ...prev,
                            [q.id]: e.target.value,
                          }))
                        }
                        placeholder="Optional: record client's clarification response before marking resolved..."
                        className="w-full rounded-lg border border-[#E6E2EE] bg-[#FAF9FC] px-3 py-1.5 text-xs text-[#0F172A] placeholder:text-[#94A3B8] focus:bg-white focus:border-[#4C1D95] focus:outline-none"
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      )}

      {/* Human-Approved Brief Integration Bar & Update History */}
      {activeMeeting.analysis && (
        <section className="rounded-2xl bg-white border border-[#E6E2EE] p-6 space-y-5">
          <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
            <div className="space-y-1">
              <div className="flex items-center gap-2 text-base font-semibold text-[#0F172A]">
                <CheckSquare className="w-4 h-4 text-[#4C1D95]" />
                <span>Human-Approved Brief Updates</span>
              </div>
              <p className="text-xs text-[#475569] max-w-2xl leading-relaxed">
                Check any requirements, gaps, or clarification questions above
                to merge them into an existing BriefReady project brief.
                BriefReady never automatically overwrites your existing brief or
                original client request.
              </p>
            </div>

            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 shrink-0">
              <select
                aria-label="Select target BriefReady project"
                value={effectiveTargetProjectId}
                onChange={(e) => setTargetProjectId(e.target.value)}
                className="rounded-lg border border-[#E6E2EE] bg-[#FAF9FC] px-3 py-2 text-xs font-medium text-[#0F172A] focus:border-[#4C1D95] focus:outline-none"
              >
                {projects.length === 0 ? (
                  <option value="">No BriefReady projects created yet</option>
                ) : (
                  projects.map((p) => (
                    <option key={p.id} value={String(p.id)}>
                      Target Brief: {p.title}
                    </option>
                  ))
                )}
              </select>

              <button
                type="button"
                disabled={
                  applyingUpdates ||
                  projects.length === 0 ||
                  totalSelectedCount === 0
                }
                onClick={handleApplyApproved}
                className="inline-flex items-center justify-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-[#4C1D95] hover:bg-[#3B0764] disabled:bg-[#94A3B8] disabled:cursor-not-allowed rounded-lg transition-colors whitespace-nowrap cursor-pointer tabular-nums"
              >
                <ListChecks className="w-4 h-4" />
                {applyingUpdates
                  ? 'Applying...'
                  : `Apply Approved Updates (${totalSelectedCount})`}
              </button>
            </div>
          </div>

          {totalSelectedCount > 0 && (
            <div className="text-xs text-[#4C1D95] bg-[#EDE9FE]/50 border border-[#DDD6FE] rounded-lg px-3.5 py-2 flex flex-wrap items-center justify-between gap-2 tabular-nums">
              <span>
                Selected for approval: {selectedReqIds.length} requirement(s) ·{' '}
                {selectedGapIds.length} gap(s) · {selectedQIds.length}{' '}
                question(s)
              </span>
              <button
                type="button"
                onClick={() => {
                  setSelectedReqIds([]);
                  setSelectedGapIds([]);
                  setSelectedQIds([]);
                }}
                className="font-semibold hover:underline cursor-pointer"
              >
                Clear selection
              </button>
            </div>
          )}

          {/* Approved Brief Update Audit History */}
          {activeMeeting.updateHistory.length > 0 && (
            <div className="pt-4 border-t border-[#E6E2EE] space-y-2.5">
              <div className="flex items-center gap-2 text-xs font-semibold text-[#0F172A]">
                <History className="w-3.5 h-3.5 text-[#4C1D95]" />
                <span>Approved Brief Update History</span>
              </div>
              <div className="divide-y divide-[#E6E2EE] border border-[#E6E2EE] rounded-xl">
                {activeMeeting.updateHistory.map((h) => (
                  <div
                    key={h.id}
                    className="px-4 py-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 text-xs"
                  >
                    <div className="text-[#334155] font-medium">{h.summary}</div>
                    <div className="flex items-center gap-3 shrink-0">
                      <span className="font-mono text-[#64748B] tabular-nums">
                        {new Date(h.appliedAt).toLocaleString()}
                      </span>
                      <button
                        type="button"
                        onClick={() => onOpenProjectBrief(h.projectId)}
                        className="font-semibold text-[#4C1D95] hover:underline cursor-pointer"
                      >
                        View Brief →
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </section>
      )}
    </div>
  );
}
