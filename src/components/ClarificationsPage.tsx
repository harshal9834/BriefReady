import { useMemo, useState } from 'react';
import {
  Copy,
  CheckCircle2,
  Circle,
  Edit3,
  Save,
  X,
  ArrowRight,
  SlidersHorizontal,
} from 'lucide-react';
import type {
  ClarificationPriority,
  ClarificationQuestionRecord,
  ProjectDetailRecord,
  RequirementRecord,
  RequirementStatus,
} from '../types/briefready.ts';
import { ReadinessBanner } from './ReadinessBanner.tsx';

interface ClarificationsPageProps {
  project: ProjectDetailRecord | null;
  priorityFilter: 'all' | ClarificationPriority;
  stateFilter: 'all' | 'open' | 'resolved';
  onChangePriorityFilter: (priority: 'all' | ClarificationPriority) => void;
  onChangeStateFilter: (state: 'all' | 'open' | 'resolved') => void;
  onUpdateClarification: (payload: {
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
  }) => Promise<void>;
  onNotify: (message: string, tone: 'success' | 'error' | 'info') => void;
  onNavigateView: (view: 'analysis' | 'brief' | 'clarifications') => void;
}

const PRIORITY_GROUPS: Array<{
  id: ClarificationPriority;
  title: string;
  subtitle: string;
  accentClass: string;
}> = [
  {
    id: 'critical',
    title: 'Critical — Must be clarified before development',
    subtitle: 'Blocks architecture, scope boundaries, or core implementation.',
    accentClass: 'text-[#B91C1C]',
  },
  {
    id: 'important',
    title: 'Important — Needed for accurate planning',
    subtitle: 'Required for reliable time estimates, milestones, and deliverables.',
    accentClass: 'text-[#B45309]',
  },
  {
    id: 'optional',
    title: 'Optional — Can be decided later',
    subtitle: 'Refinements that can be finalized after core planning starts.',
    accentClass: 'text-[#475569]',
  },
];

