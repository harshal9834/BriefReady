import { useState } from 'react';
import { ArrowRight, CheckCircle2, GitBranch, Sparkles, X } from 'lucide-react';
import type {
  DependencyEdgeType,
  RequirementDependencyEdgeRecord,
  RequirementRecord,
} from '../../types/briefready.ts';

interface DependencyGraphPanelProps {
  requirements: RequirementRecord[];
  dependencies: RequirementDependencyEdgeRecord[];
  onUpdateDependencyApproval: (
    dependencyId: number,
    approvalStatus: 'ai_suggested' | 'approved' | 'rejected'
  ) => Promise<void>;
}

const EDGE_LABELS: Record<DependencyEdgeType, { label: string; classes: string }> = {
  depends_on: {
    label: 'Depends On',
    classes: 'bg-[#F5F3FF] text-[#4C1D95] border-[#DDD6FE]',
  },
  blocks: {
    label: 'Blocks',
    classes: 'bg-[#FEF2F2] text-[#B91C1C] border-[#FECACA]',
  },
  related_to: {
    label: 'Related To',
    classes: 'bg-[#F8FAFC] text-[#334155] border-[#E2E8F0]',
  },
  needs_clarification: {
    label: 'Needs Clarification',
    classes: 'bg-[#FFFBEB] text-[#B45309] border-[#FDE68A]',
  },
};

export function DependencyGraphPanel({
  requirements,
  dependencies,
  onUpdateDependencyApproval,
}: DependencyGraphPanelProps) {
  const [busyId, setBusyId] = useState<number | null>(null);
  const reqById = new Map(requirements.map((r) => [r.id, r]));

  // Group outgoing/parent dependencies by source key (ID or normalized title)
  const groupedByParent = new Map<
    string,
    { parentReq?: RequirementRecord; parentTitle: string; edges: RequirementDependencyEdgeRecord[] }
  >();
  for (const dep of dependencies) {
    const parentReq =
      dep.parentRequirementId !== null
        ? reqById.get(dep.parentRequirementId)
        : undefined;
    const key =
      dep.parentRequirementId !== null
        ? `id:${dep.parentRequirementId}`
        : `title:${dep.parentTitle}`;
    const existing = groupedByParent.get(key) ?? {
      parentReq,
      parentTitle: parentReq?.title ?? dep.parentTitle,
      edges: [],
    };
    existing.edges.push(dep);
    groupedByParent.set(key, existing);
  }

  const handleDecision = async (
    dependencyId: number,
    approvalStatus: 'ai_suggested' | 'approved' | 'rejected'
  ) => {
    setBusyId(dependencyId);
    try {
      await onUpdateDependencyApproval(dependencyId, approvalStatus);
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="rounded-2xl bg-white border border-[#E6E2EE] p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="space-y-0.5">
          <h3 className="text-sm font-semibold text-[#0F172A] flex items-center gap-2">
            <GitBranch className="w-4 h-4 text-[#4C1D95]" />
            Requirement Dependency Map ({dependencies.length})
          </h3>
          <p className="text-xs text-[#64748B]">
            Shows parent-to-dependent, blocking, and clarification-gated relationships. Inferred edges remain AI suggestions until approved.
          </p>
        </div>
        <span className="inline-flex items-center gap-1 text-[11px] px-2.5 py-0.5 rounded-full bg-[#F5F3FF] text-[#4C1D95] border border-[#DDD6FE] font-medium">
          <Sparkles className="w-3 h-3" />
          AI Dependency Suggestions
        </span>
      </div>

      {dependencies.length === 0 ? (
        <div className="rounded-xl bg-[#FAF9FC] border border-[#E6E2EE] p-4 text-xs text-[#64748B]">
          No dependency edges stored yet. Run &ldquo;Deep Intelligence&rdquo; to map requirement dependencies and blockers.
        </div>
      ) : (
        <div className="space-y-4">
          {Array.from(groupedByParent.entries()).map(([groupKey, group]) => {
            const { parentReq, parentTitle, edges } = group;
            return (
              <div
                key={groupKey}
                className="rounded-xl border border-[#E6E2EE] bg-[#FAF9FC] p-4 space-y-3"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="text-[11px] font-semibold uppercase tracking-wide text-[#4C1D95]">
                      Parent / Prerequisite Requirement
                    </div>
                    <div className="text-sm font-semibold text-[#0F172A]">
                      {parentTitle}
                    </div>
                  </div>
                  {parentReq && (
                    <span className="text-[11px] px-2 py-0.5 rounded-full bg-white border border-[#E6E2EE] text-[#475569]">
                      {parentReq.category} · {parentReq.status}
                    </span>
                  )}
                </div>

                <div className="pl-4 border-l-2 border-[#DDD6FE] space-y-2.5">
                  {edges.map((edge) => {
                    const childReq =
                      edge.dependentRequirementId !== null
                        ? reqById.get(edge.dependentRequirementId)
                        : undefined;
                    const meta = EDGE_LABELS[edge.dependencyType];
                    const isBusy = busyId === edge.id;

                    return (
                      <div
                        key={edge.id}
                        className="rounded-lg bg-white border border-[#E6E2EE] p-3 flex flex-col md:flex-row md:items-center justify-between gap-3"
                      >
                        <div className="space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span
                              className={`text-[10px] font-semibold px-2 py-0.5 rounded-full border ${meta.classes}`}
                            >
                              {meta.label}
                            </span>
                            <ArrowRight className="w-3.5 h-3.5 text-[#94A3B8]" />
                            <span className="text-xs font-semibold text-[#0F172A]">
                              {childReq?.title ?? edge.dependentTitle}
                            </span>
                            <span
                              className={`text-[10px] font-medium px-2 py-0.5 rounded-full border ${
                                edge.approvalStatus === 'approved'
                                  ? 'bg-[#F0FDF4] text-[#15803D] border-[#BBF7D0]'
                                  : edge.approvalStatus === 'rejected'
                                    ? 'bg-[#FEF2F2] text-[#B91C1C] border-[#FECACA]'
                                    : 'bg-[#F5F3FF] text-[#4C1D95] border-[#DDD6FE]'
                              }`}
                            >
                              {edge.approvalStatus === 'approved'
                                ? 'Approved Edge'
                                : edge.approvalStatus === 'rejected'
                                  ? 'Rejected'
                                  : 'AI Suggestion'}
                            </span>
                          </div>
                          {edge.reason && (
                            <p className="text-xs text-[#475569]">
                              {edge.reason}
                            </p>
                          )}
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0">
                          {edge.approvalStatus !== 'approved' && (
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => handleDecision(edge.id, 'approved')}
                              className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-[#15803D] bg-[#F0FDF4] hover:bg-[#DCFCE7] border border-[#BBF7D0] rounded-lg cursor-pointer"
                            >
                              <CheckCircle2 className="w-3 h-3" />
                              Confirm
                            </button>
                          )}
                          {edge.approvalStatus !== 'rejected' && (
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => handleDecision(edge.id, 'rejected')}
                              className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-[#B91C1C] bg-[#FEF2F2] hover:bg-[#FEE2E2] border border-[#FECACA] rounded-lg cursor-pointer"
                            >
                              <X className="w-3 h-3" />
                              Reject
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
