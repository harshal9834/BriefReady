import { Eye, EyeOff, Plus, RefreshCw, Trash2 } from 'lucide-react';
import type {
  MeetingDetailRecord,
  MeetingSummaryRecord,
} from '../types/meeting.types.ts';

interface MeetingHeaderProps {
  meetings: MeetingSummaryRecord[];
  activeMeeting: MeetingDetailRecord;
  loadingMeetings: boolean;
  showTranscriptDrawer: boolean;
  onSelectMeeting: (meetingId: number) => void;
  onToggleTranscript: () => void;
  onReanalyze: (meetingId: number) => void;
  onDelete: (meeting: MeetingSummaryRecord) => void;
  onOpenUpload: () => void;
}

export function MeetingHeader({
  meetings,
  activeMeeting,
  loadingMeetings,
  showTranscriptDrawer,
  onSelectMeeting,
  onToggleTranscript,
  onReanalyze,
  onDelete,
  onOpenUpload,
}: MeetingHeaderProps) {
  return (
    <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-3 bg-white border border-[#E6E2EE] rounded-xl px-4 py-3">
      <div className="flex items-center gap-3 min-w-0 flex-1">
        <span className="text-xs font-medium text-[#64748B] whitespace-nowrap shrink-0">
          Meeting History:
        </span>
        <select
          aria-label="Select a saved meeting analysis"
          value={String(activeMeeting.id)}
          disabled={loadingMeetings}
          onChange={(e) => {
            const nextId = Number(e.target.value);
            if (nextId) onSelectMeeting(nextId);
          }}
          className="flex-1 max-w-md rounded-lg border border-[#E6E2EE] bg-[#FAF9FC] px-3 py-1.5 text-xs font-semibold text-[#0F172A] focus:border-[#4C1D95] focus:outline-none truncate"
        >
          {meetings.map((m) => (
            <option key={m.id} value={String(m.id)}>
              {m.meetingDate} — {m.title} ({m.projectName})
            </option>
          ))}
        </select>
      </div>

      <div className="flex flex-wrap items-center gap-2 shrink-0">
        <button
          type="button"
          onClick={onToggleTranscript}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-[#0F172A] bg-white border border-[#E6E2EE] hover:bg-[#F3F1F7] rounded-lg transition-colors whitespace-nowrap cursor-pointer"
        >
          {showTranscriptDrawer ? (
            <>
              <EyeOff className="w-3.5 h-3.5" />
              Hide Transcript
            </>
          ) : (
            <>
              <Eye className="w-3.5 h-3.5" />
              View Transcript
            </>
          )}
        </button>

        <button
          type="button"
          onClick={() => onReanalyze(activeMeeting.id)}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-[#334155] bg-white border border-[#E6E2EE] hover:bg-[#F3F1F7] rounded-lg transition-colors whitespace-nowrap cursor-pointer"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          Re-analyze
        </button>

        <button
          type="button"
          onClick={() => {
            const summaryMatch = meetings.find(
              (m) => m.id === activeMeeting.id
            );
            if (summaryMatch) onDelete(summaryMatch);
          }}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-[#B91C1C] bg-white border border-[#FECACA] hover:bg-[#FEF2F2] rounded-lg transition-colors whitespace-nowrap cursor-pointer"
        >
          <Trash2 className="w-3.5 h-3.5" />
          Delete
        </button>

        <button
          type="button"
          onClick={onOpenUpload}
          className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-white bg-[#4C1D95] hover:bg-[#3B0764] rounded-lg transition-colors whitespace-nowrap cursor-pointer"
        >
          <Plus className="w-3.5 h-3.5" />
          Upload Transcript
        </button>
      </div>
    </div>
  );
}
