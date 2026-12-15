import { useState } from 'react';
import {
  AlertTriangle,
  Calendar,
  CheckSquare,
  Plus,
  Quote,
  User,
} from 'lucide-react';
import type {
  ActionItemPriority,
  ActionItemStatus,
  ProjectActionItemRecord,
} from '../../types/knowledge.ts';

interface ActionItemsPanelProps {
  actionItems: ProjectActionItemRecord[];
  onCreateActionItem: (payload: {
    task: string;
    owner?: string;
    deadline?: string;
    dueDateIso?: string;
    priority: ActionItemPriority;
  }) => Promise<void>;
  onUpdateActionItem: (
    actionItemId: number,
    payload: {
      status?: ActionItemStatus;
      priority?: ActionItemPriority;
      owner?: string;
      deadline?: string;
    }
  ) => Promise<void>;
}

const STATUS_STYLE: Record<ActionItemStatus, string> = {
  pending: 'bg-[#FFFBEB] text-[#B45309] border-[#FDE68A]',
  in_progress: 'bg-[#EFF6FF] text-[#1D4ED8] border-[#BFDBFE]',
  completed: 'bg-[#F0FDF4] text-[#15803D] border-[#BBF7D0]',
  blocked: 'bg-[#FEF2F2] text-[#B91C1C] border-[#FECACA]',
};

