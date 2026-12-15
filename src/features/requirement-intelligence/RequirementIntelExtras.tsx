import { useState } from 'react';
import {
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Edit3,
  History,
  ListChecks,
  Loader2,
  ShieldCheck,
  Sparkles,
  X,
} from 'lucide-react';
import type {
  AcceptanceCriterionRecord,
  RequirementApprovalStatus,
  RequirementRecord,
  RequirementSourceType,
  RequirementVersionRecord,
} from '../../types/briefready.ts';

interface RequirementIntelExtrasProps {
  requirement: RequirementRecord;
  criteria: AcceptanceCriterionRecord[];
  busy: boolean;
  onDecision: (
    requirementId: number,
    action: 'approve' | 'reject' | 'propose' | 'reset_review',
    reason?: string
  ) => Promise<void>;
  onGenerateCriteria: (requirementId: number, force?: boolean) => Promise<void>;
  onUpdateCriterion: (
    criterionId: number,
    updates: {
      criterionText?: string;
      approvalStatus?: 'ai_suggested' | 'approved' | 'rejected';
    }
  ) => Promise<void>;
  onLoadHistory: (requirementId: number) => Promise<RequirementVersionRecord[]>;
}

const SOURCE_TYPE_LABELS: Record<RequirementSourceType, string> = {
  client_message: 'Client Message',
  meeting_transcript: 'Meeting Transcript',
  uploaded_document: 'Uploaded Document',
  manual: 'Manual Entry',
  ai_suggestion: 'AI Suggestion',
};

const APPROVAL_BADGE_MAP: Record<
  RequirementApprovalStatus,
  { label: string; classes: string }
> = {
  ai_suggested: {
    label: 'AI Suggested',
    classes: 'bg-[#F5F3FF] text-[#4C1D95] border-[#DDD6FE]',
  },
  awaiting_review: {
    label: 'Awaiting Review',
    classes: 'bg-[#FFFBEB] text-[#B45309] border-[#FDE68A]',
  },
  approved: {
    label: 'Human Approved',
    classes: 'bg-[#F0FDF4] text-[#15803D] border-[#BBF7D0]',
  },
  rejected: {
    label: 'Rejected',
    classes: 'bg-[#FEF2F2] text-[#B91C1C] border-[#FECACA]',
  },
};

