import { useState } from 'react';
import {
  Check,
  History,
  Plus,
  Quote,
  ShieldCheck,
  X,
} from 'lucide-react';
import type {
  DecisionType,
  ProjectDecisionHistoryRecord,
  ProjectDecisionRecord,
} from '../../types/knowledge.ts';

interface DecisionsPanelProps {
  decisions: ProjectDecisionRecord[];
  onCreateDecision: (payload: {
    title: string;
    description: string;
    decisionType: DecisionType;
    decisionMaker?: string;
    reason?: string;
  }) => Promise<void>;
  onUpdateDecision: (
    decisionId: number,
    payload: {
      action: 'approve' | 'reject' | 'supersede' | 'reset_pending';
      reason?: string;
    }
  ) => Promise<void>;
  onLoadHistory: (decisionId: number) => Promise<ProjectDecisionHistoryRecord[]>;
}

const STATUS_BADGE: Record<string, string> = {
  approved: 'bg-[#F0FDF4] text-[#15803D] border-[#BBF7D0]',
  rejected: 'bg-[#FEF2F2] text-[#B91C1C] border-[#FECACA]',
  superseded: 'bg-[#F1F5F9] text-[#475569] border-[#CBD5E1]',
  pending: 'bg-[#FFFBEB] text-[#B45309] border-[#FDE68A]',
};

