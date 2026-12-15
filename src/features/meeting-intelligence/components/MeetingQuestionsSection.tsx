import { useState } from 'react';
import {
  CheckCircle2,
  Circle,
  Copy,
  Edit3,
  Save,
  Trash2,
  X,
} from 'lucide-react';
import type { MeetingClarificationQuestionRecord } from '../../../types/meetings.ts';
import type { ClarificationPriority } from '../types/meeting.types.ts';

interface MeetingQuestionsSectionProps {
  meetingId: number;
  meetingTitle: string;
  meetingDate: string;
  allQuestions: MeetingClarificationQuestionRecord[];
  visibleQuestions: MeetingClarificationQuestionRecord[];
  questionPriorityFilter: 'all' | ClarificationPriority;
  questionStatusFilter: 'all' | 'pending' | 'resolved';
  selectedQIds: number[];
  onChangePriorityFilter: (val: 'all' | ClarificationPriority) => void;
  onChangeStatusFilter: (val: 'all' | 'pending' | 'resolved') => void;
  onToggleQuestionSelection: (qId: number) => void;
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
  onNotify: (message: string, tone: 'success' | 'error' | 'info') => void;
}

export function MeetingQuestionsSection({
  meetingId,
  meetingTitle,
  meetingDate,
  allQuestions,
  visibleQuestions,
  questionPriorityFilter,
  questionStatusFilter,
  selectedQIds,
  onChangePriorityFilter,
  onChangeStatusFilter,
  onToggleQuestionSelection,
  onUpdateQuestion,
  onDeleteQuestion,
  onNotify,
}: MeetingQuestionsSectionProps) {
  const [editingQId, setEditingQId] = useState<number | null>(null);
  const [editingQText, setEditingQText] = useState('');
  const [answerDrafts, setAnswerDrafts] = useState<Record<number, string>>({});
  const [busyQuestionId, setBusyQuestionId] = useState<number | null>(null);

  const handleCopyAllPending = async () => {
    const pending = allQuestions.filter((q) => q.status === 'pending');
    if (pending.length === 0) {
      onNotify('No pending questions to copy.', 'info');
      return;
    }
    const text = [
      `Follow-up questions from "${meetingTitle}" (${meetingDate}):`,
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

  return (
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
              onChangePriorityFilter(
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
              onChangeStatusFilter(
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
            onClick={handleCopyAllPending}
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
                      onChange={() => onToggleQuestionSelection(q.id)}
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
                                  await onUpdateQuestion(meetingId, q.id, {
                                    question: editingQText.trim(),
                                  });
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
                        <span className="capitalize">Status: {q.status}</span>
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
                          await onUpdateQuestion(meetingId, q.id, {
                            status:
                              q.status === 'resolved' ? 'pending' : 'resolved',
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
                          await onDeleteQuestion(meetingId, q.id);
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
  );
}
