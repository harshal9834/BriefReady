import {
  AlertTriangle,
  CheckCircle2,
  GitBranch,
  Layers,
  Loader2,
  RefreshCw,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import type { ProjectIntelligenceSnapshot } from '../../types/briefready.ts';

interface RequirementIntelligenceDashboardProps {
  intelligence: ProjectIntelligenceSnapshot | null;
  loading: boolean;
  analyzing: boolean;
  errorMessage: string | null;
  lastRunCached: boolean;
  onRunDeepIntelligence: (force?: boolean) => void;
  onOpenConflictsTab?: () => void;
  onOpenDependenciesTab?: () => void;
  onOpenScopeChangeTab?: () => void;
}

export function RequirementIntelligenceDashboard({
  intelligence,
  loading,
  analyzing,
  errorMessage,
  lastRunCached,
  onRunDeepIntelligence,
  onOpenConflictsTab,
  onOpenDependenciesTab,
  onOpenScopeChangeTab,
}: RequirementIntelligenceDashboardProps) {
  const summary = intelligence?.summary;
  const hasRun = Boolean(
    intelligence &&
      (intelligence.conflicts.length > 0 ||
        intelligence.duplicates.length > 0 ||
        intelligence.dependencies.length > 0 ||
        intelligence.acceptanceCriteria.length > 0 ||
        intelligence.scopeChanges.length > 0)
  );

  return (
    <div className="rounded-2xl bg-white border border-[#E6E2EE] p-5 space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-[#4C1D95]">
              <Sparkles className="w-3.5 h-3.5" />
              Requirement Intelligence Engine
            </span>
            {hasRun ? (
              <span className="inline-flex items-center gap-1 text-[11px] font-medium px-2 py-0.5 rounded-full bg-[#F0FDF4] text-[#15803D] border border-[#BBF7D0]">
                <CheckCircle2 className="w-3 h-3" />
                {lastRunCached ? 'Cached for current project state' : 'Synced'}
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 text-[11px] font-medium px-2 py-0.5 rounded-full bg-[#FAF9FC] text-[#64748B] border border-[#E6E2EE]">
                Ready to scan for deep conflicts, duplicates & dependencies
              </span>
            )}
          </div>
          <p className="text-xs text-[#475569]">
            Detects ambiguities, cross-source conflicts (including meeting transcripts), semantic duplicates, and dependency links. AI suggestions require human review before affecting approved scope.
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {hasRun && (
            <button
              type="button"
              disabled={analyzing || loading}
              onClick={() => onRunDeepIntelligence(true)}
              title="Force fresh Groq intelligence pass"
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-[#334155] bg-white border border-[#E6E2EE] hover:bg-[#F3F1F7] rounded-lg transition-colors disabled:opacity-50 cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${analyzing ? 'animate-spin' : ''}`} />
              Re-run
            </button>
          )}
          <button
            type="button"
            disabled={analyzing || loading}
            onClick={() => onRunDeepIntelligence(false)}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#4C1D95] hover:bg-[#3B0764] rounded-lg transition-colors disabled:opacity-50 cursor-pointer"
          >
            {analyzing ? (
              <>
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                Analyzing...
              </>
            ) : (
              <>
                <Sparkles className="w-3.5 h-3.5" />
                {hasRun ? 'Refresh Intelligence' : 'Run Deep Intelligence'}
              </>
            )}
          </button>
        </div>
      </div>

      {errorMessage && (
        <div className="rounded-xl bg-[#FEF2F2] border border-[#FECACA] px-4 py-2.5 text-xs text-[#991B1B] flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>{errorMessage}</span>
        </div>
      )}

      {loading && !summary ? (
        <div className="py-4 flex items-center gap-2 text-xs text-[#64748B]">
          <Loader2 className="w-4 h-4 animate-spin text-[#4C1D95]" />
          Loading requirement intelligence metrics...
        </div>
      ) : summary ? (
        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-2.5">
          <MetricTile label="Total" value={summary.totalRequirements} />
          <MetricTile
            label="Approved"
            value={summary.approvedCount}
            tone="emerald"
            icon={<ShieldCheck className="w-3.5 h-3.5" />}
          />
          <MetricTile label="Confirmed" value={summary.confirmedCount} tone="emerald" />
          <MetricTile label="Unclear" value={summary.unclearCount} tone="amber" />
          <MetricTile label="Missing" value={summary.missingCount} tone="rose" />
          <MetricTile
            label="Conflicts"
            value={summary.openConflictsCount}
            tone={summary.openConflictsCount > 0 ? 'rose' : 'neutral'}
            onClick={onOpenConflictsTab}
          />
          <MetricTile
            label="Duplicates"
            value={summary.pendingDuplicatesCount}
            tone={summary.pendingDuplicatesCount > 0 ? 'amber' : 'neutral'}
            onClick={onOpenConflictsTab}
          />
          <MetricTile
            label="Pending Review"
            value={summary.pendingApprovalsCount}
            tone={summary.pendingApprovalsCount > 0 ? 'purple' : 'neutral'}
          />
        </div>
      ) : null}

      {summary && intelligence && (
        <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-[#F1EEF7] text-xs text-[#64748B]">
          <div className="flex flex-wrap items-center gap-3">
            {onOpenConflictsTab && (
              <button
                type="button"
                onClick={onOpenConflictsTab}
                className="inline-flex items-center gap-1.5 font-medium text-[#4C1D95] hover:underline cursor-pointer"
              >
                <Layers className="w-3.5 h-3.5" />
                Conflicts ({summary.openConflictsCount}) & Duplicates ({summary.pendingDuplicatesCount})
              </button>
            )}
            {onOpenDependenciesTab && (
              <button
                type="button"
                onClick={onOpenDependenciesTab}
                className="inline-flex items-center gap-1.5 font-medium text-[#4C1D95] hover:underline cursor-pointer"
              >
                <GitBranch className="w-3.5 h-3.5" />
                Dependencies ({intelligence.dependencies.length})
              </button>
            )}
            {onOpenScopeChangeTab && (
              <button
                type="button"
                onClick={onOpenScopeChangeTab}
                className="inline-flex items-center gap-1.5 font-medium text-[#4C1D95] hover:underline cursor-pointer"
              >
                <AlertTriangle className="w-3.5 h-3.5" />
                Scope Change Reports ({intelligence.scopeChanges.length})
              </button>
            )}
          </div>
          <span>Last snapshot reflects live database records</span>
        </div>
      )}
    </div>
  );
}

function MetricTile({
  label,
  value,
  tone = 'neutral',
  icon,
  onClick,
}: {
  label: string;
  value: number;
  tone?: 'neutral' | 'emerald' | 'amber' | 'rose' | 'purple';
  icon?: React.ReactNode;
  onClick?: () => void;
}) {
  const toneClasses: Record<typeof tone, string> = {
    neutral: 'bg-[#FAF9FC] border-[#E6E2EE] text-[#0F172A]',
    emerald: 'bg-[#F0FDF4] border-[#BBF7D0] text-[#15803D]',
    amber: 'bg-[#FFFBEB] border-[#FDE68A] text-[#B45309]',
    rose: 'bg-[#FEF2F2] border-[#FECACA] text-[#B91C1C]',
    purple: 'bg-[#F5F3FF] border-[#DDD6FE] text-[#4C1D95]',
  };

  const Tag = onClick ? 'button' : 'div';
  return (
    <Tag
      {...(onClick ? { type: 'button' as const, onClick } : {})}
      className={`rounded-xl border px-3 py-2 text-left transition-colors ${toneClasses[tone]} ${
        onClick ? 'hover:opacity-90 cursor-pointer' : ''
      }`}
    >
      <div className="flex items-center justify-between gap-1">
        <span className="text-[11px] font-medium opacity-80">{label}</span>
        {icon}
      </div>
      <div className="text-lg font-bold tabular-nums mt-0.5">{value}</div>
    </Tag>
  );
}
