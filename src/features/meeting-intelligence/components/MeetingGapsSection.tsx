import { useState } from 'react';
import { GitBranch, RotateCcw, XCircle } from 'lucide-react';
import type {
  MeetingDependencyItem,
  RequirementGapRecord,
} from '../../../types/meetings.ts';
import type {
  ClarificationPriority,
  GapStatus,
  ProjectSummaryRecord,
  RequirementGapType,
} from '../types/meeting.types.ts';
import { GAP_TYPE_LABELS } from '../utils/meetingFormatters.ts';

interface MeetingGapsSectionProps {
  meetingId: number;
  meetingTitle: string;
  linkedProject: ProjectSummaryRecord | null;
  gaps: RequirementGapRecord[];
  dependencies: MeetingDependencyItem[];
  gapTypeFilter: 'all' | RequirementGapType;
  gapSeverityFilter: 'all' | ClarificationPriority;
  gapStatusFilter: 'all' | GapStatus;
  selectedGapIds: number[];
  onChangeGapTypeFilter: (val: 'all' | RequirementGapType) => void;
  onChangeGapSeverityFilter: (val: 'all' | ClarificationPriority) => void;
  onChangeGapStatusFilter: (val: 'all' | GapStatus) => void;
  onToggleGapSelection: (gapId: number) => void;
  onUpdateGapStatus: (
    meetingId: number,
    gapId: number,
    status: GapStatus
  ) => Promise<void>;
}

export function MeetingGapsSection({
  meetingId,
  meetingTitle,
  linkedProject,
  gaps,
  dependencies,
  gapTypeFilter,
  gapSeverityFilter,
  gapStatusFilter,
  selectedGapIds,
  onChangeGapTypeFilter,
  onChangeGapSeverityFilter,
  onChangeGapStatusFilter,
  onToggleGapSelection,
  onUpdateGapStatus,
}: MeetingGapsSectionProps) {
  const [busyGapId, setBusyGapId] = useState<number | null>(null);

  return (
    <section className="rounded-2xl bg-white border border-[#E6E2EE] overflow-hidden">
      <div className="px-5 py-4 border-b border-[#E6E2EE] flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold text-[#0F172A]">
            Requirement Gap Report
          </h2>
          <p className="text-xs text-[#64748B] mt-0.5">
            {linkedProject
              ? `Semantic comparison between "${meetingTitle}" and BriefReady project "${linkedProject.title}".`
              : 'Key scope gaps, undecided items, and dependent decisions detected from this meeting.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Filter gaps by type"
            value={gapTypeFilter}
            onChange={(e) =>
              onChangeGapTypeFilter(
                e.target.value as 'all' | RequirementGapType
              )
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
              onChangeGapSeverityFilter(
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

          <select
            aria-label="Filter gaps by status"
            value={gapStatusFilter}
            onChange={(e) =>
              onChangeGapStatusFilter(e.target.value as 'all' | GapStatus)
            }
            className="rounded-lg border border-[#E6E2EE] bg-[#FAF9FC] px-2.5 py-1.5 text-xs font-medium text-[#334155] focus:border-[#4C1D95] focus:outline-none"
          >
            <option value="all">All Statuses</option>
            <option value="open">Open</option>
            <option value="applied">Applied to Brief</option>
            <option value="dismissed">Dismissed</option>
          </select>
        </div>
      </div>

      {gaps.length === 0 ? (
        <div className="p-8 text-center text-sm text-[#64748B]">
          No requirement gaps match the selected filters.
        </div>
      ) : (
        <div className="divide-y divide-[#E6E2EE]">
          {gaps.map((gap) => {
            const selected = selectedGapIds.includes(gap.id);
            const severityClass =
              gap.severity === 'critical'
                ? 'text-[#B91C1C]'
                : gap.severity === 'important'
                  ? 'text-[#B45309]'
                  : 'text-[#475569]';
            const isDismissed = gap.status === 'dismissed';
            const isApplied = gap.status === 'applied';

            return (
              <div
                key={gap.id}
                className={`p-5 space-y-2.5 ${
                  isDismissed ? 'bg-[#FAF9FC]/70 opacity-75' : ''
                }`}
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-start gap-3">
                    <input
                      type="checkbox"
                      checked={selected}
                      disabled={isApplied || isDismissed}
                      aria-label={`Select gap "${gap.title}" to add to brief`}
                      onChange={() => onToggleGapSelection(gap.id)}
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
                          {isApplied
                            ? 'Applied to brief'
                            : isDismissed
                              ? 'Dismissed'
                              : 'Open'}
                        </span>
                      </div>
                    </div>
                  </div>

                  {!isApplied && (
                    <button
                      type="button"
                      disabled={busyGapId === gap.id}
                      onClick={async () => {
                        setBusyGapId(gap.id);
                        try {
                          await onUpdateGapStatus(
                            meetingId,
                            gap.id,
                            isDismissed ? 'open' : 'dismissed'
                          );
                        } finally {
                          setBusyGapId(null);
                        }
                      }}
                      className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-[#475569] hover:text-[#0F172A] bg-white border border-[#E6E2EE] hover:bg-[#F3F1F7] rounded-lg whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
                    >
                      {isDismissed ? (
                        <>
                          <RotateCcw className="w-3 h-3" />
                          Reopen
                        </>
                      ) : (
                        <>
                          <XCircle className="w-3 h-3" />
                          Dismiss
                        </>
                      )}
                    </button>
                  )}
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

      {dependencies.length > 0 && (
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
            {dependencies.map((dep) => (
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
  );
}
