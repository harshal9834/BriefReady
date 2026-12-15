import { useState } from 'react';
import {
  AlertTriangle,
  Check,
  Copy,
  GitMerge,
  Quote,
  Sparkles,
  X,
} from 'lucide-react';
import type {
  ConflictResolutionStatus,
  RequirementConflictRecord,
  RequirementDuplicateRecord,
  RequirementRecord,
} from '../../types/briefready.ts';

interface ConflictsAndDuplicatesPanelProps {
  requirements: RequirementRecord[];
  conflicts: RequirementConflictRecord[];
  duplicates: RequirementDuplicateRecord[];
  onResolveConflict: (
    conflictId: number,
    payload: {
      resolutionStatus: Exclude<ConflictResolutionStatus, 'open'>;
      resolutionNote?: string;
    }
  ) => Promise<void>;
  onResolveDuplicate: (
    duplicateId: number,
    payload: {
      action: 'merge' | 'retain_separate' | 'reject';
    }
  ) => Promise<void>;
}

export function ConflictsAndDuplicatesPanel({
  requirements,
  conflicts,
  duplicates,
  onResolveConflict,
  onResolveDuplicate,
}: ConflictsAndDuplicatesPanelProps) {
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [notes, setNotes] = useState<Record<number, string>>({});

  const reqById = new Map(requirements.map((r) => [r.id, r]));

  const runConflictAction = async (
    conflictId: number,
    resolutionStatus: Exclude<ConflictResolutionStatus, 'open'>
  ) => {
    setBusyKey(`conflict-${conflictId}`);
    try {
      await onResolveConflict(conflictId, {
        resolutionStatus,
        resolutionNote: notes[conflictId]?.trim() || undefined,
      });
    } finally {
      setBusyKey(null);
    }
  };

  const runDuplicateAction = async (
    duplicateId: number,
    action: 'merge' | 'retain_separate' | 'reject'
  ) => {
    setBusyKey(`dup-${duplicateId}`);
    try {
      await onResolveDuplicate(duplicateId, { action });
    } finally {
      setBusyKey(null);
    }
  };

  return (
    <div className="space-y-6">
      {/* Cross-Source Requirement Conflicts */}
      <div className="rounded-2xl bg-white border border-[#E6E2EE] p-5 space-y-4">
        <div className="flex items-center justify-between gap-2">
          <div className="space-y-0.5">
            <h3 className="text-sm font-semibold text-[#0F172A] flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-[#B91C1C]" />
              Cross-Source Conflict Review ({conflicts.length})
            </h3>
            <p className="text-xs text-[#64748B]">
              Contradictions detected across client requests, meeting transcripts, or approved project brief items. Original evidence is never overwritten automatically.
            </p>
          </div>
          <span className="inline-flex items-center gap-1 text-[11px] px-2.5 py-0.5 rounded-full bg-[#F5F3FF] text-[#4C1D95] border border-[#DDD6FE] font-medium">
            <Sparkles className="w-3 h-3" />
            AI Flagged · Human Resolution Required
          </span>
        </div>

        {conflicts.length === 0 ? (
          <div className="rounded-xl bg-[#FAF9FC] border border-[#E6E2EE] p-4 text-xs text-[#64748B]">
            No requirement conflicts recorded yet. Run &ldquo;Deep Intelligence&rdquo; after adding requirements or meeting transcripts to scan for contradictions.
          </div>
        ) : (
          <div className="space-y-3">
            {conflicts.map((conflict) => {
              const reqA =
                conflict.requirementAId !== null
                  ? reqById.get(conflict.requirementAId)
                  : undefined;
              const reqB =
                conflict.requirementBId !== null
                  ? reqById.get(conflict.requirementBId)
                  : undefined;
              const isOpen = conflict.resolutionStatus === 'open';
              const isBusy = busyKey === `conflict-${conflict.id}`;

              return (
                <div
                  key={conflict.id}
                  className="rounded-xl border border-[#E6E2EE] bg-[#FAF9FC] p-4 space-y-3"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-[#0F172A]">
                      {conflict.sourceALabel} vs {conflict.sourceBLabel}
                    </span>
                    <span
                      className={`text-[11px] font-semibold px-2.5 py-0.5 rounded-full border ${
                        isOpen
                          ? 'bg-[#FEF2F2] text-[#B91C1C] border-[#FECACA]'
                          : 'bg-[#F0FDF4] text-[#15803D] border-[#BBF7D0]'
                      }`}
                    >
                      {isOpen
                        ? `Open (${conflict.severity})`
                        : `Resolved: ${conflict.resolutionStatus.replaceAll('_', ' ')}`}
                    </span>
                  </div>

                  <p className="text-xs text-[#475569] leading-relaxed">
                    {conflict.explanation}
                  </p>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    <div className="rounded-lg bg-white border border-[#E6E2EE] p-3 space-y-1.5">
                      <div className="text-[11px] font-semibold text-[#4C1D95]">
                        {conflict.sourceALabel}:{' '}
                        {reqA?.title ?? conflict.sourceAText}
                      </div>
                      {conflict.sourceAQuote && (
                        <div className="text-xs text-[#334155] flex items-start gap-1.5">
                          <Quote className="w-3.5 h-3.5 text-[#94A3B8] shrink-0 mt-0.5" />
                          <span>&ldquo;{conflict.sourceAQuote}&rdquo;</span>
                        </div>
                      )}
                    </div>

                    <div className="rounded-lg bg-white border border-[#E6E2EE] p-3 space-y-1.5">
                      <div className="text-[11px] font-semibold text-[#4C1D95]">
                        {conflict.sourceBLabel}:{' '}
                        {reqB?.title ?? conflict.sourceBText}
                      </div>
                      {conflict.sourceBQuote && (
                        <div className="text-xs text-[#334155] flex items-start gap-1.5">
                          <Quote className="w-3.5 h-3.5 text-[#94A3B8] shrink-0 mt-0.5" />
                          <span>&ldquo;{conflict.sourceBQuote}&rdquo;</span>
                        </div>
                      )}
                    </div>
                  </div>

                  {conflict.resolutionNote && (
                    <div className="text-xs text-[#15803D] bg-[#F0FDF4] border border-[#BBF7D0] px-3 py-1.5 rounded-lg">
                      Resolution note: {conflict.resolutionNote}
                    </div>
                  )}

                  {isOpen && (
                    <div className="pt-2 border-t border-[#E6E2EE] space-y-2">
                      <input
                        type="text"
                        placeholder="Optional resolution note for audit history..."
                        value={notes[conflict.id] ?? ''}
                        onChange={(e) =>
                          setNotes((prev) => ({
                            ...prev,
                            [conflict.id]: e.target.value,
                          }))
                        }
                        className="w-full px-3 py-1.5 text-xs bg-white border border-[#E6E2EE] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#4C1D95]/20"
                      />
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => runConflictAction(conflict.id, 'resolved_keep_a')}
                          className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-white bg-[#4C1D95] hover:bg-[#3B0764] rounded-lg disabled:opacity-50 cursor-pointer"
                        >
                          <Check className="w-3.5 h-3.5" />
                          Keep Source A
                        </button>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => runConflictAction(conflict.id, 'resolved_keep_b')}
                          className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-[#0F172A] bg-white border border-[#E6E2EE] hover:bg-[#F3F1F7] rounded-lg disabled:opacity-50 cursor-pointer"
                        >
                          <Check className="w-3.5 h-3.5" />
                          Keep Source B
                        </button>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => runConflictAction(conflict.id, 'resolved_merged')}
                          className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-[#4C1D95] bg-[#F5F3FF] border border-[#DDD6FE] hover:bg-[#EDE9FE] rounded-lg disabled:opacity-50 cursor-pointer"
                        >
                          <GitMerge className="w-3.5 h-3.5" />
                          Mark Reconciled / Merged
                        </button>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => runConflictAction(conflict.id, 'dismissed')}
                          className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-[#64748B] bg-white border border-[#E6E2EE] hover:bg-[#F3F1F7] rounded-lg disabled:opacity-50 cursor-pointer"
                        >
                          <X className="w-3.5 h-3.5" />
                          Dismiss
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Semantic Duplicate Suggestions */}
      <div className="rounded-2xl bg-white border border-[#E6E2EE] p-5 space-y-4">
        <div className="flex items-center justify-between gap-2">
          <div className="space-y-0.5">
            <h3 className="text-sm font-semibold text-[#0F172A] flex items-center gap-2">
              <Copy className="w-4 h-4 text-[#B45309]" />
              Semantic Duplicate Candidates ({duplicates.length})
            </h3>
            <p className="text-xs text-[#64748B]">
              Requirements describing overlapping functionality. Merging preserves both original quotes in version history rather than deleting records.
            </p>
          </div>
        </div>

        {duplicates.length === 0 ? (
          <div className="rounded-xl bg-[#FAF9FC] border border-[#E6E2EE] p-4 text-xs text-[#64748B]">
            No duplicate requirement candidates flagged.
          </div>
        ) : (
          <div className="space-y-3">
            {duplicates.map((dup) => {
              const reqA = reqById.get(dup.primaryRequirementId);
              const reqB = reqById.get(dup.duplicateRequirementId);
              const isPending = dup.status === 'pending';
              const isBusy = busyKey === `dup-${dup.id}`;

              return (
                <div
                  key={dup.id}
                  className="rounded-xl border border-[#E6E2EE] bg-[#FAF9FC] p-4 space-y-3"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-[#0F172A]">
                      {dup.similarityScore}% semantic overlap
                    </span>
                    <span
                      className={`text-[11px] font-semibold px-2.5 py-0.5 rounded-full border ${
                        isPending
                          ? 'bg-[#FFFBEB] text-[#B45309] border-[#FDE68A]'
                          : 'bg-[#F0FDF4] text-[#15803D] border-[#BBF7D0]'
                      }`}
                    >
                      {isPending
                        ? 'Pending Decision'
                        : dup.status.replaceAll('_', ' ')}
                    </span>
                  </div>

                  <p className="text-xs text-[#475569]">{dup.similarityReason}</p>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    <div className="rounded-lg bg-white border border-[#E6E2EE] p-3 space-y-1">
                      <div className="text-xs font-semibold text-[#0F172A]">
                        Primary: {reqA?.title ?? `#${dup.primaryRequirementId}`}
                      </div>
                      <p className="text-[11px] text-[#475569]">
                        {reqA?.description}
                      </p>
                    </div>
                    <div className="rounded-lg bg-white border border-[#E6E2EE] p-3 space-y-1">
                      <div className="text-xs font-semibold text-[#0F172A]">
                        Candidate: {reqB?.title ?? `#${dup.duplicateRequirementId}`}
                      </div>
                      <p className="text-[11px] text-[#475569]">
                        {reqB?.description}
                      </p>
                    </div>
                  </div>

                  {isPending && (
                    <div className="flex flex-wrap items-center gap-2 pt-1">
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => runDuplicateAction(dup.id, 'merge')}
                        className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-white bg-[#4C1D95] hover:bg-[#3B0764] rounded-lg disabled:opacity-50 cursor-pointer"
                      >
                        <GitMerge className="w-3.5 h-3.5" />
                        Merge & Preserve Both Quotes
                      </button>
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => runDuplicateAction(dup.id, 'retain_separate')}
                        className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-[#0F172A] bg-white border border-[#E6E2EE] hover:bg-[#F3F1F7] rounded-lg disabled:opacity-50 cursor-pointer"
                      >
                        Retain Separate
                      </button>
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => runDuplicateAction(dup.id, 'reject')}
                        className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-[#64748B] bg-white border border-[#E6E2EE] hover:bg-[#F3F1F7] rounded-lg disabled:opacity-50 cursor-pointer"
                      >
                        Reject Match
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