export function ActionItemsPanel({
  actionItems,
  onCreateActionItem,
  onUpdateActionItem,
}: ActionItemsPanelProps) {
  const [showAdd, setShowAdd] = useState(false);
  const [task, setTask] = useState('');
  const [owner, setOwner] = useState('');
  const [deadline, setDeadline] = useState('');
  const [dueDateIso, setDueDateIso] = useState('');
  const [priority, setPriority] = useState<ActionItemPriority>('medium');
  const [saving, setSaving] = useState(false);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (task.trim().length < 3) return;
    setSaving(true);
    try {
      await onCreateActionItem({
        task: task.trim(),
        owner: owner.trim() || undefined,
        deadline: deadline.trim() || undefined,
        dueDateIso: dueDateIso.trim() || undefined,
        priority,
      });
      setTask('');
      setOwner('');
      setDeadline('');
      setDueDateIso('');
      setShowAdd(false);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="rounded-2xl bg-white border border-[#E6E2EE] p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-sm font-semibold text-[#0F172A] flex items-center gap-2">
            <CheckSquare className="w-4 h-4 text-[#4C1D95]" />
            Action Items & Deadline Tracking ({actionItems.length})
          </h3>
          <p className="text-xs text-[#64748B]">
            Tracks explicit owners and deadlines extracted from meetings or project notes. Ambiguous deadlines are flagged for clarification rather than guessed.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setShowAdd((p) => !p)}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[#4C1D95] hover:bg-[#3B0764] rounded-xl cursor-pointer"
        >
          <Plus className="w-3.5 h-3.5" />
          Add Action Item
        </button>
      </div>

      {showAdd && (
        <form
          onSubmit={handleCreate}
          className="rounded-xl bg-[#FAF9FC] border border-[#E6E2EE] p-4 space-y-3"
        >
          <input
            type="text"
            required
            placeholder="Action item task (e.g., Share product catalog images)..."
            value={task}
            onChange={(e) => setTask(e.target.value)}
            className="w-full px-3 py-2 text-xs bg-white border border-[#E6E2EE] rounded-lg"
          />
          <div className="grid grid-cols-1 sm:grid-cols-4 gap-2.5">
            <input
              type="text"
              placeholder="Assigned owner (e.g. Rahul)"
              value={owner}
              onChange={(e) => setOwner(e.target.value)}
              className="px-3 py-2 text-xs bg-white border border-[#E6E2EE] rounded-lg"
            />
            <input
              type="text"
              placeholder="Stated deadline (e.g. by Friday)"
              value={deadline}
              onChange={(e) => setDeadline(e.target.value)}
              className="px-3 py-2 text-xs bg-white border border-[#E6E2EE] rounded-lg"
            />
            <input
              type="date"
              value={dueDateIso}
              onChange={(e) => setDueDateIso(e.target.value)}
              className="px-3 py-2 text-xs bg-white border border-[#E6E2EE] rounded-lg"
            />
            <select
              value={priority}
              onChange={(e) => setPriority(e.target.value as ActionItemPriority)}
              className="px-3 py-2 text-xs bg-white border border-[#E6E2EE] rounded-lg"
            >
              <option value="high">High priority</option>
              <option value="medium">Medium priority</option>
              <option value="low">Low priority</option>
            </select>
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowAdd(false)}
              className="px-3 py-1.5 text-xs text-[#475569] cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-4 py-1.5 text-xs font-semibold text-white bg-[#4C1D95] rounded-lg cursor-pointer"
            >
              {saving ? 'Saving...' : 'Save Action Item'}
            </button>
          </div>
        </form>
      )}

      {actionItems.length === 0 ? (
        <div className="rounded-xl bg-[#FAF9FC] border border-[#E6E2EE] p-4 text-xs text-[#64748B]">
          No action items linked to this project yet.
        </div>
      ) : (
        <div className="space-y-3">
          {actionItems.map((item) => (
            <div
              key={item.id}
              className="rounded-xl border border-[#E6E2EE] bg-[#FAF9FC] p-4 space-y-2"
            >
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={`text-[10px] font-semibold px-2 py-0.5 rounded-full border capitalize ${
                        STATUS_STYLE[item.status]
                      }`}
                    >
                      {item.status.replace('_', ' ')}
                    </span>
                    <span className="text-[10px] font-medium px-2 py-0.5 rounded-full bg-white border border-[#E6E2EE] text-[#475569] capitalize">
                      {item.priority} priority
                      {item.isAiSuggestion ? ' (AI Suggested)' : ''}
                    </span>
                    {item.needsDeadlineClarification && (
                      <span className="inline-flex items-center gap-1 text-[10px] font-semibold px-2 py-0.5 rounded-full bg-[#FFFBEB] text-[#B45309] border border-[#FDE68A]">
                        <AlertTriangle className="w-3 h-3" />
                        Clarify exact due date
                      </span>
                    )}
                  </div>
                  <div className="text-sm font-semibold text-[#0F172A]">
                    {item.task}
                  </div>
                </div>

                <select
                  aria-label={`Status for ${item.task}`}
                  value={item.status}
                  onChange={(e) =>
                    onUpdateActionItem(item.id, {
                      status: e.target.value as ActionItemStatus,
                    })
                  }
                  className="px-2.5 py-1.5 text-xs font-medium bg-white border border-[#E6E2EE] rounded-lg cursor-pointer self-start sm:self-auto"
                >
                  <option value="pending">Pending</option>
                  <option value="in_progress">In Progress</option>
                  <option value="completed">Completed</option>
                  <option value="blocked">Blocked</option>
                </select>
              </div>

              <div className="flex flex-wrap items-center gap-4 text-xs text-[#475569]">
                <span className="inline-flex items-center gap-1">
                  <User className="w-3.5 h-3.5 text-[#64748B]" />
                  {item.owner || 'Unassigned'}
                </span>
                <span className="inline-flex items-center gap-1">
                  <Calendar className="w-3.5 h-3.5 text-[#64748B]" />
                  {item.dueDateIso
                    ? `${item.dueDateIso}${item.deadline ? ` (${item.deadline})` : ''}`
                    : item.deadline || 'No deadline specified'}
                </span>
                {item.meetingTitle && (
                  <span className="text-[#4C1D95] font-medium">
                    Meeting: {item.meetingTitle}
                    {item.timestamp ? ` @ ${item.timestamp}` : ''}
                  </span>
                )}
              </div>

              {item.evidenceQuote && (
                <div className="text-[11px] text-[#334155] flex items-start gap-1.5 bg-white px-2.5 py-1.5 rounded-lg border border-[#E6E2EE]">
                  <Quote className="w-3 h-3 text-[#4C1D95] shrink-0 mt-0.5" />
                  <span className="font-mono">&ldquo;{item.evidenceQuote}&rdquo;</span>
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
