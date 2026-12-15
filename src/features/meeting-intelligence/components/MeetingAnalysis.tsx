import { Clock, HelpCircle, User } from 'lucide-react';
import type {
  MeetingActionItemRecord,
  MeetingRequirementRecord,
} from '../../../types/meetings.ts';
import type { ReqTabId } from '../types/meeting.types.ts';
import { REQ_TABS } from '../utils/meetingFormatters.ts';
import { ActionItems } from './ActionItems.tsx';

interface MeetingAnalysisProps {
  reqTab: ReqTabId;
  reqCounts: Record<ReqTabId, number>;
  categoriesForReqTab: string[];
  categoryFilter: string;
  visibleRequirements: MeetingRequirementRecord[];
  actionItems: MeetingActionItemRecord[];
  selectedReqIds: number[];
  onChangeReqTab: (tab: ReqTabId) => void;
  onChangeCategoryFilter: (cat: string) => void;
  onToggleReqSelection: (reqId: number) => void;
  onTraceQuote: (quote: string) => void;
}

export function MeetingAnalysis({
  reqTab,
  reqCounts,
  categoriesForReqTab,
  categoryFilter,
  visibleRequirements,
  actionItems,
  selectedReqIds,
  onChangeReqTab,
  onChangeCategoryFilter,
  onToggleReqSelection,
  onTraceQuote,
}: MeetingAnalysisProps) {
  return (
    <section className="rounded-2xl bg-white border border-[#E6E2EE] overflow-hidden">
      <div className="px-5 py-4 border-b border-[#E6E2EE] flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div
          role="tablist"
          aria-label="Meeting requirement classifications"
          className="flex items-center gap-1 p-1 bg-[#F3F1F7] rounded-lg overflow-x-auto"
        >
          {REQ_TABS.map((tab) => {
            const count = reqCounts[tab.id];
            const isActive = reqTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={isActive}
                onClick={() => onChangeReqTab(tab.id)}
                className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer tabular-nums ${
                  isActive
                    ? `bg-white shadow-sm ${tab.activeColor}`
                    : 'text-[#475569] hover:text-[#0F172A]'
                }`}
              >
                {tab.label} ({count})
              </button>
            );
          })}
        </div>

        {categoriesForReqTab.length > 2 && (
          <div className="flex items-center gap-1.5 overflow-x-auto">
            <span className="text-xs text-[#64748B] shrink-0">Category:</span>
            {categoriesForReqTab.map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => onChangeCategoryFilter(cat)}
                className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  categoryFilter === cat
                    ? 'bg-[#EDE9FE] text-[#4C1D95]'
                    : 'text-[#475569] hover:bg-[#F3F1F7]'
                }`}
              >
                {cat}
              </button>
            ))}
          </div>
        )}
      </div>

      {reqTab === 'action_items' ? (
        <ActionItems actionItems={actionItems} />
      ) : visibleRequirements.length === 0 ? (
        <div className="p-10 text-center text-sm text-[#64748B]">
          No items classified under this tab for the selected filter.
        </div>
      ) : (
        <div className="divide-y divide-[#E6E2EE]">
          {visibleRequirements.map((req) => {
            const isSelected = selectedReqIds.includes(req.id);
            return (
              <div
                key={req.id}
                className="p-5 hover:bg-[#FAF9FC]/60 transition-colors space-y-3"
              >
                <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3">
                  <div className="flex items-start gap-3">
                    <input
                      type="checkbox"
                      checked={isSelected}
                      aria-label={`Select "${req.title}" for brief update`}
                      onChange={() => onToggleReqSelection(req.id)}
                      className="mt-1 w-4 h-4 accent-[#4C1D95] rounded cursor-pointer shrink-0"
                    />
                    <div className="space-y-1">
                      <h3 className="text-base font-semibold text-[#0F172A]">
                        {req.title}
                      </h3>
                      <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-[#64748B]">
                        <span>{req.category}</span>
                        <span aria-hidden="true">·</span>
                        <span className="capitalize">
                          Confidence: {req.confidence}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className="inline-flex items-center gap-1">
                          <User className="w-3 h-3" />
                          Speaker: {req.speaker || 'Unavailable'}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className="inline-flex items-center gap-1 font-mono">
                          <Clock className="w-3 h-3" />
                          {req.timestamp || 'Unavailable'}
                        </span>
                        {req.isAiSuggestion && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="font-medium text-[#4C1D95]">
                              AI Suggestion (Not a confirmed client decision)
                            </span>
                          </>
                        )}
                      </div>
                    </div>
                  </div>

                  {req.evidenceQuote && (
                    <button
                      type="button"
                      onClick={() => onTraceQuote(req.evidenceQuote!)}
                      className="text-xs font-medium text-[#4C1D95] hover:underline underline-offset-4 whitespace-nowrap shrink-0 cursor-pointer self-start"
                    >
                      Trace in transcript
                    </button>
                  )}
                </div>

                <p className="text-sm text-[#334155] leading-relaxed pl-7">
                  {req.description}
                </p>

                {req.conflictDetail && (
                  <div className="ml-7 rounded-lg bg-[#FEF2F2] border border-[#FECACA] px-3.5 py-2.5 text-xs text-[#991B1B]">
                    <span className="font-semibold">Contradiction: </span>
                    {req.conflictDetail}
                  </div>
                )}

                {req.classification === 'missing' ? (
                  <div className="ml-7 text-xs text-[#B91C1C] flex items-center gap-1.5">
                    <HelpCircle className="w-3.5 h-3.5 shrink-0" />
                    <span>
                      Not discussed during the meeting (no transcript quotation
                      exists).
                    </span>
                  </div>
                ) : req.evidenceQuote ? (
                  <div className="ml-7 rounded-lg bg-[#FAF9FC] border border-[#E6E2EE] px-3.5 py-2.5 text-xs text-[#334155]">
                    <span className="font-semibold text-[#0F172A]">
                      Transcript quote:{' '}
                    </span>
                    <span className="font-mono">
                      &ldquo;{req.evidenceQuote}&rdquo;
                    </span>
                  </div>
                ) : (
                  <div className="ml-7 text-xs text-[#64748B]">
                    No verbatim quote matched; verify against the original
                    transcript before approving.
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
