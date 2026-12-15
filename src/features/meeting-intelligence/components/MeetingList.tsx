import { Trash2 } from 'lucide-react';
import type { MeetingSummaryRecord } from '../types/meeting.types.ts';
import {
  formatSourceLabel,
  MEETING_STATUS_META,
} from '../utils/meetingFormatters.ts';

interface MeetingListProps {
  meetings: MeetingSummaryRecord[];
  onSelectMeeting: (meetingId: number) => void;
  onRequestDeleteMeeting: (meeting: MeetingSummaryRecord) => void;
}

export function MeetingList({
  meetings,
  onSelectMeeting,
  onRequestDeleteMeeting,
}: MeetingListProps) {
  if (meetings.length === 0) return null;

  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 pb-10">
      <section className="rounded-2xl bg-white border border-[#E6E2EE] overflow-hidden">
        <div className="px-5 py-3.5 border-b border-[#E6E2EE] flex items-center justify-between">
          <h2 className="text-sm font-semibold text-[#0F172A]">
            Recent Meeting History
          </h2>
          <span className="text-xs font-mono text-[#64748B] tabular-nums">
            {meetings.length} saved
          </span>
        </div>
        <div className="divide-y divide-[#E6E2EE]">
          {meetings.map((m) => {
            const statusMeta =
              MEETING_STATUS_META[m.status] || MEETING_STATUS_META.uploaded;
            return (
              <div
                key={m.id}
                className="px-5 py-3.5 flex items-center justify-between gap-4 hover:bg-[#FAF9FC]"
              >
                <button
                  type="button"
                  onClick={() => onSelectMeeting(m.id)}
                  className="flex-1 min-w-0 text-left cursor-pointer"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="text-sm font-semibold text-[#0F172A] truncate">
                      {m.title}
                    </span>
                    <span
                      className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-semibold border shrink-0 ${statusMeta.badgeClass}`}
                    >
                      {statusMeta.label}
                    </span>
                  </div>
                  <div className="text-xs text-[#64748B] mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 tabular-nums">
                    <span>{m.projectName}</span>
                    <span aria-hidden="true">·</span>
                    <span className="text-[#4C1D95] font-medium">
                      {formatSourceLabel(m.sourceType)}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono">{m.meetingDate}</span>
                    <span aria-hidden="true">·</span>
                    <span>{m.gapCount} gaps</span>
                    <span aria-hidden="true">·</span>
                    <span>{m.pendingQuestionCount} pending questions</span>
                  </div>
                </button>
                <button
                  type="button"
                  aria-label={`Delete meeting ${m.title}`}
                  onClick={() => onRequestDeleteMeeting(m)}
                  className="p-1.5 text-[#94A3B8] hover:text-[#B91C1C] transition-colors cursor-pointer"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}
