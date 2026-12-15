import { useState } from 'react';
import {
  AlertTriangle,
  Check,
  FileWarning,
  Loader2,
  ShieldAlert,
  Sparkles,
  X,
} from 'lucide-react';
import type { ScopeChangeReportRecord } from '../../types/briefready.ts';

interface ScopeChangePanelProps {
  reports: ScopeChangeReportRecord[];
  onAnalyzeScopeChange: (requestText: string, force?: boolean) => Promise<void>;
  onDecideScopeChange: (
    reportId: number,
    payload: {
      decision: 'approve' | 'reject';
      reviewNote?: string;
      addApprovedRequirement?: boolean;
    }
  ) => Promise<void>;
}

const SAMPLE_SCOPE_CHANGE =
  'I also want a vendor dashboard where multiple sellers can register, verify KYC details, upload and manage their own products, and track payouts separately.';

export function ScopeChangePanel({
  reports,
  onAnalyzeScopeChange,
  onDecideScopeChange,
}: ScopeChangePanelProps) {
  const [requestText, setRequestText] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [decidingId, setDecidingId] = useState<number | null>(null);
  const [reviewNotes, setReviewNotes] = useState<Record<number, string>>({});
  const [addReqFlags, setAddReqFlags] = useState<Record<number, boolean>>({});

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (requestText.trim().length < 10) {
      setErrorMessage(
        'Please enter at least 10 characters describing the new client request.'
      );
      return;
    }

    setErrorMessage(null);
    setSubmitting(true);
    try {
      await onAnalyzeScopeChange(requestText.trim(), false);
      setRequestText('');
    } catch (error: unknown) {
      setErrorMessage(
        error instanceof Error
          ? error.message
          : 'Unable to analyze scope change impact.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleDecision = async (
    reportId: number,
    decision: 'approve' | 'reject'
  ) => {
    setDecidingId(reportId);
    try {
      await onDecideScopeChange(reportId, {
        decision,
        reviewNote: reviewNotes[reportId]?.trim() || undefined,
        addApprovedRequirement:
          decision === 'approve' ? addReqFlags[reportId] ?? true : false,
      });
    } finally {
      setDecidingId(null);
    }
  };

  return (
    <div className="space-y-6">
      {/* Scope Change Submission Form */}
      <div className="rounded-2xl bg-white border border-[#E6E2EE] p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="space-y-0.5">
            <h3 className="text-sm font-semibold text-[#0F172A] flex items-center gap-2">
              <ShieldAlert className="w-4 h-4 text-[#4C1D95]" />
              Scope Change & Impact Analyzer
            </h3>
            <p className="text-xs text-[#64748B]">
              Compare a new client message or feature request against your currently approved scope. Approved project requirements are never modified unless you explicitly approve the change report.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setRequestText(SAMPLE_SCOPE_CHANGE)}
            className="text-xs font-medium text-[#4C1D95] hover:underline cursor-pointer"
          >
            Load multi-vendor example
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-3">
          <textarea
            rows={3}
            value={requestText}
            onChange={(e) => setRequestText(e.target.value)}
            placeholder="Paste a new client request, email snippet, or Slack message to evaluate its impact on approved scope..."
            className="w-full px-3.5 py-2.5 text-sm text-[#0F172A] bg-[#FAF9FC] border border-[#E6E2EE] rounded-xl focus:outline-none focus:ring-2 focus:ring-[#4C1D95]/20"
          />

          {errorMessage && (
            <div className="rounded-lg bg-[#FEF2F2] border border-[#FECACA] px-3 py-2 text-xs text-[#991B1B] flex items-center gap-2">
              <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
              <span>{errorMessage}</span>
            </div>
          )}

          <div className="flex items-center justify-between gap-3">
            <span className="text-[11px] text-[#64748B]">
              Does not invent exact dollar costs or calendar dates; marks items needing developer estimation.
            </span>
            <button
              type="submit"
              disabled={submitting}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#4C1D95] hover:bg-[#3B0764] rounded-lg disabled:opacity-50 cursor-pointer shrink-0"
            >
              {submitting ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  Evaluating Impact...
                </>
              ) : (
                <>
                  <Sparkles className="w-3.5 h-3.5" />
                  Analyze Scope Impact
                </>
              )}
            </button>
          </div>
        </form>
      </div>

      {/* Generated Scope Change Reports */}
      <div className="space-y-4">
        {reports.length === 0 ? (
          <div className="rounded-2xl bg-white border border-[#E6E2EE] p-5 text-xs text-[#64748B]">
            No scope change reports generated for this project yet.
          </div>
        ) : (
          reports.map((report) => {
            const isPending = report.approvalStatus === 'awaiting_review';
            const isBusy = decidingId === report.id;

            return (
              <div
                key={report.id}
                className="rounded-2xl bg-white border border-[#E6E2EE] p-5 space-y-4"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`text-[11px] font-semibold px-2.5 py-0.5 rounded-full border ${
                          report.approvalStatus === 'approved'
                            ? 'bg-[#F0FDF4] text-[#15803D] border-[#BBF7D0]'
                            : report.approvalStatus === 'rejected'
                              ? 'bg-[#FEF2F2] text-[#B91C1C] border-[#FECACA]'
                              : 'bg-[#F5F3FF] text-[#4C1D95] border-[#DDD6FE]'
                        }`}
                      >
                        {report.approvalStatus === 'approved'
                          ? 'Approved Change'
                          : report.approvalStatus === 'rejected'
                            ? 'Rejected'
                            : 'Awaiting Human Approval'}
                      </span>
                    </div>
                    <h4 className="text-sm font-semibold text-[#0F172A]">
                      {report.newFeatureTitle}
                    </h4>
                    <p className="text-xs text-[#475569]">
                      {report.newFeatureDescription}
                    </p>
                  </div>
                  <span className="text-[11px] text-[#64748B]">
                    {new Date(report.createdAt).toLocaleString()}
                  </span>
                </div>

                <div className="rounded-xl bg-[#FAF9FC] border border-[#E6E2EE] p-3 text-xs text-[#334155]">
                  <span className="font-semibold text-[#0F172A]">
                    Client Request:{' '}
                  </span>
                  &ldquo;{report.requestText}&rdquo;
                </div>

                {/* Impact Grid */}
                <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                  <div className="rounded-xl bg-[#FAF9FC] border border-[#E6E2EE] p-3 space-y-1">
                    <div className="text-[11px] font-semibold uppercase tracking-wide text-[#4C1D95]">
                      Technical Impact
                    </div>
                    <p className="text-xs text-[#334155] leading-relaxed">
                      {report.technicalImpact}
                    </p>
                  </div>
                  <div className="rounded-xl bg-[#FAF9FC] border border-[#E6E2EE] p-3 space-y-1">
                    <div className="text-[11px] font-semibold uppercase tracking-wide text-[#4C1D95]">
                      Timeline Impact
                    </div>
                    <p className="text-xs text-[#334155] leading-relaxed">
                      {report.timelineImpact}
                    </p>
                  </div>
                  <div className="rounded-xl bg-[#FAF9FC] border border-[#E6E2EE] p-3 space-y-1">
                    <div className="text-[11px] font-semibold uppercase tracking-wide text-[#4C1D95]">
                      Cost Impact
                    </div>
                    <p className="text-xs text-[#334155] leading-relaxed">
                      {report.costImpact}
                    </p>
                  </div>
                </div>

                {/* Affected Requirements */}
                {report.affectedRequirements.length > 0 && (
                  <div className="space-y-2">
                    <div className="text-xs font-semibold text-[#0F172A]">
                      Directly & Potentially Affected Requirements
                    </div>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                      {report.affectedRequirements.map((item, idx) => (
                        <div
                          key={`${item.title}-${idx}`}
                          className="rounded-lg border border-[#E6E2EE] bg-white p-2.5 text-xs space-y-1"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-semibold text-[#0F172A]">
                              {item.title}
                            </span>
                            <span
                              className={`text-[10px] font-semibold px-2 py-0.5 rounded-full border ${
                                item.impactType === 'direct'
                                  ? 'bg-[#FEF2F2] text-[#B91C1C] border-[#FECACA]'
                                  : 'bg-[#FFFBEB] text-[#B45309] border-[#FDE68A]'
                              }`}
                            >
                              {item.impactType === 'direct'
                                ? 'Direct Impact'
                                : 'Potential Impact'}
                            </span>
                          </div>
                          <p className="text-[#475569]">{item.reason}</p>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* Original Scope + Dependencies + Risks + Questions */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                  {report.originalScopeRefs.length > 0 && (
                    <div className="rounded-xl border border-[#E6E2EE] p-3 space-y-1.5">
                      <div className="font-semibold text-[#0F172A]">
                        Original Approved Scope References
                      </div>
                      <ul className="list-disc pl-4 space-y-1 text-[#475569]">
                        {report.originalScopeRefs.map((ref, i) => (
                          <li key={i}>{ref}</li>
                        ))}
                      </ul>
                    </div>
                  )}

                  {report.newDependencies.length > 0 && (
                    <div className="rounded-xl border border-[#E6E2EE] p-3 space-y-1.5">
                      <div className="font-semibold text-[#0F172A]">
                        New Dependencies Identified (AI Inferred)
                      </div>
                      <ul className="list-disc pl-4 space-y-1 text-[#475569]">
                        {report.newDependencies.map((dep, i) => (
                          <li key={i}>{dep}</li>
                        ))}
                      </ul>
                    </div>
                  )}

                  {report.risks.length > 0 && (
                    <div className="rounded-xl border border-[#FDE68A] bg-[#FFFBEB]/60 p-3 space-y-1.5">
                      <div className="font-semibold text-[#B45309] flex items-center gap-1.5">
                        <FileWarning className="w-3.5 h-3.5" />
                        Risks Requiring Developer Review
                      </div>
                      <ul className="list-disc pl-4 space-y-1 text-[#78350F]">
                        {report.risks.map((r, i) => (
                          <li key={i}>{r}</li>
                        ))}
                      </ul>
                    </div>
                  )}

                  {report.clarificationQuestions.length > 0 && (
                    <div className="rounded-xl border border-[#DDD6FE] bg-[#F5F3FF]/50 p-3 space-y-1.5">
                      <div className="font-semibold text-[#4C1D95]">
                        Questions Requiring Client Clarification
                      </div>
                      <ul className="list-disc pl-4 space-y-1 text-[#334155]">
                        {report.clarificationQuestions.map((q, i) => (
                          <li key={i}>{q}</li>
                        ))}
                      </ul>
                    </div>
                  )}
                </div>

                {report.reviewNote && (
                  <div className="rounded-lg bg-[#FAF9FC] border border-[#E6E2EE] px-3 py-2 text-xs text-[#334155]">
                    <span className="font-semibold">Decision Note: </span>
                    {report.reviewNote}
                  </div>
                )}

                {isPending && (
                  <div className="pt-3 border-t border-[#E6E2EE] space-y-2.5">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                      <label className="inline-flex items-center gap-2 text-xs text-[#334155] cursor-pointer">
                        <input
                          type="checkbox"
                          checked={addReqFlags[report.id] ?? true}
                          onChange={(e) =>
                            setAddReqFlags((prev) => ({
                              ...prev,
                              [report.id]: e.target.checked,
                            }))
                          }
                          className="rounded border-[#CBD5E1] text-[#4C1D95]"
                        />
                        When approved, add this feature to project requirements as an approved scope-change item
                      </label>
                    </div>
                    <div className="flex flex-col sm:flex-row gap-2">
                      <input
                        type="text"
                        placeholder="Optional review note (e.g., agreed on additional sprint & quote)..."
                        value={reviewNotes[report.id] ?? ''}
                        onChange={(e) =>
                          setReviewNotes((prev) => ({
                            ...prev,
                            [report.id]: e.target.value,
                          }))
                        }
                        className="flex-1 px-3 py-1.5 text-xs bg-white border border-[#E6E2EE] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#4C1D95]/20"
                      />
                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => handleDecision(report.id, 'approve')}
                          className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-white bg-[#15803D] hover:bg-[#166534] rounded-lg disabled:opacity-50 cursor-pointer"
                        >
                          <Check className="w-3.5 h-3.5" />
                          Approve Scope Change
                        </button>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => handleDecision(report.id, 'reject')}
                          className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-[#B91C1C] bg-[#FEF2F2] hover:bg-[#FEE2E2] border border-[#FECACA] rounded-lg disabled:opacity-50 cursor-pointer"
                        >
                          <X className="w-3.5 h-3.5" />
                          Reject
                        </button>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
