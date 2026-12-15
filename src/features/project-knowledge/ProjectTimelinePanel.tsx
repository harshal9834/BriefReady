import { CalendarClock, ArrowUpRight } from 'lucide-react';
import type { ProjectActivityEventRecord } from '../../types/knowledge.ts';
import type { WorkspaceView } from '../../lib/urlState.ts';

interface ProjectTimelinePanelProps {
  events: ProjectActivityEventRecord[];
  onNavigateView: (view: WorkspaceView) => void;
}

const EVENT_COLORS: Record<string, string> = {
  project_created: 'bg-[#F5F3FF] text-[#4C1D95] border-[#DDD6FE]',
  requirement_approved: 'bg-[#F0FDF4] text-[#15803D] border-[#BBF7D0]',
  requirement_rejected: 'bg-[#FEF2F2] text-[#B91C1C] border-[#FECACA]',
  scope_change_proposed: 'bg-[#FFFBEB] text-[#B45309] border-[#FDE68A]',
  scope_change_decided: 'bg-[#F0FDF4] text-[#15803D] border-[#BBF7D0]',
  action_item_completed: 'bg-[#F0FDF4] text-[#15803D] border-[#BBF7D0]',
};

function targetViewForEvent(evt: ProjectActivityEventRecord): WorkspaceView {
  if (evt.relatedEntityKind === 'meeting') return 'meetings';
  if (evt.relatedEntityKind === 'clarification') return 'clarifications';
  if (evt.relatedEntityKind === 'brief_update') return 'brief';
  return 'analysis';
}

export function ProjectTimelinePanel({
  events,
  onNavigateView,
}: ProjectTimelinePanelProps) {
  return (
    <div className="rounded-2xl bg-white border border-[#E6E2EE] p-5 space-y-4">
      <div>
        <h3 className="text-sm font-semibold text-[#0F172A] flex items-center gap-2">
          <CalendarClock className="w-4 h-4 text-[#4C1D95]" />
          Chronological Project Activity Timeline ({events.length})
        </h3>
        <p className="text-xs text-[#64748B]">
          Unified chronological log of project creation, requirement updates, meeting uploads, clarifications, decisions, scope changes, and completed action items.
        </p>
      </div>

      {events.length === 0 ? (
        <div className="rounded-xl bg-[#FAF9FC] border border-[#E6E2EE] p-4 text-xs text-[#64748B]">
          No activity events recorded yet.
        </div>
      ) : (
        <div className="relative pl-5 border-l-2 border-[#DDD6FE] space-y-4">
          {events.map((evt) => (
            <div
              key={evt.id}
              className="relative rounded-xl border border-[#E6E2EE] bg-[#FAF9FC] p-3.5 space-y-1.5"
            >
              <span
                aria-hidden="true"
                className="w-2.5 h-2.5 rounded-full bg-[#4C1D95] absolute -left-[22px] top-4 ring-4 ring-white"
              />
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <span
                    className={`text-[10px] font-semibold px-2 py-0.5 rounded-full border uppercase ${
                      EVENT_COLORS[evt.eventType] ||
                      'bg-white text-[#475569] border-[#E6E2EE]'
                    }`}
                  >
                    {evt.eventType.replaceAll('_', ' ')}
                  </span>
                  <span className="text-xs font-semibold text-[#0F172A]">
                    {evt.title}
                  </span>
                </div>
                <span className="text-[11px] text-[#64748B]">
                  {new Date(evt.occurredAt).toLocaleString()}
                </span>
              </div>

              {evt.description && (
                <p className="text-xs text-[#475569] leading-relaxed">
                  {evt.description}
                </p>
              )}

              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#64748B]">
                <span>
                  {evt.actorLabel ? `Actor: ${evt.actorLabel}` : 'System'}
                  {evt.sourceType ? ` · Source: ${evt.sourceType}` : ''}
                </span>
                <button
                  type="button"
                  onClick={() => onNavigateView(targetViewForEvent(evt))}
                  className="inline-flex items-center gap-1 text-[#4C1D95] font-medium hover:underline cursor-pointer"
                >
                  Open record area
                  <ArrowUpRight className="w-3 h-3" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
