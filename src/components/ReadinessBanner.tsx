import { CheckCircle2, AlertTriangle, ShieldAlert } from 'lucide-react';
import type { ReadinessStatus } from '../types/briefready.ts';

interface ReadinessBannerProps {
  status: ReadinessStatus;
  blockingDecisions: string[];
  onGoToClarifications?: () => void;
}

const READINESS_META: Record<
  ReadinessStatus,
  {
    label: string;
    description: string;
    containerClass: string;
    titleClass: string;
    icon: typeof CheckCircle2;
  }
> = {
  ready_for_planning: {
    label: 'Ready for planning',
    description:
      'All critical requirements and blocking decisions have been clarified. You can proceed to estimation and technical planning.',
    containerClass: 'bg-[#F0FDF4] border-[#BBF7D0]',
    titleClass: 'text-[#15803D]',
    icon: CheckCircle2,
  },
  needs_clarification: {
    label: 'Needs clarification',
    description:
      'No critical blockers remain, but open ambiguities or missing planning details should be confirmed with the client.',
    containerClass: 'bg-[#FFFBEB] border-[#FDE68A]',
    titleClass: 'text-[#B45309]',
    icon: AlertTriangle,
  },
  critical_decisions_pending: {
    label: 'Critical decisions pending',
    description:
      'Unresolved critical decisions directly block implementation architecture or scope estimation. Clarify these before starting development.',
    containerClass: 'bg-[#FEF2F2] border-[#FECACA]',
    titleClass: 'text-[#B91C1C]',
    icon: ShieldAlert,
  },
};

export function ReadinessBanner({
  status,
  blockingDecisions,
  onGoToClarifications,
}: ReadinessBannerProps) {
  const meta = READINESS_META[status] || READINESS_META.needs_clarification;
  const Icon = meta.icon;

  return (
    <div className={`rounded-xl border p-5 ${meta.containerClass}`}>
      <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-4">
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <Icon className={`w-4 h-4 shrink-0 ${meta.titleClass}`} />
            <span className="text-xs font-medium text-[#475569]">
              Development Readiness Check
            </span>
            <span aria-hidden="true" className="hidden sm:inline text-[#94A3B8]">
              ·
            </span>
            <span className={`text-sm font-semibold ${meta.titleClass}`}>
              {meta.label}
            </span>
          </div>
          <p className="text-sm text-[#334155] leading-relaxed max-w-3xl">
            {meta.description}
          </p>
        </div>

        {status !== 'ready_for_planning' && onGoToClarifications && (
          <button
            type="button"
            onClick={onGoToClarifications}
            className="px-3.5 py-2 text-xs font-semibold text-[#0F172A] bg-white border border-[#E6E2EE] hover:bg-[#FAF9FC] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            Review Clarifications
          </button>
        )}
      </div>

      {blockingDecisions.length > 0 && (
        <div className="mt-4 pt-3.5 border-t border-black/8">
          <div className="text-xs font-semibold text-[#334155] mb-2">
            {status === 'critical_decisions_pending'
              ? 'Decisions preventing readiness:'
              : 'Open details to confirm:'}
          </div>
          <ul className="space-y-1.5">
            {blockingDecisions.map((decision, idx) => (
              <li
                key={`${decision}-${idx}`}
                className="text-xs text-[#334155] leading-relaxed flex items-start gap-2"
              >
                <span className="font-mono text-[#64748B] tabular-nums shrink-0">
                  {String(idx + 1).padStart(2, '0')}.
                </span>
                <span>{decision}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