export function DecisionsPanel({
  decisions,
  onCreateDecision,
  onUpdateDecision,
  onLoadHistory,
}: DecisionsPanelProps) {
  const [showCreate, setShowCreate] = useState(false);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [decisionType, setDecisionType] = useState<DecisionType>('scope');
  const [maker, setMaker] = useState('');
  const [reason, setReason] = useState('');
  const [creating, setCreating] = useState(false);

  const [busyId, setBusyId] = useState<number | null>(null);
  const [noteDrafts, setNoteDrafts] = useState<Record<number, string>>({});
  const [historyMap, setHistoryMap] = useState<
    Record<number, ProjectDecisionHistoryRecord[]>
  >({});

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || description.trim().length < 4) return;
    setCreating(true);
    try {
      await onCreateDecision({
        title: title.trim(),
        description: description.trim(),
        decisionType,
        decisionMaker: maker.trim() || undefined,
        reason: reason.trim() || undefined,
      });
      setTitle('');
      setDescription('');
      setMaker('');
      setReason('');
      setShowCreate(false);
    } finally {
      setCreating(false);
    }
  };

  const handleAction = async (
    decisionId: number,
    action: 'approve' | 'reject' | 'supersede' | 'reset_pending'
  ) => {
    setBusyId(decisionId);
    try {
      await onUpdateDecision(decisionId, {
        action,
        reason: noteDrafts[decisionId]?.trim() || undefined,
      });
    } finally {
      setBusyId(null);
    }
  };

  const toggleHistory = async (decisionId: number) => {
    if (historyMap[decisionId]) {
      setHistoryMap((prev) => {
        const next = { ...prev };
        delete next[decisionId];
        return next;
      });
      return;
    }
    const hist = await onLoadHistory(decisionId);
    setHistoryMap((prev) => ({ ...prev, [decisionId]: hist }));
  };

  return (
    <div className="rounded-2xl bg-white border border-[#E6E2EE] p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-sm font-semibold text-[#0F172A] flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-[#4C1D95]" />
            Centralized Decision History ({decisions.length})
          </h3>
          <p className="text-xs text-[#64748B]">
            Audit-safe record of pending proposals, approved client decisions, rejected proposals, and superseded decisions.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setShowCreate((p) => !p)}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[#4C1D95] hover:bg-[#3B0764] rounded-xl cursor-pointer"
        >
          <Plus className="w-3.5 h-3.5" />
          Record Decision
        </button>
      </div>

      {showCreate && (
        <form
          onSubmit={handleCreate}
          className="rounded-xl bg-[#FAF9FC] border border-[#E6E2EE] p-4 space-y-3"
        >
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            <input
              type="text"
              required
              placeholder="Decision title..."
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="px-3 py-2 text-xs bg-white border border-[#E6E2EE] rounded-lg"
            />
            <select
              value={decisionType}
              onChange={(e) => setDecisionType(e.target.value as DecisionType)}
              className="px-3 py-2 text-xs bg-white border border-[#E6E2EE] rounded-lg"
            >
              <option value="scope">Scope</option>
              <option value="technical">Technical</option>
              <option value="timeline">Timeline</option>
              <option value="budget">Budget</option>
              <option value="conflict_resolution">Conflict Resolution</option>
              <option value="clarification">Clarification</option>
            </select>
            <input
              type="text"
              placeholder="Decision maker (e.g. Client)"
              value={maker}
              onChange={(e) => setMaker(e.target.value)}
              className="px-3 py-2 text-xs bg-white border border-[#E6E2EE] rounded-lg"
            />
          </div>
          <textarea
            rows={2}
            required
            placeholder="Decision description and context..."
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            className="w-full px-3 py-2 text-xs bg-white border border-[#E6E2EE] rounded-lg"
          />
          <input
            type="text"
            placeholder="Reason / rationale (optional)"
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            className="w-full px-3 py-2 text-xs bg-white border border-[#E6E2EE] rounded-lg"
          />
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowCreate(false)}
              className="px-3 py-1.5 text-xs text-[#475569] cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={creating}
              className="px-4 py-1.5 text-xs font-semibold text-white bg-[#4C1D95] rounded-lg cursor-pointer"
            >
              {creating ? 'Saving...' : 'Save Decision'}
            </button>
          </div>
        </form>
      )}

      {decisions.length === 0 ? (
        <div className="rounded-xl bg-[#FAF9FC] border border-[#E6E2EE] p-4 text-xs text-[#64748B]">
          No project decisions recorded yet.
        </div>
      ) : (
        <div className="space-y-3">
          {decisions.map((dec) => {
            const history = historyMap[dec.id];
            return (
              <div
                key={dec.id}
                className="rounded-xl border border-[#E6E2EE] bg-[#FAF9FC] p-4 space-y-2.5"
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="space-y-0.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`text-[11px] font-semibold px-2.5 py-0.5 rounded-full border capitalize ${
                          STATUS_BADGE[dec.status] || STATUS_BADGE.pending
                        }`}
                      >
                        {dec.status}
                      </span>
                      <span className="text-[11px] px-2 py-0.5 rounded-full bg-white border border-[#E6E2EE] text-[#475569]">
                        {dec.decisionType.replace('_', ' ')} · v{dec.version}
                      </span>
                      {dec.relatedRequirementTitle && (
                        <span className="text-[11px] text-[#4C1D95] font-medium">
                          Requirement: {dec.relatedRequirementTitle}
                        </span>
                      )}
                    </div>
                    <h4 className="text-sm font-semibold text-[#0F172A]">
                      {dec.title}
                    </h4>
                  </div>
                  <span className="text-[11px] text-[#64748B]">
                    {dec.sourceRef} ·{' '}
                    {new Date(dec.decidedAt ?? dec.createdAt).toLocaleDateString()}
                  </span>
                </div>

                <p className="text-xs text-[#334155] leading-relaxed">
                  {dec.description}
                </p>

                {dec.reason && (
                  <p className="text-xs text-[#475569]">
                    <strong>Reason:</strong> {dec.reason}
                  </p>
                )}

                {dec.sourceQuote && (
                  <div className="text-[11px] text-[#334155] flex items-start gap-1.5 bg-white px-2.5 py-1.5 rounded-lg border border-[#E6E2EE]">
                    <Quote className="w-3 h-3 text-[#4C1D95] shrink-0 mt-0.5" />
                    <span className="font-mono">&ldquo;{dec.sourceQuote}&rdquo;</span>
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#E6E2EE]">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <input
                      type="text"
                      placeholder="Optional note for decision change..."
                      value={noteDrafts[dec.id] ?? ''}
                      onChange={(e) =>
                        setNoteDrafts((prev) => ({
                          ...prev,
                          [dec.id]: e.target.value,
                        }))
                      }
                      className="px-2.5 py-1 text-xs bg-white border border-[#E6E2EE] rounded-lg"
                    />
                    {dec.status !== 'approved' && (
                      <button
                        type="button"
                        disabled={busyId === dec.id}
                        onClick={() => handleAction(dec.id, 'approve')}
                        className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-[#15803D] bg-[#F0FDF4] border border-[#BBF7D0] rounded-lg cursor-pointer"
                      >
                        <Check className="w-3 h-3" />
                        Approve
                      </button>
                    )}
                    {dec.status !== 'rejected' && (
                      <button
                        type="button"
                        disabled={busyId === dec.id}
                        onClick={() => handleAction(dec.id, 'reject')}
                        className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-[#B91C1C] bg-[#FEF2F2] border border-[#FECACA] rounded-lg cursor-pointer"
                      >
                        <X className="w-3 h-3" />
                        Reject
                      </button>
                    )}
                    {dec.status !== 'superseded' && (
                      <button
                        type="button"
                        disabled={busyId === dec.id}
                        onClick={() => handleAction(dec.id, 'supersede')}
                        className="px-2.5 py-1 text-xs font-medium text-[#475569] bg-white border border-[#E6E2EE] rounded-lg cursor-pointer"
                      >
                        Mark Superseded
                      </button>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => toggleHistory(dec.id)}
                    className="inline-flex items-center gap-1 text-xs font-medium text-[#4C1D95] hover:underline cursor-pointer"
                  >
                    <History className="w-3.5 h-3.5" />
                    {history ? 'Hide History' : 'History'}
                  </button>
                </div>

                {history && (
                  <div className="rounded-lg bg-white border border-[#E6E2EE] p-3 space-y-2">
                    <div className="text-[11px] font-semibold text-[#0F172A]">
                      Historical Decision Versions
                    </div>
                    {history.map((h) => (
                      <div
                        key={h.id}
                        className="text-[11px] border-t border-[#F1EEF7] pt-1.5 flex flex-wrap justify-between gap-2"
                      >
                        <span>
                          <strong>v{h.versionNumber}</strong> ({h.status}) — {h.title}
                          {h.reason ? ` · ${h.reason}` : ''}
                        </span>
                        <span className="text-[#64748B]">
                          {h.changedByLabel} · {new Date(h.createdAt).toLocaleString()}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
