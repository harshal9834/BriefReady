import { useMemo, useState } from 'react';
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
} from 'lucide-react';
import type {
  AnalysisStageId,
  ProjectDetailRecord,
  RequirementRecord,
  RequirementStatus,
} from '../types/briefready.ts';
import { ReadinessBanner } from './ReadinessBanner.tsx';

interface AnalysisPageProps {
  project: ProjectDetailRecord | null;
  analyzing: boolean;
  activeStage: AnalysisStageId | null;
  completedStages: AnalysisStageId[];
  errorMessage: string | null;
  groqConfigured: boolean | null;
  onRunAnalysis: (originalRequest: string, projectTitle?: string) => Promise<void>;
  onStartNewInput: () => void;
  onNavigateView: (view: 'analysis' | 'brief' | 'clarifications') => void;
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
  analyzing,
  activeStage,
  completedStages,
  errorMessage,
  groqConfigured,
  onRunAnalysis,
  onStartNewInput,
  onNavigateView,
}: AnalysisPageProps) {
  const [draftRequest, setDraftRequest] = useState('');
  const [draftTitle, setDraftTitle] = useState('');
  const [activeTab, setActiveTab] = useState<RequirementStatus>('confirmed');
  const [selectedCategory, setSelectedCategory] = useState<string>('All');
  const [showOriginalDrawer, setShowOriginalDrawer] = useState(false);
  const [highlightedQuote, setHighlightedQuote] = useState<string | null>(null);

  const grouped = useMemo(() => {
    const reqs = project?.requirements ?? [];
    return {
      confirmed: reqs.filter((r) => r.status === 'confirmed'),
      unclear: reqs.filter((r) => r.status === 'unclear'),
      missing: reqs.filter((r) => r.status === 'missing'),
    };
  }, [project]);

  const categoriesForTab = useMemo(() => {
    const items = grouped[activeTab] ?? [];
    const unique = Array.from(new Set(items.map((i) => i.category).filter(Boolean)));
    return ['All', ...unique];
  }, [grouped, activeTab]);

  const filteredItems: RequirementRecord[] = useMemo(() => {
    const items = grouped[activeTab] ?? [];
    if (selectedCategory === 'All') return items;
    return items.filter((i) => i.category === selectedCategory);
  }, [grouped, activeTab, selectedCategory]);

  const handleTabChange = (nextTab: RequirementStatus) => {
    setActiveTab(nextTab);
    setSelectedCategory('All');
    setHighlightedQuote(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!draftRequest.trim() || analyzing) return;
    await onRunAnalysis(draftRequest.trim(), draftTitle.trim() || undefined);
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

            <button
              type="submit"
              disabled={draftRequest.trim().length < 10}
              className="inline-flex items-center justify-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-[#4C1D95] hover:bg-[#3B0764] disabled:bg-[#94A3B8] disabled:cursor-not-allowed rounded-xl transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Sparkles className="w-4 h-4" />
              Analyze Requirements
            </button>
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
        <div className="space-y-1.5 max-w-3xl">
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
          <h1 className="text-2xl font-bold tracking-tight text-[#0F172A]">
            {project.title}
          </h1>
          <p className="text-sm text-[#475569] leading-relaxed">
            {project.summary}
          </p>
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
      <div className="rounded-2xl bg-white border border-[#E6E2EE] overflow-hidden">
        <div className="px-5 py-4 border-b border-[#E6E2EE] flex flex-col md:flex-row md:items-center md:justify-between gap-4">
          {/* Status Tabs */}
          <div
            role="tablist"
            aria-label="Requirement classification tabs"
            className="inline-flex items-center gap-1 p-1 bg-[#F3F1F7] rounded-lg self-start"
          >
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'confirmed'}
              onClick={() => handleTabChange('confirmed')}
              className={`px-3.5 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer tabular-nums ${
                activeTab === 'confirmed'
                  ? 'bg-white text-[#15803D] shadow-sm'
                  : 'text-[#475569] hover:text-[#0F172A]'
              }`}
            >
              Confirmed ({grouped.confirmed.length})
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'unclear'}
              onClick={() => handleTabChange('unclear')}
              className={`px-3.5 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer tabular-nums ${
                activeTab === 'unclear'
                  ? 'bg-white text-[#B45309] shadow-sm'
                  : 'text-[#475569] hover:text-[#0F172A]'
              }`}
            >
              Unclear ({grouped.unclear.length})
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'missing'}
              onClick={() => handleTabChange('missing')}
              className={`px-3.5 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer tabular-nums ${
                activeTab === 'missing'
                  ? 'bg-white text-[#B91C1C] shadow-sm'
                  : 'text-[#475569] hover:text-[#0F172A]'
              }`}
            >
              Missing ({grouped.missing.length})
            </button>
          </div>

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
                    onClick={() => setSelectedCategory(cat)}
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
        </div>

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
                    </div>
                  </div>

                  {item.sourceQuote && (
                    <button
                      type="button"
                      onClick={() => {
                        setShowOriginalDrawer(true);
                        setHighlightedQuote(item.sourceQuote);
                      }}
                      className="text-xs font-medium text-[#4C1D95] hover:underline underline-offset-4 whitespace-nowrap shrink-0 self-start cursor-pointer"
                    >
                      Trace in original text
                    </button>
                  )}
                </div>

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
              </motion.div>
            ))
          )}
        </div>
      </div>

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
    </div>
  );
}
