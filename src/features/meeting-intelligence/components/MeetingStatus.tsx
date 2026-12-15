import { motion } from 'motion/react';
import { AlertTriangle, CheckCircle2, Loader2, RefreshCw } from 'lucide-react';
import type {
  MeetingAnalysisStageId,
  MeetingDetailRecord,
  ProjectSummaryRecord,
  ReqTabId,
} from '../types/meeting.types.ts';
import {
  formatCaptureStatusLabel,
  formatSourceLabel,
  MEETING_STAGES,
  MEETING_STATUS_META,
  READINESS_STYLES,
} from '../utils/meetingFormatters.ts';

interface MeetingAnalysisProgressProps {
  activeStage: MeetingAnalysisStageId | null;
  completedStages: MeetingAnalysisStageId[];
}

export function MeetingAnalysisProgress({
  activeStage,
  completedStages,
}: MeetingAnalysisProgressProps) {
  return (
    <div className="max-w-2xl mx-auto py-12 px-4">
      <motion.div
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        className="rounded-2xl bg-white border border-[#E6E2EE] p-8 space-y-6"
      >
        <div className="space-y-1.5">
          <div className="flex items-center gap-2 text-sm font-semibold text-[#4C1D95]">
            <Loader2 className="w-4 h-4 animate-spin" />
            <span>Running Meeting Intelligence &amp; Gap Detection</span>
          </div>
          <p className="text-sm text-[#475569]">
            Evaluating transcript context, checking verbatim evidence, and
            comparing decisions against your BriefReady project brief.
          </p>
        </div>

        <div className="divide-y divide-[#E6E2EE] border-t border-b border-[#E6E2EE]">
          {MEETING_STAGES.map((stage, idx) => {
            const isDone = completedStages.includes(stage.id);
            const isCurrent = activeStage === stage.id && !isDone;
            return (
              <div
                key={stage.id}
                className="py-3.5 flex items-center justify-between gap-4"
              >
                <div className="flex items-center gap-3">
                  <span className="font-mono text-xs text-[#94A3B8] tabular-nums w-5">
                    0{idx + 1}
                  </span>
                  <span
                    className={`text-sm ${
                      isCurrent
                        ? 'font-semibold text-[#0F172A]'
                        : isDone
                          ? 'font-medium text-[#334155]'
                          : 'text-[#94A3B8]'
                    }`}
                  >
                    {stage.label}
                  </span>
                </div>
                <div className="shrink-0">
                  {isDone ? (
                    <span className="inline-flex items-center gap-1 text-xs font-medium text-[#15803D]">
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      Done
                    </span>
                  ) : isCurrent ? (
                    <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#4C1D95]">
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      Running
                    </span>
                  ) : (
                    <span className="text-xs text-[#94A3B8]">Pending</span>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </motion.div>
    </div>
  );
}

interface MeetingStatusProps {
  meeting: MeetingDetailRecord;
  linkedProject: ProjectSummaryRecord | null;
  reqCounts: Record<ReqTabId, number>;
  onReanalyze: (meetingId: number) => void;
  onRefreshMeeting?: (meetingId: number) => void;
  onOpenProjectBrief: (projectId: number) => void;
}

export function MeetingStatus({
  meeting,
  linkedProject,
  reqCounts,
  onReanalyze,
  onRefreshMeeting,
  onOpenProjectBrief,
}: MeetingStatusProps) {
  const readinessMeta = meeting.analysis
    ? READINESS_STYLES[meeting.analysis.readinessStatus] ||
      READINESS_STYLES.needs_clarification
    : null;
  const statusMeta = MEETING_STATUS_META[meeting.status] || MEETING_STATUS_META.uploaded;
  const isLiveSession =
    meeting.status === 'active' ||
    meeting.status === 'capturing' ||
    meeting.status === 'syncing' ||
    meeting.status === 'sync_pending';

  return (
    <section className="rounded-2xl bg-white border border-[#E6E2EE] p-6 space-y-5">
      <div className="flex flex-col lg:flex-row lg:items-start lg:justify-between gap-4">
        <div className="space-y-1.5 max-w-3xl">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-[#64748B] tabular-nums">
            <span>{meeting.projectName}</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono">{meeting.meetingDate}</span>
            <span aria-hidden="true">·</span>
            <span className="font-medium text-[#4C1D95]">
              {formatSourceLabel(meeting.sourceType)}
            </span>
            <span
              className={`inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-semibold border ${statusMeta.badgeClass}`}
            >
              {statusMeta.label}
            </span>
            {meeting.captureStatus && meeting.captureStatus !== 'idle' && (
              <span className="text-[11px] text-[#475569]">
                ({formatCaptureStatusLabel(meeting.captureStatus)})
              </span>
            )}
            {meeting.captions && meeting.captions.length > 0 && (
              <>
                <span aria-hidden="true">·</span>
                <span className="font-mono">{meeting.captions.length} captions</span>
              </>
            )}
            {meeting.lastSyncedAt && (
              <>
                <span aria-hidden="true">·</span>
                <span>
                  Synced{' '}
                  {new Date(meeting.lastSyncedAt).toLocaleTimeString([], {
                    hour: '2-digit',
                    minute: '2-digit',
                  })}
                </span>
              </>
            )}
            {meeting.transcript && (
              <>
                <span aria-hidden="true">·</span>
                <span>
                  {meeting.transcript.originalFilename} (
                  {meeting.transcript.wordCount.toLocaleString()} words)
                </span>
              </>
            )}
            {linkedProject && (
              <>
                <span aria-hidden="true">·</span>
                <button
                  type="button"
                  onClick={() => onOpenProjectBrief(linkedProject.id)}
                  className="font-medium text-[#4C1D95] hover:underline underline-offset-4 cursor-pointer"
                >
                  Compared with: {linkedProject.title}
                </button>
              </>
            )}
          </div>
          <h1 className="text-2xl font-bold tracking-tight text-[#0F172A]">
            {meeting.title}
          </h1>
          {meeting.analysis ? (
            <p className="text-sm text-[#475569] leading-relaxed">
              {meeting.analysis.meetingSummary}
            </p>
          ) : (
            <p className="text-sm text-[#64748B]">
              {isLiveSession
                ? 'Live caption capture is syncing incrementally from the Chrome Extension. Once the meeting ends, run Groq analysis to extract requirements.'
                : 'Transcript saved and ready. Run Groq analysis to extract requirements and detect project brief gaps.'}
            </p>
          )}
          {meeting.syncError && (
            <div className="mt-2 rounded-lg bg-[#FEF2F2] border border-[#FECACA] px-3 py-2 text-xs text-[#991B1B] flex items-center gap-2">
              <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
              <span>{meeting.syncError}</span>
            </div>
          )}
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {isLiveSession && onRefreshMeeting && (
            <button
              type="button"
              onClick={() => onRefreshMeeting(meeting.id)}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-[#334155] bg-white border border-[#E6E2EE] hover:bg-[#F3F1F7] rounded-xl transition-colors whitespace-nowrap cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              Refresh Sync
            </button>
          )}
          {!meeting.analysis && meeting.transcript && (
            <button
              type="button"
              onClick={() => onReanalyze(meeting.id)}
              className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-[#4C1D95] hover:bg-[#3B0764] rounded-xl transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Run Meeting Analysis
            </button>
          )}
        </div>
      </div>

      {meeting.analysis && (
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-4 pt-4 border-t border-[#E6E2EE]">
          <div>
            <div className="text-xs text-[#64748B]">Confirmed</div>
            <div className="text-xl font-bold text-[#15803D] font-mono tabular-nums mt-0.5">
              {reqCounts.confirmed}
            </div>
          </div>
          <div>
            <div className="text-xs text-[#64748B]">Not Finalized</div>
            <div className="text-xl font-bold text-[#B45309] font-mono tabular-nums mt-0.5">
              {reqCounts.discussed_not_finalized}
            </div>
          </div>
          <div>
            <div className="text-xs text-[#64748B]">Missing</div>
            <div className="text-xl font-bold text-[#B91C1C] font-mono tabular-nums mt-0.5">
              {reqCounts.missing}
            </div>
          </div>
          <div>
            <div className="text-xs text-[#64748B]">Unclear</div>
            <div className="text-xl font-bold text-[#B45309] font-mono tabular-nums mt-0.5">
              {reqCounts.unclear}
            </div>
          </div>
          <div>
            <div className="text-xs text-[#64748B]">Conflicting</div>
            <div className="text-xl font-bold text-[#B91C1C] font-mono tabular-nums mt-0.5">
              {reqCounts.conflicting}
            </div>
          </div>
          <div>
            <div className="text-xs text-[#64748B]">Detected Gaps</div>
            <div className="text-xl font-bold text-[#4C1D95] font-mono tabular-nums mt-0.5">
              {meeting.gaps.length}
            </div>
          </div>
        </div>
      )}

      {meeting.analysis && readinessMeta && (
        <div className={`rounded-xl border p-4 ${readinessMeta.box}`}>
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="font-medium text-[#475569]">
              Readiness Assessment
            </span>
            <span aria-hidden="true" className="text-[#94A3B8]">
              ·
            </span>
            <span className={`font-semibold ${readinessMeta.text}`}>
              {readinessMeta.label}
            </span>
          </div>
          <p className="text-sm text-[#334155] mt-1 leading-relaxed">
            {meeting.analysis.readinessReason}
          </p>
        </div>
      )}
    </section>
  );
}
