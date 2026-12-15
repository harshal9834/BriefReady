import { useEffect, useRef, useState } from 'react';
import {
  Save,
  Copy,
  Download,
  Plus,
  Trash2,
  CheckCircle2,
  AlertTriangle,
  ArrowRight,
  Loader2,
  History,
} from 'lucide-react';
import type {
  ProjectBriefRecord,
  ProjectDetailRecord,
} from '../types/briefready.ts';
import {
  downloadBriefAsPdf,
  formatBriefAsPlainText,
} from '../lib/pdfExport.ts';

interface BriefPageProps {
  project: ProjectDetailRecord | null;
  saving: boolean;
  onSaveBrief: (
    briefPayload: Omit<ProjectBriefRecord, 'id' | 'projectId' | 'updatedAt'>
  ) => Promise<void>;
  onNotify: (message: string, tone: 'success' | 'error' | 'info') => void;
  onNavigateView: (view: 'analysis' | 'brief' | 'clarifications') => void;
}

export function BriefPage({
  project,
  saving,
  onSaveBrief,
  onNotify,
  onNavigateView,
}: BriefPageProps) {
  const [draft, setDraft] = useState<ProjectBriefRecord | null>(null);
  const [dirty, setDirty] = useState(false);
  const lastProjectIdRef = useRef<number | null>(null);

  // Quick add states
  const [newObjective, setNewObjective] = useState('');
  const [newDeliverable, setNewDeliverable] = useState('');
  const [newDeliverableSource, setNewDeliverableSource] = useState<
    'confirmed' | 'ai_suggestion'
  >('confirmed');
  const [newFuncTitle, setNewFuncTitle] = useState('');
  const [newFuncDesc, setNewFuncDesc] = useState('');
  const [newNfrTitle, setNewNfrTitle] = useState('');
  const [newNfrDesc, setNewNfrDesc] = useState('');

  useEffect(() => {
    const switchedProject = lastProjectIdRef.current !== (project?.id ?? null);
    if (!switchedProject && dirty) {
      return;
    }
    lastProjectIdRef.current = project?.id ?? null;
    if (project?.brief) {
      setDraft(structuredClone(project.brief));
      setDirty(false);
    } else {
      setDraft(null);
      setDirty(false);
    }
  }, [project?.id, project?.brief?.updatedAt, dirty]);

  if (!project || !draft) {
    return (
      <div className="max-w-3xl mx-auto py-16 px-6 text-center space-y-4">
        <h2 className="text-xl font-semibold text-[#0F172A]">
          No project brief selected yet
        </h2>
        <p className="text-sm text-[#475569] max-w-md mx-auto">
          Analyze a client request first to generate an evidence-based,
          editable nine-section project brief.
        </p>
        <button
          type="button"
          onClick={() => onNavigateView('analysis')}
          className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-[#4C1D95] hover:bg-[#3B0764] rounded-xl transition-colors cursor-pointer"
        >
          Go to Requirement Analysis
          <ArrowRight className="w-4 h-4" />
        </button>
      </div>
    );
  }

  const updateDraft = (updater: (prev: ProjectBriefRecord) => ProjectBriefRecord) => {
    setDraft((prev) => (prev ? updater(prev) : prev));
    setDirty(true);
  };

  const handleSave = async () => {
    if (!draft) return;
    await onSaveBrief({
      projectTitle: draft.projectTitle.trim() || project.title,
      projectOverview: draft.projectOverview,
      projectObjectives: draft.projectObjectives.filter((o) => o.trim().length > 0),
      confirmedScope: draft.confirmedScope,
      functionalRequirements: draft.functionalRequirements,
      nonFunctionalRequirements: draft.nonFunctionalRequirements,
      deliverablesChecklist: draft.deliverablesChecklist,
      constraintsAndResponsibilities: draft.constraintsAndResponsibilities,
      unresolvedDecisions: draft.unresolvedDecisions,
      clientClarificationQuestions: draft.clientClarificationQuestions,
    });
    setDirty(false);
  };

  const handleCopyBrief = async () => {
    try {
      await navigator.clipboard.writeText(formatBriefAsPlainText(draft));
      onNotify('Project brief copied to clipboard.', 'success');
    } catch {
      onNotify('Unable to access clipboard in this browser context.', 'error');
    }
  };

  const handleDownloadPdf = () => {
    try {
      downloadBriefAsPdf(draft);
      onNotify('Downloaded project brief PDF.', 'success');
    } catch {
      onNotify('Unable to generate PDF right now.', 'error');
    }
  };

  return (
    <div className="max-w-4xl mx-auto py-6 px-4 sm:px-6 space-y-6">
      {/* Document Sticky Action Bar */}
      <div className="rounded-xl bg-white border border-[#E6E2EE] px-4 py-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div className="flex items-center gap-2 text-xs text-[#64748B]">
          <span>Editable Project Brief</span>
          <span aria-hidden="true">·</span>
          {saving ? (
            <span className="inline-flex items-center gap-1 text-[#4C1D95] font-medium">
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
              Saving to PostgreSQL...
            </span>
          ) : dirty ? (
            <span className="text-[#B45309] font-medium">Unsaved changes</span>
          ) : (
            <span className="inline-flex items-center gap-1 text-[#15803D] font-medium">
              <CheckCircle2 className="w-3.5 h-3.5" />
              All changes saved
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleCopyBrief}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-[#0F172A] bg-white border border-[#E6E2EE] hover:bg-[#F3F1F7] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Copy className="w-3.5 h-3.5" />
            Copy Brief
          </button>
          <button
            type="button"
            onClick={handleDownloadPdf}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-[#0F172A] bg-white border border-[#E6E2EE] hover:bg-[#F3F1F7] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            Download PDF
          </button>
          <button
            type="button"
            disabled={saving || !dirty}
            onClick={handleSave}
            className="inline-flex items-center gap-1.5 px-4 py-1.5 text-xs font-semibold text-white bg-[#4C1D95] hover:bg-[#3B0764] disabled:bg-[#94A3B8] disabled:cursor-not-allowed rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Save className="w-3.5 h-3.5" />
            Save Changes
          </button>
        </div>
      </div>

      {/* Document Sheet */}
      <article className="rounded-2xl bg-white border border-[#E6E2EE] p-6 sm:p-10 space-y-10">
        {/* Document Title */}
        <header className="pb-6 border-b border-[#E6E2EE] space-y-2">
          <label
            htmlFor="brief-title-input"
            className="block text-xs font-medium text-[#64748B]"
          >
            Project Brief Title
          </label>
          <input
            id="brief-title-input"
            type="text"
            value={draft.projectTitle}
            onChange={(e) =>
              updateDraft((prev) => ({ ...prev, projectTitle: e.target.value }))
            }
            className="w-full text-2xl sm:text-3xl font-bold tracking-tight text-[#0F172A] bg-transparent border-b border-transparent hover:border-[#E6E2EE] focus:border-[#4C1D95] focus:outline-none pb-1 transition-colors"
          />
          <p className="text-xs text-[#64748B]">
            Generated strictly from verified client evidence. Unresolved items are
            explicitly marked To Be Confirmed. Editing this brief never modifies the
            original client request.
          </p>
        </header>

        {/* 1. Project Overview */}
        <section className="space-y-3">
          <h2 className="text-lg font-semibold text-[#0F172A]">
            1. Project Overview
          </h2>
          <textarea
            rows={4}
            value={draft.projectOverview}
            onChange={(e) =>
              updateDraft((prev) => ({
                ...prev,
                projectOverview: e.target.value,
              }))
            }
            className="w-full rounded-xl border border-[#E6E2EE] bg-[#FAF9FC] p-3.5 text-sm text-[#1E293B] leading-relaxed focus:bg-white focus:border-[#4C1D95] focus:outline-none transition-colors"
          />
        </section>

        {/* 2. Project Objectives */}
        <section className="space-y-3 pt-2 border-t border-[#E6E2EE]">
          <h2 className="text-lg font-semibold text-[#0F172A]">
            2. Project Objectives
          </h2>
          <div className="space-y-2.5">
            {draft.projectObjectives.map((obj, index) => (
              <div key={`obj-${index}`} className="flex items-start gap-2.5">
                <span className="font-mono text-xs text-[#94A3B8] pt-2.5 w-6 tabular-nums">
                  {String(index + 1).padStart(2, '0')}.
                </span>
                <input
                  type="text"
                  value={obj}
                  onChange={(e) => {
                    const val = e.target.value;
                    updateDraft((prev) => ({
                      ...prev,
                      projectObjectives: prev.projectObjectives.map((item, i) =>
                        i === index ? val : item
                      ),
                    }));
                  }}
                  className="flex-1 rounded-lg border border-[#E6E2EE] bg-[#FAF9FC] px-3 py-2 text-sm text-[#0F172A] focus:bg-white focus:border-[#4C1D95] focus:outline-none"
                />
                <button
                  type="button"
                  aria-label="Remove objective"
                  onClick={() =>
                    updateDraft((prev) => ({
                      ...prev,
                      projectObjectives: prev.projectObjectives.filter(
                        (_, i) => i !== index
                      ),
                    }))
                  }
                  className="p-2 text-[#64748B] hover:text-[#B91C1C] transition-colors cursor-pointer"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            ))}
          </div>
          <div className="flex items-center gap-2 pt-1">
            <input
              type="text"
              value={newObjective}
              onChange={(e) => setNewObjective(e.target.value)}
              placeholder="Add a confirmed project objective..."
              className="flex-1 rounded-lg border border-[#E6E2EE] px-3 py-2 text-sm text-[#0F172A] placeholder:text-[#94A3B8] focus:border-[#4C1D95] focus:outline-none"
            />
            <button
              type="button"
              onClick={() => {
                if (!newObjective.trim()) return;
                updateDraft((prev) => ({
                  ...prev,
                  projectObjectives: [
                    ...prev.projectObjectives,
                    newObjective.trim(),
                  ],
                }));
                setNewObjective('');
              }}
              className="inline-flex items-center gap-1 px-3.5 py-2 text-xs font-semibold text-[#4C1D95] bg-[#EDE9FE] hover:bg-[#DDD6FE] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              Add Objective
            </button>
          </div>
        </section>

        {/* 3. Confirmed Scope */}
        <section className="space-y-3 pt-2 border-t border-[#E6E2EE]">
          <div className="flex items-baseline justify-between gap-4">
            <h2 className="text-lg font-semibold text-[#0F172A]">
              3. Confirmed Scope
            </h2>
            <span className="text-xs text-[#64748B]">
              Derived strictly from confirmed client statements
            </span>
          </div>

          {draft.confirmedScope.length === 0 ? (
            <p className="text-sm text-[#64748B] italic">
              No confirmed scope items extracted yet. Confirm open ambiguities with
              the client before finalizing scope.
            </p>
          ) : (
            <div className="divide-y divide-[#E6E2EE] border border-[#E6E2EE] rounded-xl">
              {draft.confirmedScope.map((item) => (
                <div key={item.id} className="p-4 space-y-2">
                  <div className="flex items-center justify-between gap-3">
                    <input
                      type="text"
                      value={item.title}
                      onChange={(e) => {
                        const val = e.target.value;
                        updateDraft((prev) => ({
                          ...prev,
                          confirmedScope: prev.confirmedScope.map((s) =>
                            s.id === item.id ? { ...s, title: val } : s
                          ),
                        }));
                      }}
                      className="flex-1 text-sm font-semibold text-[#0F172A] bg-transparent border-b border-transparent focus:border-[#4C1D95] focus:outline-none"
                    />
                    <div className="flex items-center gap-3 shrink-0">
                      <span
                        className={`text-xs font-medium ${
                          item.sourceType === 'confirmed'
                            ? 'text-[#15803D]'
                            : 'text-[#4C1D95]'
                        }`}
                      >
                        {item.sourceType === 'confirmed'
                          ? 'Confirmed'
                          : 'AI Suggestion'}
                      </span>
                      <button
                        type="button"
                        aria-label="Remove scope item"
                        onClick={() =>
                          updateDraft((prev) => ({
                            ...prev,
                            confirmedScope: prev.confirmedScope.filter(
                              (s) => s.id !== item.id
                            ),
                          }))
                        }
                        className="text-[#64748B] hover:text-[#B91C1C] transition-colors cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                  <textarea
                    rows={2}
                    value={item.description}
                    onChange={(e) => {
                      const val = e.target.value;
                      updateDraft((prev) => ({
                        ...prev,
                        confirmedScope: prev.confirmedScope.map((s) =>
                          s.id === item.id ? { ...s, description: val } : s
                        ),
                      }));
                    }}
                    className="w-full rounded-lg border border-[#E6E2EE] bg-[#FAF9FC] px-3 py-2 text-xs text-[#334155] focus:bg-white focus:border-[#4C1D95] focus:outline-none"
                  />
                  {item.sourceQuote && (
                    <p className="text-xs text-[#64748B] font-mono">
                      Evidence: &ldquo;{item.sourceQuote}&rdquo;
                    </p>
                  )}
                </div>
              ))}
            </div>
          )}
        </section>

        {/* 4. Functional Requirements */}
        <section className="space-y-3 pt-2 border-t border-[#E6E2EE]">
          <h2 className="text-lg font-semibold text-[#0F172A]">
            4. Functional Requirements
          </h2>
          {draft.functionalRequirements.length === 0 ? (
            <p className="text-sm text-[#64748B]">
              To Be Confirmed — no confirmed functional requirements recorded yet.
            </p>
          ) : (
            <div className="divide-y divide-[#E6E2EE] border border-[#E6E2EE] rounded-xl">
              {draft.functionalRequirements.map((req) => (
                <div key={req.id} className="p-4 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <input
                      type="text"
                      value={req.title}
                      onChange={(e) => {
                        const val = e.target.value;
                        updateDraft((prev) => ({
                          ...prev,
                          functionalRequirements:
                            prev.functionalRequirements.map((r) =>
                              r.id === req.id ? { ...r, title: val } : r
                            ),
                        }));
                      }}
                      className="flex-1 min-w-[200px] text-sm font-semibold text-[#0F172A] bg-transparent border-b border-transparent focus:border-[#4C1D95] focus:outline-none"
                    />
                    <div className="flex items-center gap-2 shrink-0">
                      <select
                        value={req.status}
                        onChange={(e) => {
                          const val = e.target.value as
                            | 'confirmed'
                            | 'to_be_confirmed';
                          updateDraft((prev) => ({
                            ...prev,
                            functionalRequirements:
                              prev.functionalRequirements.map((r) =>
                                r.id === req.id ? { ...r, status: val } : r
                              ),
                          }));
                        }}
                        className="text-xs font-medium rounded-md border border-[#E6E2EE] bg-[#FAF9FC] px-2 py-1 text-[#334155] focus:border-[#4C1D95] focus:outline-none"
                      >
                        <option value="confirmed">Confirmed</option>
                        <option value="to_be_confirmed">To Be Confirmed</option>
                      </select>
                      <button
                        type="button"
                        aria-label="Remove functional requirement"
                        onClick={() =>
                          updateDraft((prev) => ({
                            ...prev,
                            functionalRequirements:
                              prev.functionalRequirements.filter(
                                (r) => r.id !== req.id
                              ),
                          }))
                        }
                        className="text-[#64748B] hover:text-[#B91C1C] transition-colors cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                  <textarea
                    rows={2}
                    value={req.description}
                    onChange={(e) => {
                      const val = e.target.value;
                      updateDraft((prev) => ({
                        ...prev,
                        functionalRequirements: prev.functionalRequirements.map(
                          (r) =>
                            r.id === req.id ? { ...r, description: val } : r
                        ),
                      }));
                    }}
                    className="w-full rounded-lg border border-[#E6E2EE] bg-[#FAF9FC] px-3 py-2 text-xs text-[#334155] focus:bg-white focus:border-[#4C1D95] focus:outline-none"
                  />
                </div>
              ))}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 pt-1">
            <input
              type="text"
              value={newFuncTitle}
              onChange={(e) => setNewFuncTitle(e.target.value)}
              placeholder="Requirement title..."
              className="sm:col-span-4 rounded-lg border border-[#E6E2EE] px-3 py-2 text-sm focus:border-[#4C1D95] focus:outline-none"
            />
            <input
              type="text"
              value={newFuncDesc}
              onChange={(e) => setNewFuncDesc(e.target.value)}
              placeholder="Description..."
              className="sm:col-span-6 rounded-lg border border-[#E6E2EE] px-3 py-2 text-sm focus:border-[#4C1D95] focus:outline-none"
            />
            <button
              type="button"
              onClick={() => {
                if (!newFuncTitle.trim()) return;
                updateDraft((prev) => ({
                  ...prev,
                  functionalRequirements: [
                    ...prev.functionalRequirements,
                    {
                      id: `func-${Date.now()}`,
                      title: newFuncTitle.trim(),
                      description: newFuncDesc.trim() || 'To Be Confirmed',
                      sourceQuote: null,
                      category: 'Functional',
                      status: 'to_be_confirmed',
                    },
                  ],
                }));
                setNewFuncTitle('');
                setNewFuncDesc('');
              }}
              className="sm:col-span-2 inline-flex items-center justify-center gap-1 px-3 py-2 text-xs font-semibold text-[#4C1D95] bg-[#EDE9FE] hover:bg-[#DDD6FE] rounded-lg transition-colors whitespace-nowrap cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              Add
            </button>
          </div>
        </section>

        {/* 5. Non-Functional Requirements (only when explicitly stated) */}
        <section className="space-y-3 pt-2 border-t border-[#E6E2EE]">
          <div className="flex items-baseline justify-between gap-4">
            <h2 className="text-lg font-semibold text-[#0F172A]">
              5. Non-Functional Requirements
            </h2>
            <span className="text-xs text-[#64748B]">
              Populated only when explicitly stated by the client
            </span>
          </div>

          {draft.nonFunctionalRequirements.length === 0 ? (
            <div className="rounded-xl bg-[#FAF9FC] border border-[#E6E2EE] p-4 text-sm text-[#475569]">
              None explicitly stated in the original client request (To Be
              Confirmed). Add entries below only once the client confirms
              performance, security, accessibility, or compliance targets.
            </div>
          ) : (
            <div className="divide-y divide-[#E6E2EE] border border-[#E6E2EE] rounded-xl">
              {draft.nonFunctionalRequirements.map((req) => (
                <div key={req.id} className="p-4 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <input
                      type="text"
                      value={req.title}
                      onChange={(e) => {
                        const val = e.target.value;
                        updateDraft((prev) => ({
                          ...prev,
                          nonFunctionalRequirements:
                            prev.nonFunctionalRequirements.map((r) =>
                              r.id === req.id ? { ...r, title: val } : r
                            ),
                        }));
                      }}
                      className="flex-1 text-sm font-semibold text-[#0F172A] bg-transparent border-b border-transparent focus:border-[#4C1D95] focus:outline-none"
                    />
                    <button
                      type="button"
                      aria-label="Remove non-functional requirement"
                      onClick={() =>
                        updateDraft((prev) => ({
                          ...prev,
                          nonFunctionalRequirements:
                            prev.nonFunctionalRequirements.filter(
                              (r) => r.id !== req.id
                            ),
                        }))
                      }
                      className="text-[#64748B] hover:text-[#B91C1C] transition-colors cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  <textarea
                    rows={2}
                    value={req.description}
                    onChange={(e) => {
                      const val = e.target.value;
                      updateDraft((prev) => ({
                        ...prev,
                        nonFunctionalRequirements:
                          prev.nonFunctionalRequirements.map((r) =>
                            r.id === req.id ? { ...r, description: val } : r
                          ),
                      }));
                    }}
                    className="w-full rounded-lg border border-[#E6E2EE] bg-[#FAF9FC] px-3 py-2 text-xs text-[#334155] focus:bg-white focus:border-[#4C1D95] focus:outline-none"
                  />
                </div>
              ))}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 pt-1">
            <input
              type="text"
              value={newNfrTitle}
              onChange={(e) => setNewNfrTitle(e.target.value)}
              placeholder="e.g., Mobile Responsiveness or WCAG AA..."
              className="sm:col-span-4 rounded-lg border border-[#E6E2EE] px-3 py-2 text-sm focus:border-[#4C1D95] focus:outline-none"
            />
            <input
              type="text"
              value={newNfrDesc}
              onChange={(e) => setNewNfrDesc(e.target.value)}
              placeholder="Client-confirmed target..."
              className="sm:col-span-6 rounded-lg border border-[#E6E2EE] px-3 py-2 text-sm focus:border-[#4C1D95] focus:outline-none"
            />
            <button
              type="button"
              onClick={() => {
                if (!newNfrTitle.trim()) return;
                updateDraft((prev) => ({
                  ...prev,
                  nonFunctionalRequirements: [
                    ...prev.nonFunctionalRequirements,
                    {
                      id: `nfr-${Date.now()}`,
                      title: newNfrTitle.trim(),
                      description: newNfrDesc.trim() || 'To Be Confirmed',
                      sourceQuote: null,
                      category: 'Non-Functional',
                      status: 'confirmed',
                    },
                  ],
                }));
                setNewNfrTitle('');
                setNewNfrDesc('');
              }}
              className="sm:col-span-2 inline-flex items-center justify-center gap-1 px-3 py-2 text-xs font-semibold text-[#4C1D95] bg-[#EDE9FE] hover:bg-[#DDD6FE] rounded-lg transition-colors whitespace-nowrap cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              Add
            </button>
          </div>
        </section>

        {/* 6. Deliverables Checklist */}
        <section className="space-y-3 pt-2 border-t border-[#E6E2EE]">
          <h2 className="text-lg font-semibold text-[#0F172A]">
            6. Deliverables Checklist
          </h2>
          <div className="space-y-2">
            {draft.deliverablesChecklist.map((item) => (
              <div
                key={item.id}
                className="flex items-center gap-3 rounded-lg border border-[#E6E2EE] bg-[#FAF9FC] px-3.5 py-2.5"
              >
                <input
                  type="checkbox"
                  checked={item.completed}
                  onChange={(e) => {
                    const checked = e.target.checked;
                    updateDraft((prev) => ({
                      ...prev,
                      deliverablesChecklist: prev.deliverablesChecklist.map((d) =>
                        d.id === item.id ? { ...d, completed: checked } : d
                      ),
                    }));
                  }}
                  className="w-4 h-4 accent-[#4C1D95] rounded cursor-pointer"
                />
                <input
                  type="text"
                  value={item.label}
                  onChange={(e) => {
                    const val = e.target.value;
                    updateDraft((prev) => ({
                      ...prev,
                      deliverablesChecklist: prev.deliverablesChecklist.map((d) =>
                        d.id === item.id ? { ...d, label: val } : d
                      ),
                    }));
                  }}
                  className={`flex-1 text-sm bg-transparent focus:outline-none ${
                    item.completed
                      ? 'line-through text-[#94A3B8]'
                      : 'text-[#0F172A]'
                  }`}
                />
                <span
                  className={`text-xs font-medium whitespace-nowrap shrink-0 ${
                    item.sourceType === 'confirmed'
                      ? 'text-[#15803D]'
                      : 'text-[#4C1D95]'
                  }`}
                >
                  {item.sourceType === 'confirmed'
                    ? 'Confirmed'
                    : 'AI Suggestion'}
                </span>
                <button
                  type="button"
                  aria-label="Remove checklist item"
                  onClick={() =>
                    updateDraft((prev) => ({
                      ...prev,
                      deliverablesChecklist: prev.deliverablesChecklist.filter(
                        (d) => d.id !== item.id
                      ),
                    }))
                  }
                  className="text-[#64748B] hover:text-[#B91C1C] transition-colors cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            ))}
          </div>

          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 pt-1">
            <input
              type="text"
              value={newDeliverable}
              onChange={(e) => setNewDeliverable(e.target.value)}
              placeholder="Add deliverable item..."
              className="flex-1 rounded-lg border border-[#E6E2EE] px-3 py-2 text-sm focus:border-[#4C1D95] focus:outline-none"
            />
            <select
              value={newDeliverableSource}
              onChange={(e) =>
                setNewDeliverableSource(
                  e.target.value as 'confirmed' | 'ai_suggestion'
                )
              }
              className="rounded-lg border border-[#E6E2EE] bg-[#FAF9FC] px-3 py-2 text-xs font-medium text-[#334155] focus:border-[#4C1D95] focus:outline-none"
            >
              <option value="confirmed">Confirmed</option>
              <option value="ai_suggestion">AI Suggestion</option>
            </select>
            <button
              type="button"
              onClick={() => {
                if (!newDeliverable.trim()) return;
                updateDraft((prev) => ({
                  ...prev,
                  deliverablesChecklist: [
                    ...prev.deliverablesChecklist,
                    {
                      id: `deliv-${Date.now()}`,
                      label: newDeliverable.trim(),
                      completed: false,
                      sourceType: newDeliverableSource,
                    },
                  ],
                }));
                setNewDeliverable('');
              }}
              className="inline-flex items-center justify-center gap-1 px-3.5 py-2 text-xs font-semibold text-[#4C1D95] bg-[#EDE9FE] hover:bg-[#DDD6FE] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              Add Item
            </button>
          </div>
        </section>

        {/* 7. Constraints and Responsibilities */}
        <section className="space-y-3 pt-2 border-t border-[#E6E2EE]">
          <h2 className="text-lg font-semibold text-[#0F172A]">
            7. Constraints and Responsibilities
          </h2>
          <div className="divide-y divide-[#E6E2EE] border border-[#E6E2EE] rounded-xl">
            {draft.constraintsAndResponsibilities.map((c) => (
              <div key={c.id} className="p-4 space-y-2">
                <div className="flex items-center justify-between gap-3">
                  <span className="text-sm font-semibold text-[#0F172A]">
                    {c.area}
                  </span>
                  <select
                    value={c.status}
                    onChange={(e) => {
                      const val = e.target.value as
                        | 'confirmed'
                        | 'to_be_confirmed';
                      updateDraft((prev) => ({
                        ...prev,
                        constraintsAndResponsibilities:
                          prev.constraintsAndResponsibilities.map((item) =>
                            item.id === c.id ? { ...item, status: val } : item
                          ),
                      }));
                    }}
                    className={`text-xs font-medium rounded-md border border-[#E6E2EE] px-2 py-1 focus:border-[#4C1D95] focus:outline-none ${
                      c.status === 'confirmed'
                        ? 'bg-[#F0FDF4] text-[#15803D]'
                        : 'bg-[#FFFBEB] text-[#B45309]'
                    }`}
                  >
                    <option value="confirmed">Confirmed</option>
                    <option value="to_be_confirmed">To Be Confirmed</option>
                  </select>
                </div>
                <input
                  type="text"
                  value={c.detail}
                  onChange={(e) => {
                    const val = e.target.value;
                    updateDraft((prev) => ({
                      ...prev,
                      constraintsAndResponsibilities:
                        prev.constraintsAndResponsibilities.map((item) =>
                          item.id === c.id ? { ...item, detail: val } : item
                        ),
                    }));
                  }}
                  className="w-full rounded-lg border border-[#E6E2EE] bg-[#FAF9FC] px-3 py-2 text-xs text-[#334155] focus:bg-white focus:border-[#4C1D95] focus:outline-none"
                />
              </div>
            ))}
          </div>
        </section>

        {/* 8. Unresolved Decisions */}
        <section className="space-y-3 pt-2 border-t border-[#E6E2EE]">
          <div className="flex items-baseline justify-between gap-4">
            <h2 className="text-lg font-semibold text-[#0F172A]">
              8. Unresolved Decisions
            </h2>
            <span className="text-xs font-medium text-[#B45309]">
              Explicitly marked To Be Confirmed
            </span>
          </div>
          {draft.unresolvedDecisions.length === 0 ? (
            <p className="text-sm text-[#15803D]">
              All decisions have been resolved.
            </p>
          ) : (
            <div className="divide-y divide-[#E6E2EE] border border-[#E6E2EE] rounded-xl">
              {draft.unresolvedDecisions.map((u) => (
                <div key={u.id} className="p-4 flex items-start justify-between gap-4">
                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                      <AlertTriangle className="w-3.5 h-3.5 text-[#B45309] shrink-0" />
                      <span className="text-sm font-semibold text-[#0F172A]">
                        {u.topic}
                      </span>
                      <span aria-hidden="true" className="text-[#94A3B8]">
                        ·
                      </span>
                      <span className="text-xs font-medium text-[#B45309]">
                        To Be Confirmed
                      </span>
                    </div>
                    <p className="text-xs text-[#475569] leading-relaxed">
                      {u.reason}
                    </p>
                  </div>
                  <button
                    type="button"
                    aria-label="Remove resolved decision from list"
                    onClick={() =>
                      updateDraft((prev) => ({
                        ...prev,
                        unresolvedDecisions: prev.unresolvedDecisions.filter(
                          (item) => item.id !== u.id
                        ),
                      }))
                    }
                    className="text-[#64748B] hover:text-[#B91C1C] transition-colors shrink-0 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* 9. Client Clarification Questions */}
        <section className="space-y-3 pt-2 border-t border-[#E6E2EE]">
          <div className="flex items-center justify-between gap-4">
            <h2 className="text-lg font-semibold text-[#0F172A]">
              9. Client Clarification Questions
            </h2>
            <button
              type="button"
              onClick={() => onNavigateView('clarifications')}
              className="text-xs font-semibold text-[#4C1D95] hover:underline underline-offset-4 cursor-pointer"
            >
              Manage &amp; Copy Questions →
            </button>
          </div>
          {project.clarifications.length === 0 ? (
            <p className="text-sm text-[#64748B]">
              No clarification questions pending.
            </p>
          ) : (
            <ol className="space-y-2.5 divide-y divide-[#E6E2EE] border border-[#E6E2EE] rounded-xl p-4">
              {project.clarifications.map((q, idx) => (
                <li
                  key={q.id}
                  className={idx > 0 ? 'pt-2.5 space-y-1' : 'space-y-1'}
                >
                  <div className="flex items-center justify-between gap-3">
                    <span
                      className={`text-sm font-medium ${
                        q.isResolved
                          ? 'line-through text-[#94A3B8]'
                          : 'text-[#0F172A]'
                      }`}
                    >
                      {idx + 1}. {q.question}
                    </span>
                    <span
                      className={`text-xs font-medium capitalize whitespace-nowrap shrink-0 ${
                        q.isResolved
                          ? 'text-[#15803D]'
                          : q.priority === 'critical'
                            ? 'text-[#B91C1C]'
                            : q.priority === 'important'
                              ? 'text-[#B45309]'
                              : 'text-[#64748B]'
                      }`}
                    >
                      {q.isResolved ? 'Resolved' : q.priority}
                    </span>
                  </div>
                  <div className="text-xs text-[#64748B]">
                    Related requirement: {q.relatedRequirement}
                  </div>
                </li>
              ))}
            </ol>
          )}
        </section>

        {/* Approved Meeting Updates Audit History */}
        {project.updateHistory && project.updateHistory.length > 0 && (
          <section className="space-y-3 pt-2 border-t border-[#E6E2EE]">
            <div className="flex items-center gap-2">
              <History className="w-4 h-4 text-[#4C1D95]" />
              <h2 className="text-lg font-semibold text-[#0F172A]">
                Approved Meeting Update History
              </h2>
            </div>
            <div className="divide-y divide-[#E6E2EE] border border-[#E6E2EE] rounded-xl">
              {project.updateHistory.map((h) => (
                <div
                  key={h.id}
                  className="px-4 py-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 text-xs"
                >
                  <span className="text-[#334155] font-medium">{h.summary}</span>
                  <span className="font-mono text-[#64748B] tabular-nums shrink-0">
                    {new Date(h.appliedAt).toLocaleString()}
                  </span>
                </div>
              ))}
            </div>
          </section>
        )}
      </article>
    </div>
  );
}
