import { useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { FileText, Users } from 'lucide-react';
import type {
  MeetingCaptionRecord,
  MeetingTranscriptRecord,
} from '../../../types/meetings.ts';
import {
  groupCaptionsBySpeaker,
  splitTranscriptHighlight,
} from '../utils/meetingFormatters.ts';

interface TranscriptViewerProps {
  open: boolean;
  transcript: MeetingTranscriptRecord | null;
  captions?: MeetingCaptionRecord[];
  highlightedQuote: string | null;
  onClearHighlight: () => void;
}

const DEFAULT_VISIBLE_GROUPS = 80;

export function TranscriptViewer({
  open,
  transcript,
  captions = [],
  highlightedQuote,
  onClearHighlight,
}: TranscriptViewerProps) {
  const [showAllGroups, setShowAllGroups] = useState(false);

  const speakerGroups = useMemo(
    () => (captions.length > 0 ? groupCaptionsBySpeaker(captions) : []),
    [captions]
  );

  const uniqueSpeakersCount = useMemo(() => {
    const names = new Set<string>();
    for (const c of captions) {
      if (c.speakerName) names.add(c.speakerName);
    }
    return names.size;
  }, [captions]);

  const visibleGroups = useMemo(() => {
    if (
      showAllGroups ||
      highlightedQuote ||
      speakerGroups.length <= DEFAULT_VISIBLE_GROUPS
    ) {
      return speakerGroups;
    }
    return speakerGroups.slice(speakerGroups.length - DEFAULT_VISIBLE_GROUPS);
  }, [speakerGroups, showAllGroups, highlightedQuote]);

  const parts = transcript
    ? splitTranscriptHighlight(transcript.extractedText, highlightedQuote)
    : null;

  return (
    <AnimatePresence>
      {open && (transcript || captions.length > 0) && (
        <motion.section
          initial={{ opacity: 0, y: -6 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -6 }}
          transition={{ duration: 0.16 }}
          className="rounded-xl bg-white border border-[#E6E2EE] p-5 space-y-3"
        >
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex flex-wrap items-center gap-2.5 text-xs font-semibold text-[#0F172A]">
              <FileText className="w-4 h-4 text-[#4C1D95]" />
              <span>
                {transcript
                  ? `Meeting Transcript (${transcript.originalFilename})`
                  : 'Live Captured Transcript'}
              </span>
              {captions.length > 0 && (
                <span className="inline-flex items-center gap-1 font-mono text-[11px] font-normal text-[#64748B] bg-[#FAF9FC] border border-[#E6E2EE] px-2 py-0.5 rounded-md">
                  <Users className="w-3 h-3 text-[#4C1D95]" />
                  {captions.length} segments · {uniqueSpeakersCount || 1} speaker
                  {uniqueSpeakersCount === 1 ? '' : 's'}
                </span>
              )}
            </div>
            {highlightedQuote && (
              <button
                type="button"
                onClick={onClearHighlight}
                className="text-xs font-medium text-[#4C1D95] hover:underline cursor-pointer"
              >
                Clear highlight
              </button>
            )}
          </div>

          {speakerGroups.length > 0 ? (
            <div className="max-h-96 overflow-y-auto rounded-lg bg-[#FAF9FC] border border-[#E6E2EE] p-4 space-y-3">
              {!showAllGroups &&
                !highlightedQuote &&
                speakerGroups.length > DEFAULT_VISIBLE_GROUPS && (
                  <div className="flex justify-center pb-2 border-b border-[#E6E2EE]">
                    <button
                      type="button"
                      onClick={() => setShowAllGroups(true)}
                      className="text-xs font-semibold text-[#4C1D95] hover:underline cursor-pointer"
                    >
                      Load earlier {speakerGroups.length - DEFAULT_VISIBLE_GROUPS} speaker turns
                    </button>
                  </div>
                )}

              {visibleGroups.map((group) => (
                <div key={group.id} className="space-y-1">
                  <div className="flex items-center gap-2">
                    <span
                      className={`inline-flex items-center px-2 py-0.5 rounded text-[11px] font-semibold ${
                        group.isUnknownSpeaker
                          ? 'bg-[#F1F5F9] text-[#475569]'
                          : 'bg-[#EDE9FE] text-[#4C1D95]'
                      }`}
                    >
                      {group.speakerName}
                    </span>
                    {group.startTimestamp && (
                      <span className="font-mono text-[11px] text-[#94A3B8] tabular-nums">
                        {group.startTimestamp}
                      </span>
                    )}
                  </div>
                  <div className="pl-1 space-y-1 text-xs text-[#1E293B] leading-relaxed">
                    {group.segments.map((seg) => {
                      const segParts = splitTranscriptHighlight(
                        seg.text,
                        highlightedQuote
                      );
                      return (
                        <p key={seg.captionId} className="m-0">
                          {segParts.match ? (
                            <>
                              {segParts.before}
                              <mark className="bg-[#EDE9FE] text-[#3B0764] px-1 rounded font-medium">
                                {segParts.match}
                              </mark>
                              {segParts.after}
                            </>
                          ) : (
                            seg.text
                          )}
                        </p>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          ) : (
            parts && (
              <div className="max-h-72 overflow-y-auto rounded-lg bg-[#FAF9FC] border border-[#E6E2EE] p-4 text-xs text-[#1E293B] leading-relaxed whitespace-pre-wrap font-mono">
                {parts.match ? (
                  <>
                    {parts.before}
                    <mark className="bg-[#EDE9FE] text-[#3B0764] px-1 rounded font-medium">
                      {parts.match}
                    </mark>
                    {parts.after}
                  </>
                ) : (
                  parts.before
                )}
              </div>
            )
          )}
        </motion.section>
      )}
    </AnimatePresence>
  );
}
