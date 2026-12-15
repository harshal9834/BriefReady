import { useState } from 'react';
import { CheckSquare, History, ListChecks } from 'lucide-react';
import type { BriefUpdateHistoryRecord } from '../../../types/meetings.ts';
import type { ProjectSummaryRecord } from '../types/meeting.types.ts';

interface BriefApprovalBarProps {
  meetingId: number;
  projects: ProjectSummaryRecord[];
  effectiveTargetProjectId: string;
  selectedReqIds: number[];
  selectedGapIds: number[];
  selectedQIds: number[];
  updateHistory: BriefUpdateHistoryRecord[];
  onChangeTargetProjectId: (projectId: string) => void;
  onClearSelections: () => void;
  onApplyUpdatesToBrief: (
    meetingId: number,
    payload: {
      projectId: number;
      selectedRequirementIds: number[];
      selectedGapIds: number[];
      selectedQuestionIds: number[];
    }
  ) => Promise<void>;
  onOpenProjectBrief: (projectId: number) => void;
  onCreateProject?: () => void;
  onNotify: (message: string, tone: 'success' | 'error' | 'info') => void;
}

export function BriefApprovalBar({
  meetingId,
  projects,
  effectiveTargetProjectId,
  selectedReqIds,
  selectedGapIds,
  selectedQIds,
  updateHistory,
  onChangeTargetProjectId,
  onClearSelections,
  onApplyUpdatesToBrief,
  onOpenProjectBrief,
  onCreateProject,
  onNotify,
}: BriefApprovalBarProps) {
  const [applyingUpdates, setApplyingUpdates] = useState(false);

  const totalSelectedCount =
    selectedReqIds.length + selectedGapIds.length + selectedQIds.length;

  const handleApplyApproved = async () => {
    const projectIdNum = Number(effectiveTargetProjectId);
    if (!projectIdNum) {
      onNotify(
        'Select an existing BriefReady project first to apply approved updates.',
        'info'
      );
      return;
    }
    if (totalSelectedCount === 0) {
      onNotify(
        'Select at least one requirement, gap, or question to apply.',
        'info'
      );
      return;
    }

    setApplyingUpdates(true);
    try {
      await onApplyUpdatesToBrief(meetingId, {
        projectId: projectIdNum,
        selectedRequirementIds: selectedReqIds,
        selectedGapIds: selectedGapIds,
        selectedQuestionIds: selectedQIds,
      });
      onClearSelections();
    } finally {
      setApplyingUpdates(false);
    }
  };

  return (
    <section className="rounded-2xl bg-white border border-[#E6E2EE] p-6 space-y-5">
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-base font-semibold text-[#0F172A]">
            <CheckSquare className="w-4 h-4 text-[#4C1D95]" />
            <span>Human-Approved Brief Updates</span>
          </div>
          <p className="text-xs text-[#475569] max-w-2xl leading-relaxed">
            Check any requirements, gaps, or clarification questions above to
            merge them into an existing BriefReady project brief. BriefReady
            never automatically overwrites your existing brief or original
            client request.
          </p>
        </div>

        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 shrink-0">
          <select
            aria-label="Select target BriefReady project"
            value={effectiveTargetProjectId}
            onChange={(e) => onChangeTargetProjectId(e.target.value)}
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
            title={
              projects.length === 0
                ? 'Create a BriefReady project first before applying meeting updates'
                : totalSelectedCount === 0
                  ? 'Select at least one requirement, gap, or question to apply'
                  : 'Apply selected items to the chosen BriefReady project brief'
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

      {projects.length === 0 && (
        <div className="rounded-lg bg-[#FFFBEB] border border-[#FDE68A] px-3.5 py-2.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 text-xs text-[#92400E]">
          <span>
            No BriefReady project exists yet for this account. Create a project
            brief first so these approved meeting updates have a target brief to
            merge into.
          </span>
          {onCreateProject && (
            <button
              type="button"
              onClick={onCreateProject}
              className="font-semibold text-[#4C1D95] hover:underline whitespace-nowrap shrink-0 cursor-pointer self-start sm:self-auto"
            >
              Create Project in Requirement Analysis →
            </button>
          )}
        </div>
      )}

      {totalSelectedCount > 0 && (
        <div className="text-xs text-[#4C1D95] bg-[#EDE9FE]/50 border border-[#DDD6FE] rounded-lg px-3.5 py-2 flex flex-wrap items-center justify-between gap-2 tabular-nums">
          <span>
            Selected for approval: {selectedReqIds.length} requirement(s) ·{' '}
            {selectedGapIds.length} gap(s) · {selectedQIds.length} question(s)
          </span>
          <button
            type="button"
            onClick={onClearSelections}
            className="font-semibold hover:underline cursor-pointer"
          >
            Clear selection
          </button>
        </div>
      )}

      {updateHistory.length > 0 && (
        <div className="pt-4 border-t border-[#E6E2EE] space-y-2.5">
          <div className="flex items-center gap-2 text-xs font-semibold text-[#0F172A]">
            <History className="w-3.5 h-3.5 text-[#4C1D95]" />
            <span>Approved Brief Update History</span>
          </div>
          <div className="divide-y divide-[#E6E2EE] border border-[#E6E2EE] rounded-xl">
            {updateHistory.map((h) => (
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
  );
}
