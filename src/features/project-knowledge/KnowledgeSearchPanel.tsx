import { useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  Loader2,
  Quote,
  Search,
  Sparkles,
} from 'lucide-react';
import type { ProjectKnowledgeSearchResult } from '../../types/knowledge.ts';

interface KnowledgeSearchPanelProps {
  projectTitle: string;
  onSearch: (query: string) => Promise<ProjectKnowledgeSearchResult>;
}

const SAMPLE_QUESTIONS = [
  'What did the client say about payment integration?',
  'Which requirements are still pending approval?',
  'What scope changes were proposed after initial requirements?',
  'Who is responsible for action items and deadlines?',
  'What decisions were approved or flagged as conflicts?',
];

export function KnowledgeSearchPanel({
  projectTitle,
  onSearch,
}: KnowledgeSearchPanelProps) {
  const [query, setQuery] = useState('');
  const [searching, setSearching] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [result, setResult] = useState<ProjectKnowledgeSearchResult | null>(null);

  const runQuery = async (targetQuery: string) => {
    const trimmed = targetQuery.trim();
    if (trimmed.length < 2) {
      setErrorMessage('Enter at least 2 characters to search project knowledge.');
      return;
    }
    setSearching(true);
    setErrorMessage(null);
    try {
      const res = await onSearch(trimmed);
      setResult(res);
    } catch (err: unknown) {
      setErrorMessage(
        err instanceof Error ? err.message : 'Unable to search project knowledge.'
      );
    } finally {
      setSearching(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="rounded-2xl bg-white border border-[#E6E2EE] p-5 space-y-4">
        <div className="space-y-1">
          <h3 className="text-sm font-semibold text-[#0F172A] flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-[#4C1D95]" />
            Project-Specific AI Knowledge Search
          </h3>
          <p className="text-xs text-[#64748B]">
            Searches strictly within <strong>{projectTitle}</strong> across requirements, transcripts, clarifications, scope changes, decisions, action items, and briefs. Answers are grounded strictly in saved evidence.
          </p>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            void runQuery(query);
          }}
          className="flex flex-col sm:flex-row gap-2.5"
        >
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-[#94A3B8] absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Ask a question about this project's scope, meetings, deadlines, or decisions..."
              className="w-full pl-10 pr-4 py-2.5 text-sm text-[#0F172A] bg-[#FAF9FC] border border-[#E6E2EE] rounded-xl focus:outline-none focus:ring-2 focus:ring-[#4C1D95]/20"
            />
          </div>
          <button
            type="submit"
            disabled={searching}
            className="inline-flex items-center justify-center gap-1.5 px-5 py-2.5 text-xs font-semibold text-white bg-[#4C1D95] hover:bg-[#3B0764] rounded-xl disabled:opacity-50 cursor-pointer shrink-0"
          >
            {searching ? (
              <>
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                Searching...
              </>
            ) : (
              <>
                <Search className="w-3.5 h-3.5" />
                Ask Project Knowledge
              </>
            )}
          </button>
        </form>

        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-[11px] text-[#64748B] mr-1">Try asking:</span>
          {SAMPLE_QUESTIONS.map((q) => (
            <button
              key={q}
              type="button"
              onClick={() => {
                setQuery(q);
                void runQuery(q);
              }}
              className="text-[11px] px-2.5 py-1 rounded-full bg-[#FAF9FC] hover:bg-[#F5F3FF] text-[#4C1D95] border border-[#E6E2EE] cursor-pointer transition-colors"
            >
              {q}
            </button>
          ))}
        </div>

        {errorMessage && (
          <div className="rounded-xl bg-[#FEF2F2] border border-[#FECACA] px-4 py-2.5 text-xs text-[#991B1B] flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{errorMessage}</span>
          </div>
        )}
      </div>

      {result && (
        <div className="rounded-2xl bg-white border border-[#E6E2EE] p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-semibold text-[#0F172A]">
              Answer for: &ldquo;{result.query}&rdquo;
            </span>
            <span
              className={`inline-flex items-center gap-1 text-[11px] font-semibold px-2.5 py-0.5 rounded-full border ${
                result.grounded
                  ? 'bg-[#F0FDF4] text-[#15803D] border-[#BBF7D0]'
                  : 'bg-[#FFFBEB] text-[#B45309] border-[#FDE68A]'
              }`}
            >
              {result.grounded ? (
                <>
                  <CheckCircle2 className="w-3 h-3" />
                  Grounded in {result.citations.length} Source Record(s)
                </>
              ) : (
                <>
                  <AlertCircle className="w-3 h-3" />
                  No Sufficient Evidence Found
                </>
              )}
            </span>
          </div>

          <div className="rounded-xl bg-[#FAF9FC] border border-[#E6E2EE] p-4 text-sm text-[#1E293B] leading-relaxed whitespace-pre-wrap">
            {result.answer}
          </div>

          {result.citations.length > 0 && (
            <div className="space-y-2">
              <div className="text-xs font-semibold text-[#0F172A]">
                Verified Source References
              </div>
              <div className="space-y-2">
                {result.citations.map((cite) => (
                  <div
                    key={cite.knowledgeItemId}
                    className="rounded-xl border border-[#E6E2EE] bg-white p-3 text-xs space-y-1.5"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="px-2 py-0.5 rounded-full bg-[#F5F3FF] text-[#4C1D95] border border-[#DDD6FE] font-semibold uppercase text-[10px]">
                          {cite.sourceType.replace('_', ' ')}
                        </span>
                        <span className="font-semibold text-[#0F172A]">
                          {cite.title}
                        </span>
                      </div>
                      <span className="inline-flex items-center gap-1 text-[11px] text-[#64748B]">
                        <Clock className="w-3 h-3" />
                        {new Date(cite.timestamp).toLocaleString()}
                      </span>
                    </div>
                    {(cite.sourceLocation || cite.sourceAuthor) && (
                      <div className="text-[11px] text-[#64748B]">
                        {cite.sourceLocation}
                        {cite.sourceAuthor ? ` · ${cite.sourceAuthor}` : ''}
                      </div>
                    )}
                    {cite.quote && (
                      <div className="text-xs text-[#334155] flex items-start gap-1.5 bg-[#FAF9FC] p-2 rounded-lg border border-[#F1EEF7]">
                        <Quote className="w-3.5 h-3.5 text-[#4C1D95] shrink-0 mt-0.5" />
                        <span className="font-mono">&ldquo;{cite.quote}&rdquo;</span>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