export function ClarificationsPage({
  project,
  priorityFilter,
  stateFilter,
  onChangePriorityFilter,
  onChangeStateFilter,
  onUpdateClarification,
  onNotify,
  onNavigateView,
}: ClarificationsPageProps) {
  const [editingId, setEditingId] = useState<number | null>(null);
  const [editingText, setEditingText] = useState('');
  const [answerDrafts, setAnswerDrafts] = useState<Record<number, string>>({});
  const [editingReqForQId, setEditingReqForQId] = useState<number | null>(null);
  const [reqTitleDraft, setReqTitleDraft] = useState('');
  const [reqDescDraft, setReqDescDraft] = useState('');
  const [reqStatusDraft, setReqStatusDraft] = useState<RequirementStatus>('confirmed');
  const [savingId, setSavingId] = useState<number | null>(null);

  const requirementMap = useMemo(() => {
    const map = new Map<number, RequirementRecord>();
    for (const r of project?.requirements ?? []) {
      map.set(r.id, r);
    }
    return map;
  }, [project]);

  const filteredQuestions = useMemo(() => {
    const list = project?.clarifications ?? [];
    return list.filter((q) => {
      if (priorityFilter !== 'all' && q.priority !== priorityFilter) return false;
      if (stateFilter === 'open' && q.isResolved) return false;
      if (stateFilter === 'resolved' && !q.isResolved) return false;
      return true;
    });
  }, [project, priorityFilter, stateFilter]);

  if (!project) {
    return (
      <div className="max-w-3xl mx-auto py-16 px-6 text-center space-y-4">
        <h2 className="text-xl font-semibold text-[#0F172A]">
          No clarification list yet
        </h2>
        <p className="text-sm text-[#475569] max-w-md mx-auto">
          Run an AI Requirement Analysis to generate prioritized clarification
          questions ready to copy and send to your client.
        </p>
        <button
          type="button"
          onClick={() => onNavigateView('analysis')}
          className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-[#4C1D95] hover:bg-[#3B0764] rounded-xl transition-colors cursor-pointer"
        >
          Analyze a Request
          <ArrowRight className="w-4 h-4" />
        </button>
      </div>
    );
  }

  const copySingleQuestion = async (q: ClarificationQuestionRecord) => {
    try {
      await navigator.clipboard.writeText(q.question);
      onNotify('Question copied to clipboard.', 'success');
    } catch {
      onNotify('Unable to copy to clipboard.', 'error');
    }
  };

  const copyQuestionsBundle = async (onlyOpen: boolean) => {
    const list = project.clarifications.filter((q) =>
      onlyOpen ? !q.isResolved : true
    );
    if (list.length === 0) {
      onNotify('There are no questions to copy for this filter.', 'info');
      return;
    }

    const sections: string[] = [
      `Hi, before we finalize the brief for "${project.title}", could you clarify the following points?`,
      '',
    ];

    for (const group of PRIORITY_GROUPS) {
      const groupItems = list.filter((q) => q.priority === group.id);
      if (groupItems.length === 0) continue;
      sections.push(group.title.toUpperCase());
      groupItems.forEach((q, idx) => {
        sections.push(`${idx + 1}. ${q.question}`);
      });
      sections.push('');
    }

    try {
      await navigator.clipboard.writeText(sections.join('\n').trim());
      onNotify(
        onlyOpen
          ? `Copied ${list.length} open questions ready to paste.`
          : `Copied all ${list.length} questions ready to paste.`,
        'success'
      );
    } catch {
      onNotify('Unable to copy to clipboard.', 'error');
    }
  };

  const handleSaveQuestionEdit = async (q: ClarificationQuestionRecord) => {
    if (!editingText.trim()) return;
    setSavingId(q.id);
    try {
      await onUpdateClarification({
        clarificationId: q.id,
        question: editingText.trim(),
      });
      setEditingId(null);
      onNotify('Clarification question updated.', 'success');
    } finally {
      setSavingId(null);
    }
  };

  const handleToggleResolved = async (q: ClarificationQuestionRecord) => {
    setSavingId(q.id);
    try {
      const answer = answerDrafts[q.id] ?? q.clientAnswer ?? null;
      await onUpdateClarification({
        clarificationId: q.id,
        isResolved: !q.isResolved,
        clientAnswer: answer,
      });
      onNotify(
        !q.isResolved
          ? 'Marked resolved and updated development readiness.'
          : 'Reopened clarification question.',
        'success'
      );
    } finally {
      setSavingId(null);
    }
  };

  const openRequirementEditor = (q: ClarificationQuestionRecord) => {
    const linked = q.requirementId ? requirementMap.get(q.requirementId) : null;
    if (!linked) return;
    setEditingReqForQId(q.id);
    setReqTitleDraft(linked.title);
    setReqDescDraft(linked.description);
    setReqStatusDraft(linked.status);
  };

  const handleSaveLinkedRequirement = async (q: ClarificationQuestionRecord) => {
    if (!q.requirementId) return;
    setSavingId(q.id);
    try {
      const answer = answerDrafts[q.id] ?? q.clientAnswer ?? null;
      await onUpdateClarification({
        clarificationId: q.id,
        isResolved: true,
        clientAnswer: answer,
        relatedRequirementUpdate: {
          requirementId: q.requirementId,
          title: reqTitleDraft.trim() || undefined,
          description: reqDescDraft.trim() || undefined,
          status: reqStatusDraft,
        },
      });
      setEditingReqForQId(null);
      onNotify('Updated related requirement and recalculated readiness.', 'success');
    } finally {
      setSavingId(null);
    }
  };

  const totalCount = project.clarifications.length;
  const resolvedCount = project.clarifications.filter((q) => q.isResolved).length;

  return (
    <div className="max-w-[1100px] mx-auto py-6 px-4 sm:px-6 space-y-6">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-start md:justify-between gap-4">
        <div className="space-y-1.5">
          <div className="flex items-center gap-2 text-xs text-[#64748B]">
            <span>Client Clarification &amp; Collaboration</span>
            <span aria-hidden="true">·</span>
            <span className="tabular-nums">
              {resolvedCount} of {totalCount} resolved
            </span>
          </div>
          <h1 className="text-2xl font-bold tracking-tight text-[#0F172A]">
            Clarification Questions
          </h1>
          <p className="text-sm text-[#475569] max-w-2xl">
            Edit questions, copy them to send manually through your preferred email
            or chat tool, and record client answers to update requirements and
            project readiness.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => copyQuestionsBundle(true)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-[#0F172A] bg-white border border-[#E6E2EE] hover:bg-[#F3F1F7] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Copy className="w-3.5 h-3.5" />
            Copy Open Questions
          </button>
          <button
            type="button"
            onClick={() => copyQuestionsBundle(false)}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#4C1D95] hover:bg-[#3B0764] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Copy className="w-3.5 h-3.5" />
            Copy All Questions
          </button>
        </div>
      </div>

      {/* Live Development Readiness Banner */}
      <ReadinessBanner
        status={project.readinessStatus}
        blockingDecisions={project.blockingDecisions}
      />

      {/* Filter Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 bg-white border border-[#E6E2EE] rounded-xl px-4 py-3">
        <div className="flex items-center gap-1 p-1 bg-[#F3F1F7] rounded-lg self-start overflow-x-auto">
          {(['all', 'critical', 'important', 'optional'] as const).map((level) => (
            <button
              key={level}
              type="button"
              onClick={() => onChangePriorityFilter(level)}
              className={`px-3 py-1 text-xs font-semibold rounded-md capitalize transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                priorityFilter === level
                  ? 'bg-white text-[#4C1D95] shadow-sm'
                  : 'text-[#475569] hover:text-[#0F172A]'
              }`}
            >
              {level === 'all' ? 'All Priorities' : level}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-1 p-1 bg-[#F3F1F7] rounded-lg self-start">
          {(['all', 'open', 'resolved'] as const).map((state) => (
            <button
              key={state}
              type="button"
              onClick={() => onChangeStateFilter(state)}
              className={`px-3 py-1 text-xs font-semibold rounded-md capitalize transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                stateFilter === state
                  ? 'bg-white text-[#0F172A] shadow-sm'
                  : 'text-[#475569] hover:text-[#0F172A]'
              }`}
            >
              {state}
            </button>
          ))}
        </div>
      </div>

      {/* Priority Groups */}
      <div className="space-y-6">
        {PRIORITY_GROUPS.map((group) => {
          const items = filteredQuestions.filter((q) => q.priority === group.id);
          if (priorityFilter !== 'all' && priorityFilter !== group.id) return null;
          if (items.length === 0) return null;

          return (
            <section
              key={group.id}
              className="rounded-2xl bg-white border border-[#E6E2EE] overflow-hidden"
            >
              <div className="px-5 py-4 border-b border-[#E6E2EE] bg-[#FAF9FC]">
                <div className="flex items-center justify-between gap-4">
                  <h2 className={`text-sm font-semibold ${group.accentClass}`}>
                    {group.title}
                  </h2>
                  <span className="text-xs font-mono text-[#64748B] tabular-nums">
                    {items.length} {items.length === 1 ? 'question' : 'questions'}
                  </span>
                </div>
                <p className="text-xs text-[#64748B] mt-0.5">{group.subtitle}</p>
              </div>

              <div className="divide-y divide-[#E6E2EE]">
                {items.map((q) => {
                  const isEditing = editingId === q.id;
                  const linkedReq = q.requirementId
                    ? requirementMap.get(q.requirementId)
                    : null;
                  const isEditingReq = editingReqForQId === q.id;

                  return (
                    <div
                      key={q.id}
                      className={`p-5 space-y-3 transition-colors ${
                        q.isResolved ? 'bg-[#FAF9FC]/70' : 'bg-white'
                      }`}
                    >
                      <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3">
                        <div className="flex-1 space-y-1.5">
                          {isEditing ? (
                            <div className="space-y-2">
                              <textarea
                                rows={2}
                                value={editingText}
                                onChange={(e) => setEditingText(e.target.value)}
                                className="w-full rounded-lg border border-[#4C1D95] bg-white px-3 py-2 text-sm text-[#0F172A] focus:outline-none"
                              />
                              <div className="flex items-center gap-2">
                                <button
                                  type="button"
                                  disabled={savingId === q.id}
                                  onClick={() => handleSaveQuestionEdit(q)}
                                  className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-white bg-[#4C1D95] hover:bg-[#3B0764] rounded-md cursor-pointer"
                                >
                                  <Save className="w-3 h-3" />
                                  Save Question
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setEditingId(null)}
                                  className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-[#475569] hover:text-[#0F172A] cursor-pointer"
                                >
                                  <X className="w-3 h-3" />
                                  Cancel
                                </button>
                              </div>
                            </div>
                          ) : (
                            <h3
                              className={`text-base font-semibold leading-snug ${
                                q.isResolved
                                  ? 'line-through text-[#64748B]'
                                  : 'text-[#0F172A]'
                              }`}
                            >
                              {q.question}
                            </h3>
                          )}

                          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-[#64748B]">
                            <span>
                              Related:{' '}
                              <strong className="font-medium text-[#334155]">
                                {q.relatedRequirement}
                              </strong>
                            </span>
                            <span aria-hidden="true">·</span>
                            <span className={`font-medium capitalize ${group.accentClass}`}>
                              {q.priority}
                            </span>
                            <span aria-hidden="true">·</span>
                            <span>{q.priorityReason}</span>
                          </div>
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          {!isEditing && (
                            <button
                              type="button"
                              onClick={() => {
                                setEditingId(q.id);
                                setEditingText(q.question);
                              }}
                              title="Edit question text"
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-[#334155] bg-white border border-[#E6E2EE] hover:bg-[#F3F1F7] rounded-lg transition-colors cursor-pointer"
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                              Edit
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => copySingleQuestion(q)}
                            title="Copy question"
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-[#334155] bg-white border border-[#E6E2EE] hover:bg-[#F3F1F7] rounded-lg transition-colors cursor-pointer"
                          >
                            <Copy className="w-3.5 h-3.5" />
                            Copy
                          </button>
                          <button
                            type="button"
                            disabled={savingId === q.id}
                            onClick={() => handleToggleResolved(q)}
                            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
                              q.isResolved
                                ? 'bg-[#F0FDF4] text-[#15803D] border border-[#BBF7D0]'
                                : 'bg-[#FAF9FC] text-[#0F172A] border border-[#E6E2EE] hover:bg-[#EDE9FE] hover:text-[#4C1D95]'
                            }`}
                          >
                            {q.isResolved ? (
                              <>
                                <CheckCircle2 className="w-3.5 h-3.5" />
                                Resolved
                              </>
                            ) : (
                              <>
                                <Circle className="w-3.5 h-3.5" />
                                Mark Resolved
                              </>
                            )}
                          </button>
                        </div>
                      </div>

                      <p className="text-sm text-[#475569] leading-relaxed">
                        <span className="font-medium text-[#0F172A]">
                          Why this question matters:{' '}
                        </span>
                        {q.whyItMatters}
                      </p>

                      {/* Client Answer Capture + Manual Related Requirement Update */}
                      <div className="pt-2 flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
                        <input
                          type="text"
                          value={answerDrafts[q.id] ?? q.clientAnswer ?? ''}
                          onChange={(e) =>
                            setAnswerDrafts((prev) => ({
                              ...prev,
                              [q.id]: e.target.value,
                            }))
                          }
                          placeholder="Record client's answer once received..."
                          className="flex-1 rounded-lg border border-[#E6E2EE] bg-[#FAF9FC] px-3 py-1.5 text-xs text-[#0F172A] placeholder:text-[#94A3B8] focus:bg-white focus:border-[#4C1D95] focus:outline-none"
                        />
                        {linkedReq && (
                          <button
                            type="button"
                            onClick={() =>
                              isEditingReq
                                ? setEditingReqForQId(null)
                                : openRequirementEditor(q)
                            }
                            className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-[#4C1D95] bg-[#EDE9FE] hover:bg-[#DDD6FE] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                          >
                            <SlidersHorizontal className="w-3.5 h-3.5" />
                            Update Related Requirement
                          </button>
                        )}
                      </div>

                      {/* Manual Requirement Update Panel */}
                      {isEditingReq && linkedReq && (
                        <div className="mt-2 rounded-xl bg-[#FAF9FC] border border-[#E6E2EE] p-4 space-y-3">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-semibold text-[#0F172A]">
                              Manually Update Linked Requirement (Human Review)
                            </span>
                            <span className="text-xs text-[#64748B]">
                              Current status: {linkedReq.status}
                            </span>
                          </div>
                          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                            <input
                              type="text"
                              value={reqTitleDraft}
                              onChange={(e) => setReqTitleDraft(e.target.value)}
                              className="sm:col-span-2 rounded-lg border border-[#E6E2EE] bg-white px-3 py-1.5 text-xs text-[#0F172A] focus:border-[#4C1D95] focus:outline-none"
                            />
                            <select
                              value={reqStatusDraft}
                              onChange={(e) =>
                                setReqStatusDraft(
                                  e.target.value as RequirementStatus
                                )
                              }
                              className="rounded-lg border border-[#E6E2EE] bg-white px-3 py-1.5 text-xs font-medium text-[#0F172A] focus:border-[#4C1D95] focus:outline-none"
                            >
                              <option value="confirmed">Mark Confirmed</option>
                              <option value="unclear">Keep Unclear</option>
                              <option value="missing">Keep Missing</option>
                            </select>
                          </div>
                          <textarea
                            rows={2}
                            value={reqDescDraft}
                            onChange={(e) => setReqDescDraft(e.target.value)}
                            className="w-full rounded-lg border border-[#E6E2EE] bg-white px-3 py-2 text-xs text-[#334155] focus:border-[#4C1D95] focus:outline-none"
                          />
                          <div className="flex items-center justify-end gap-2">
                            <button
                              type="button"
                              onClick={() => setEditingReqForQId(null)}
                              className="px-3 py-1.5 text-xs font-medium text-[#475569] hover:text-[#0F172A] cursor-pointer"
                            >
                              Cancel
                            </button>
                            <button
                              type="button"
                              disabled={savingId === q.id}
                              onClick={() => handleSaveLinkedRequirement(q)}
                              className="px-3.5 py-1.5 text-xs font-semibold text-white bg-[#4C1D95] hover:bg-[#3B0764] rounded-lg cursor-pointer"
                            >
                              Save Requirement &amp; Resolve
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </section>
          );
        })}

        {filteredQuestions.length === 0 && (
          <div className="rounded-2xl bg-white border border-[#E6E2EE] p-10 text-center space-y-1.5">
            <p className="text-sm font-semibold text-[#0F172A]">
              No clarification questions match this filter
            </p>
            <p className="text-xs text-[#64748B]">
              Try switching priority or status filters above to inspect other items.
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