export function RequirementIntelExtras({
  requirement,
  criteria,
  busy,
  onDecision,
  onGenerateCriteria,
  onUpdateCriterion,
  onLoadHistory,
}: RequirementIntelExtrasProps) {
  const [showCriteria, setShowCriteria] = useState(false);
  const [showHistory, setShowHistory] = useState(false);
  const [loadingCriteria, setLoadingCriteria] = useState(false);
  const [loadingHistory, setLoadingHistory] = useState(false);
  const [historyItems, setHistoryItems] = useState<RequirementVersionRecord[] | null>(
    null
  );
  const [editingCriterionId, setEditingCriterionId] = useState<number | null>(null);
  const [criterionDraft, setCriterionDraft] = useState('');

  const approvalMeta =
    APPROVAL_BADGE_MAP[requirement.approvalStatus ?? 'awaiting_review'];
  const sourceLabel =
    SOURCE_TYPE_LABELS[requirement.sourceType ?? 'client_message'];

  const handleToggleHistory = async () => {
    const next = !showHistory;
    setShowHistory(next);
    if (next) {
      setLoadingHistory(true);
      try {
        const versions = await onLoadHistory(requirement.id);
        setHistoryItems(versions);
      } finally {
        setLoadingHistory(false);
      }
    }
  };

  const handleGenerate = async (force = false) => {
    setShowCriteria(true);
    setLoadingCriteria(true);
    try {
      await onGenerateCriteria(requirement.id, force);
    } finally {
      setLoadingCriteria(false);
    }
  };

  return (
    <div className="pt-3 mt-2 border-t border-[#F1EEF7] space-y-2.5">
      {/* Metadata & Human Approval Controls */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
          <span
            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full border font-medium ${approvalMeta.classes}`}
          >
            <ShieldCheck className="w-3 h-3" />
            {approvalMeta.label}
          </span>
          <span className="inline-flex items-center px-2 py-0.5 rounded-full bg-[#FAF9FC] border border-[#E6E2EE] text-[#475569] font-medium">
            {sourceLabel}
            {requirement.sourceAuthor ? ` · ${requirement.sourceAuthor}` : ''}
          </span>
          {typeof requirement.confidenceScore === 'number' && (
            <span className="inline-flex items-center px-2 py-0.5 rounded-full bg-[#FAF9FC] border border-[#E6E2EE] text-[#475569] font-mono">
              {requirement.confidenceScore}% confidence
            </span>
          )}
          <span className="inline-flex items-center px-2 py-0.5 rounded-full bg-[#FAF9FC] border border-[#E6E2EE] text-[#64748B] font-mono">
            v{requirement.version ?? 1}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {requirement.approvalStatus !== 'approved' && (
            <button
              type="button"
              disabled={busy}
              onClick={() => onDecision(requirement.id, 'approve', 'Approved by user in Workspace')}
              className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-[#15803D] bg-[#F0FDF4] hover:bg-[#DCFCE7] border border-[#BBF7D0] rounded-lg transition-colors disabled:opacity-50 cursor-pointer"
            >
              <Check className="w-3 h-3" />
              Approve
            </button>
          )}
          {requirement.approvalStatus !== 'rejected' && (
            <button
              type="button"
              disabled={busy}
              onClick={() => onDecision(requirement.id, 'reject', 'Rejected during requirement review')}
              className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-[#B91C1C] bg-[#FEF2F2] hover:bg-[#FEE2E2] border border-[#FECACA] rounded-lg transition-colors disabled:opacity-50 cursor-pointer"
            >
              <X className="w-3 h-3" />
              Reject
            </button>
          )}

          <button
            type="button"
            onClick={() => setShowCriteria((prev) => !prev)}
            className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium text-[#4C1D95] bg-[#F5F3FF] hover:bg-[#EDE9FE] border border-[#DDD6FE] rounded-lg transition-colors cursor-pointer"
          >
            <ListChecks className="w-3 h-3" />
            Acceptance Criteria ({criteria.length})
            {showCriteria ? (
              <ChevronUp className="w-3 h-3" />
            ) : (
              <ChevronDown className="w-3 h-3" />
            )}
          </button>

          <button
            type="button"
            onClick={handleToggleHistory}
            className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium text-[#475569] bg-white hover:bg-[#F3F1F7] border border-[#E6E2EE] rounded-lg transition-colors cursor-pointer"
          >
            <History className="w-3 h-3" />
            History
          </button>
        </div>
      </div>

      {/* Expandable Acceptance Criteria */}
      {showCriteria && (
        <div className="rounded-xl bg-[#FAF9FC] border border-[#E6E2EE] p-3.5 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-semibold text-[#0F172A]">
              <ListChecks className="w-3.5 h-3.5 text-[#4C1D95]" />
              <span>Testable Acceptance Criteria</span>
              <span className="text-[10px] font-normal text-[#64748B]">
                (AI-suggested items require approval before becoming client-approved scope)
              </span>
            </div>
            <button
              type="button"
              disabled={loadingCriteria}
              onClick={() => handleGenerate(criteria.length > 0)}
              className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-white bg-[#4C1D95] hover:bg-[#3B0764] rounded-lg disabled:opacity-50 cursor-pointer"
            >
              {loadingCriteria ? (
                <Loader2 className="w-3 h-3 animate-spin" />
              ) : (
                <Sparkles className="w-3 h-3" />
              )}
              {criteria.length > 0 ? 'Regenerate Criteria' : 'Generate Criteria'}
            </button>
          </div>

          {loadingCriteria && criteria.length === 0 ? (
            <div className="text-xs text-[#64748B] flex items-center gap-2 py-2">
              <Loader2 className="w-3.5 h-3.5 animate-spin text-[#4C1D95]" />
              Generating testable acceptance criteria...
            </div>
          ) : criteria.length === 0 ? (
            <p className="text-xs text-[#64748B]">
              No acceptance criteria generated yet. Click &ldquo;Generate Criteria&rdquo; to create testable criteria linked to this requirement.
            </p>
          ) : (
            <ul className="space-y-2">
              {criteria.map((c, idx) => {
                const isEditing = editingCriterionId === c.id;
                const badge =
                  c.approvalStatus === 'approved'
                    ? 'bg-[#F0FDF4] text-[#15803D] border-[#BBF7D0]'
                    : c.approvalStatus === 'rejected'
                      ? 'bg-[#FEF2F2] text-[#B91C1C] border-[#FECACA]'
                      : 'bg-[#F5F3FF] text-[#4C1D95] border-[#DDD6FE]';
                const statusText =
                  c.approvalStatus === 'approved'
                    ? 'Approved'
                    : c.approvalStatus === 'rejected'
                      ? 'Rejected'
                      : 'AI Suggestion';

                return (
                  <li
                    key={c.id}
                    className="rounded-lg bg-white border border-[#E6E2EE] p-2.5 space-y-2"
                  >
                    {isEditing ? (
                      <div className="space-y-2">
                        <textarea
                          rows={2}
                          value={criterionDraft}
                          onChange={(e) => setCriterionDraft(e.target.value)}
                          className="w-full px-2.5 py-1.5 text-xs border border-[#E6E2EE] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#4C1D95]/20"
                        />
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={async () => {
                              await onUpdateCriterion(c.id, {
                                criterionText: criterionDraft.trim(),
                              });
                              setEditingCriterionId(null);
                            }}
                            className="px-2.5 py-1 text-[11px] font-semibold text-white bg-[#4C1D95] rounded-md cursor-pointer"
                          >
                            Save
                          </button>
                          <button
                            type="button"
                            onClick={() => setEditingCriterionId(null)}
                            className="px-2.5 py-1 text-[11px] font-medium text-[#475569] bg-[#F3F1F7] rounded-md cursor-pointer"
                          >
                            Cancel
                          </button>
                        </div>
                      </div>
                    ) : (
                      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2">
                        <div className="text-xs text-[#1E293B] leading-relaxed">
                          <span className="font-mono text-[#64748B] mr-1.5">
                            {idx + 1}.
                          </span>
                          {c.criterionText}
                        </div>
                        <div className="flex items-center gap-1 shrink-0">
                          <span
                            className={`px-2 py-0.5 text-[10px] font-semibold rounded-full border ${badge}`}
                          >
                            {statusText}
                          </span>
                          <button
                            type="button"
                            title="Edit criterion"
                            onClick={() => {
                              setEditingCriterionId(c.id);
                              setCriterionDraft(c.criterionText);
                            }}
                            className="p-1 text-[#64748B] hover:text-[#4C1D95] rounded cursor-pointer"
                          >
                            <Edit3 className="w-3 h-3" />
                          </button>
                          {c.approvalStatus !== 'approved' && (
                            <button
                              type="button"
                              title="Approve criterion"
                              onClick={() =>
                                onUpdateCriterion(c.id, {
                                  approvalStatus: 'approved',
                                })
                              }
                              className="p-1 text-[#15803D] hover:bg-[#F0FDF4] rounded cursor-pointer"
                            >
                              <CheckCircle2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                          {c.approvalStatus !== 'rejected' && (
                            <button
                              type="button"
                              title="Reject criterion"
                              onClick={() =>
                                onUpdateCriterion(c.id, {
                                  approvalStatus: 'rejected',
                                })
                              }
                              className="p-1 text-[#B91C1C] hover:bg-[#FEF2F2] rounded cursor-pointer"
                            >
                              <X className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      )}

      {/* Expandable Version History */}
      {showHistory && (
        <div className="rounded-xl bg-[#FAF9FC] border border-[#E6E2EE] p-3.5 space-y-2">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-[#0F172A]">
            <History className="w-3.5 h-3.5 text-[#4C1D95]" />
            <span>Requirement Version History (Immutable Audit Trail)</span>
          </div>
          {loadingHistory ? (
            <div className="text-xs text-[#64748B] flex items-center gap-2 py-1">
              <Loader2 className="w-3.5 h-3.5 animate-spin text-[#4C1D95]" />
              Loading version history...
            </div>
          ) : !historyItems || historyItems.length === 0 ? (
            <p className="text-xs text-[#64748B]">
              No prior revisions recorded yet.
            </p>
          ) : (
            <div className="space-y-2">
              {historyItems.map((ver) => (
                <div
                  key={ver.id}
                  className="rounded-lg bg-white border border-[#E6E2EE] p-2.5 text-xs space-y-1"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-mono font-semibold text-[#4C1D95]">
                      v{ver.versionNumber} · {ver.status} ({ver.approvalStatus})
                    </span>
                    <span className="text-[11px] text-[#64748B]">
                      {ver.changedByLabel} ·{' '}
                      {new Date(ver.createdAt).toLocaleString()}
                    </span>
                  </div>
                  <div className="font-medium text-[#0F172A]">{ver.title}</div>
                  {ver.diffSummary && Object.keys(ver.diffSummary).length > 0 && (
                    <div className="text-[11px] text-[#4C1D95] bg-[#F5F3FF] px-2 py-1 rounded space-y-0.5">
                      {Object.entries(ver.diffSummary).map(([field, change]) => (
                        <div key={field}>
                          <span className="font-semibold">{field}:</span>{' '}
                          {String(change.before)} {'→'} {String(change.after)}
                        </div>
                      ))}
                    </div>
                  )}
                  {ver.changeReason && (
                    <div className="text-[11px] text-[#475569]">
                      Reason: {ver.changeReason}
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
