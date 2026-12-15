import type {
  MeetingAnalysisStageId,
  MeetingCaptionRecord,
  MeetingCaptureStatus,
  MeetingDetailRecord,
  MeetingSourceType,
  MeetingStatus,
  ReadinessStatus,
  ReqTabId,
  RequirementGapType,
} from '../types/meeting.types.ts';

export const MEETING_STAGES: Array<{ id: MeetingAnalysisStageId; label: string }> = [
  { id: 'loading_transcript', label: 'Loading transcript and project brief' },
  { id: 'analyzing_meeting', label: 'Analyzing meeting conversation with Groq' },
  { id: 'verifying_evidence', label: 'Verifying transcript quotations' },
  { id: 'detecting_gaps', label: 'Comparing against existing project brief' },
  { id: 'saving_report', label: 'Saving meeting intelligence report' },
];

export const REQ_TABS: Array<{
  id: ReqTabId;
  label: string;
  activeColor: string;
}> = [
  { id: 'confirmed', label: 'Confirmed', activeColor: 'text-[#15803D]' },
  {
    id: 'discussed_not_finalized',
    label: 'Not Finalized',
    activeColor: 'text-[#B45309]',
  },
  { id: 'missing', label: 'Missing', activeColor: 'text-[#B91C1C]' },
  { id: 'unclear', label: 'Unclear', activeColor: 'text-[#B45309]' },
  { id: 'conflicting', label: 'Conflicting', activeColor: 'text-[#B91C1C]' },
  { id: 'action_items', label: 'Action Items', activeColor: 'text-[#4C1D95]' },
];

export const GAP_TYPE_LABELS: Record<RequirementGapType, string> = {
  conflict_with_brief: 'Conflict with Brief',
  new_from_meeting: 'New from Meeting',
  existing_not_discussed: 'Existing Not Discussed',
  unresolved_existing: 'Unresolved Existing',
  decision_needed: 'Decision Needed',
  dependency_gap: 'Dependent Decision',
};

export const READINESS_STYLES: Record<
  ReadinessStatus,
  { label: string; box: string; text: string }
> = {
  ready_for_planning: {
    label: 'Ready for planning',
    box: 'bg-[#F0FDF4] border-[#BBF7D0]',
    text: 'text-[#15803D]',
  },
  needs_clarification: {
    label: 'Needs clarification',
    box: 'bg-[#FFFBEB] border-[#FDE68A]',
    text: 'text-[#B45309]',
  },
  critical_decisions_pending: {
    label: 'Critical decisions pending',
    box: 'bg-[#FEF2F2] border-[#FECACA]',
    text: 'text-[#B91C1C]',
  },
};

export function formatSourceLabel(sourceType: MeetingSourceType): string {
  if (sourceType === 'google_meet') return 'Google Meet';
  if (sourceType === 'chrome_extension') return 'Chrome Extension';
  if (sourceType === 'zoom') return 'Zoom';
  if (sourceType === 'microsoft_teams') return 'Microsoft Teams';
  return 'Transcript Upload';
}

export function computeRequirementCounts(
  meeting: MeetingDetailRecord | null
): Record<ReqTabId, number> {
  const list = meeting?.requirements ?? [];
  return {
    confirmed: list.filter((r) => r.classification === 'confirmed').length,
    discussed_not_finalized: list.filter(
      (r) => r.classification === 'discussed_not_finalized'
    ).length,
    missing: list.filter((r) => r.classification === 'missing').length,
    unclear: list.filter((r) => r.classification === 'unclear').length,
    conflicting: list.filter((r) => r.classification === 'conflicting').length,
    action_items: meeting?.actionItems.length ?? 0,
  };
}

export function splitTranscriptHighlight(
  text: string,
  quote: string | null
): { before: string; match: string | null; after: string } {
  if (!quote) {
    return { before: text, match: null, after: '' };
  }
  const idx = text.toLowerCase().indexOf(quote.toLowerCase());
  if (idx === -1) {
    return { before: text, match: null, after: '' };
  }
  return {
    before: text.slice(0, idx),
    match: text.slice(idx, idx + quote.length),
    after: text.slice(idx + quote.length),
  };
}

export const MEETING_STATUS_META: Record<
  MeetingStatus,
  { label: string; badgeClass: string }
> = {
  detected: {
    label: 'Detected',
    badgeClass: 'bg-[#F1F5F9] text-[#475569] border-[#CBD5E1]',
  },
  active: {
    label: 'Active',
    badgeClass: 'bg-[#EDE9FE] text-[#4C1D95] border-[#DDD6FE]',
  },
  capturing: {
    label: 'Capturing',
    badgeClass: 'bg-[#DCFCE7] text-[#15803D] border-[#BBF7D0]',
  },
  syncing: {
    label: 'Syncing',
    badgeClass: 'bg-[#EDE9FE] text-[#4C1D95] border-[#DDD6FE]',
  },
  sync_pending: {
    label: 'Sync Pending',
    badgeClass: 'bg-[#FEF3C7] text-[#B45309] border-[#FDE68A]',
  },
  completed: {
    label: 'Completed',
    badgeClass: 'bg-[#F0FDF4] text-[#15803D] border-[#BBF7D0]',
  },
  interrupted: {
    label: 'Interrupted',
    badgeClass: 'bg-[#FEF3C7] text-[#B45309] border-[#FDE68A]',
  },
  uploaded: {
    label: 'Uploaded',
    badgeClass: 'bg-[#F1F5F9] text-[#334155] border-[#E2E8F0]',
  },
  analyzing: {
    label: 'Analyzing',
    badgeClass: 'bg-[#EDE9FE] text-[#4C1D95] border-[#DDD6FE]',
  },
  analyzed: {
    label: 'Analyzed',
    badgeClass: 'bg-[#F0FDF4] text-[#15803D] border-[#BBF7D0]',
  },
  failed: {
    label: 'Failed',
    badgeClass: 'bg-[#FEF2F2] text-[#B91C1C] border-[#FECACA]',
  },
};

export function formatCaptureStatusLabel(
  status: MeetingCaptureStatus | null | undefined
): string {
  switch (status) {
    case 'waiting_for_captions':
      return 'Waiting for captions';
    case 'capturing':
      return 'Capturing captions';
    case 'paused':
      return 'Capturing paused';
    case 'unavailable':
      return 'Caption capture unavailable';
    case 'completed':
      return 'Meeting completed';
    case 'interrupted':
      return 'Interrupted';
    default:
      return 'Idle';
  }
}

export interface SpeakerTurnGroup {
  id: string;
  speakerName: string;
  isUnknownSpeaker: boolean;
  startTimestamp: string | null;
  segments: MeetingCaptionRecord[];
}

export function groupCaptionsBySpeaker(
  captions: MeetingCaptionRecord[]
): SpeakerTurnGroup[] {
  const ordered = [...captions].sort(
    (a, b) => a.sequenceNumber - b.sequenceNumber || a.id - b.id
  );
  const groups: SpeakerTurnGroup[] = [];

  for (const cap of ordered) {
    const label = cap.speakerName?.trim() || 'Unknown Speaker 1';
    const isUnknown = /^unknown speaker/i.test(label);
    const prev = groups[groups.length - 1];
    if (prev && prev.speakerName === label) {
      prev.segments.push(cap);
    } else {
      groups.push({
        id: `grp-${cap.id}-${cap.sequenceNumber}`,
        speakerName: label,
        isUnknownSpeaker: isUnknown,
        startTimestamp: cap.timestamp,
        segments: [cap],
      });
    }
  }

  return groups;
}
