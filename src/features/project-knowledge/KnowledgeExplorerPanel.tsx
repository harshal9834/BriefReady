import { useState } from 'react';
import {
  FilePlus2,
  GitBranch,
  Link2,
  Loader2,
  Quote,
} from 'lucide-react';
import type {
  KnowledgeGraphRelationType,
  KnowledgeSourceType,
  ProjectKnowledgeItemRecord,
  ProjectKnowledgeLinkRecord,
} from '../../types/knowledge.ts';

interface KnowledgeExplorerPanelProps {
  items: ProjectKnowledgeItemRecord[];
  links: ProjectKnowledgeLinkRecord[];
  onAddDocument: (payload: {
    sourceType: 'document' | 'client_request';
    title: string;
    content: string;
    sourceAuthor?: string;
    autoExtract?: boolean;
  }) => Promise<void>;
  onCreateLink: (payload: {
    sourceKind: string;
    sourceLabel: string;
    relationType: KnowledgeGraphRelationType;
    targetKind: string;
    targetLabel: string;
  }) => Promise<void>;
}

const FILTER_OPTIONS: Array<{ id: KnowledgeSourceType | 'all'; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'requirement', label: 'Requirements' },
  { id: 'meeting', label: 'Meetings' },
  { id: 'transcript_segment', label: 'Transcript Segments' },
  { id: 'decision', label: 'Decisions' },
  { id: 'clarification', label: 'Clarifications' },
  { id: 'scope_change', label: 'Scope Changes' },
  { id: 'action_item', label: 'Action Items' },
  { id: 'document', label: 'Documents' },
  { id: 'brief', label: 'Brief' },
  { id: 'client_request', label: 'Client Request' },
];

export function KnowledgeExplorerPanel({
  items,
  links,
  onAddDocument,
  onCreateLink,
}: KnowledgeExplorerPanelProps) {
  const [filterType, setFilterType] = useState<KnowledgeSourceType | 'all'>('all');
  const [showAddForm, setShowAddForm] = useState(false);
  const [docSourceType, setDocSourceType] = useState<'document' | 'client_request'>('document');
  const [docTitle, setDocTitle] = useState('');
  const [docAuthor, setDocAuthor] = useState('');
  const [docContent, setDocContent] = useState('');
  const [autoExtract, setAutoExtract] = useState(true);
  const [savingDoc, setSavingDoc] = useState(false);

  const [showLinkForm, setShowLinkForm] = useState(false);
  const [srcLabel, setSrcLabel] = useState('');
  const [relType, setRelType] = useState<KnowledgeGraphRelationType>('related_to');
  const [tgtLabel, setTgtLabel] = useState('');
  const [savingLink, setSavingLink] = useState(false);

  const visibleItems =
    filterType === 'all'
      ? items
      : items.filter((i) => i.sourceType === filterType);

  const handleSaveDoc = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!docTitle.trim() || docContent.trim().length < 10) return;
    setSavingDoc(true);
    try {
      await onAddDocument({
        sourceType: docSourceType,
        title: docTitle.trim(),
        content: docContent.trim(),
        sourceAuthor: docAuthor.trim() || undefined,
        autoExtract,
      });
      setDocTitle('');
      setDocAuthor('');
      setDocContent('');
      setShowAddForm(false);
    } finally {
      setSavingDoc(false);
    }
  };

  const handleSaveLink = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!srcLabel.trim() || !tgtLabel.trim()) return;
    setSavingLink(true);
    try {
      await onCreateLink({
        sourceKind: 'requirement',
        sourceLabel: srcLabel.trim(),
        relationType: relType,
        targetKind: 'requirement',
        targetLabel: tgtLabel.trim(),
      });
      setSrcLabel('');
      setTgtLabel('');
      setShowLinkForm(false);
    } finally {
      setSavingLink(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Knowledge Records Explorer */}
      <div className="rounded-2xl bg-white border border-[#E6E2EE] p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-semibold text-[#0F172A]">
              Project Knowledge Explorer ({visibleItems.length})
            </h3>
            <p className="text-xs text-[#64748B]">
              Unified index of requirements, meetings, clarifications, decisions, scope changes, action items, and notes.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setShowAddForm((p) => !p)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[#4C1D95] hover:bg-[#3B0764] rounded-xl cursor-pointer shrink-0"
          >
            <FilePlus2 className="w-3.5 h-3.5" />
            Add Document / Client Message
          </button>
        </div>

        {showAddForm && (
          <form
            onSubmit={handleSaveDoc}
            className="rounded-xl bg-[#FAF9FC] border border-[#E6E2EE] p-4 space-y-3"
          >
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <select
                value={docSourceType}
                onChange={(e) =>
                  setDocSourceType(e.target.value as 'document' | 'client_request')
                }
                className="px-3 py-2 text-xs bg-white border border-[#E6E2EE] rounded-lg"
              >
                <option value="document">Project Document / Spec</option>
                <option value="client_request">Client Message / Email</option>
              </select>
              <input
                type="text"
                required
                placeholder="Document / message title..."
                value={docTitle}
                onChange={(e) => setDocTitle(e.target.value)}
                className="px-3 py-2 text-xs bg-white border border-[#E6E2EE] rounded-lg"
              />
              <input
                type="text"
                placeholder="Author (optional, e.g. Client)"
                value={docAuthor}
                onChange={(e) => setDocAuthor(e.target.value)}
                className="px-3 py-2 text-xs bg-white border border-[#E6E2EE] rounded-lg"
              />
            </div>
            <textarea
              rows={3}
              required
              minLength={10}
              placeholder="Paste the client message or document content..."
              value={docContent}
              onChange={(e) => setDocContent(e.target.value)}
              className="w-full px-3 py-2 text-xs bg-white border border-[#E6E2EE] rounded-lg"
            />
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className="inline-flex items-center gap-2 text-xs text-[#334155] cursor-pointer">
                <input
                  type="checkbox"
                  checked={autoExtract}
                  onChange={(e) => setAutoExtract(e.target.checked)}
                />
                Automatically extract proposed requirements, decisions, action items & questions
              </label>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setShowAddForm(false)}
                  className="px-3 py-1.5 text-xs text-[#475569] cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingDoc}
                  className="inline-flex items-center gap-1.5 px-4 py-1.5 text-xs font-semibold text-white bg-[#4C1D95] rounded-lg disabled:opacity-50 cursor-pointer"
                >
                  {savingDoc && <Loader2 className="w-3 h-3 animate-spin" />}
                  Save to Knowledge Base
                </button>
              </div>
            </div>
          </form>
        )}

        <div className="flex flex-wrap gap-1.5">
          {FILTER_OPTIONS.map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => setFilterType(opt.id)}
              className={`px-3 py-1 text-xs font-medium rounded-full border transition-colors cursor-pointer ${
                filterType === opt.id
                  ? 'bg-[#4C1D95] text-white border-[#4C1D95]'
                  : 'bg-[#FAF9FC] text-[#475569] border-[#E6E2EE] hover:bg-[#F3F1F7]'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>

        <div className="divide-y divide-[#E6E2EE]">
          {visibleItems.length === 0 ? (
            <div className="py-8 text-center text-xs text-[#64748B]">
              No knowledge records match this filter.
            </div>
          ) : (
            visibleItems.map((item) => (
              <div key={item.id} className="py-3.5 space-y-1.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="px-2 py-0.5 text-[10px] font-semibold uppercase rounded-full bg-[#F5F3FF] text-[#4C1D95] border border-[#DDD6FE]">
                      {item.sourceType.replace('_', ' ')}
                    </span>
                    <span className="text-xs font-semibold text-[#0F172A]">
                      {item.title}
                    </span>
                    {item.isAiSuggestion && (
                      <span className="px-2 py-0.5 text-[10px] font-medium rounded-full bg-[#FFFBEB] text-[#B45309] border border-[#FDE68A]">
                        AI Extracted · Review Required
                      </span>
                    )}
                  </div>
                  <span className="text-[11px] text-[#64748B]">
                    {item.approvalStatus} · {new Date(item.createdAt).toLocaleDateString()}
                  </span>
                </div>
                <p className="text-xs text-[#475569] whitespace-pre-wrap leading-relaxed">
                  {item.content}
                </p>
                {item.sourceQuote && (
                  <div className="text-[11px] text-[#334155] flex items-start gap-1.5 bg-[#FAF9FC] px-2.5 py-1.5 rounded-lg border border-[#F1EEF7]">
                    <Quote className="w-3 h-3 text-[#4C1D95] shrink-0 mt-0.5" />
                    <span className="font-mono">&ldquo;{item.sourceQuote}&rdquo;</span>
                  </div>
                )}
              </div>
            ))
          )}
        </div>
      </div>

      {/* Relational Project Knowledge Graph */}
      <div className="rounded-2xl bg-white border border-[#E6E2EE] p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-semibold text-[#0F172A] flex items-center gap-2">
              <GitBranch className="w-4 h-4 text-[#4C1D95]" />
              Project Knowledge Graph Links ({links.length})
            </h3>
            <p className="text-xs text-[#64748B]">
              Connected relationships between requirements, meetings, clarifications, decisions, action items, and scope changes.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setShowLinkForm((p) => !p)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-[#4C1D95] bg-[#F5F3FF] border border-[#DDD6FE] hover:bg-[#EDE9FE] rounded-lg cursor-pointer"
          >
            <Link2 className="w-3.5 h-3.5" />
            Link Knowledge Records
          </button>
        </div>

        {showLinkForm && (
          <form
            onSubmit={handleSaveLink}
            className="rounded-xl bg-[#FAF9FC] border border-[#E6E2EE] p-3.5 grid grid-cols-1 sm:grid-cols-4 gap-2"
          >
            <input
              type="text"
              required
              placeholder="Source item label..."
              value={srcLabel}
              onChange={(e) => setSrcLabel(e.target.value)}
              className="px-2.5 py-1.5 text-xs bg-white border border-[#E6E2EE] rounded-lg"
            />
            <select
              value={relType}
              onChange={(e) =>
                setRelType(e.target.value as KnowledgeGraphRelationType)
              }
              className="px-2.5 py-1.5 text-xs bg-white border border-[#E6E2EE] rounded-lg"
            >
              <option value="related_to">Related to</option>
              <option value="depends_on">Depends on</option>
              <option value="discussed_in">Discussed in</option>
              <option value="decided_by">Decided by</option>
              <option value="introduced_through">Introduced through</option>
              <option value="clarified_by">Clarified by</option>
              <option value="conflicts_with">Conflicts with</option>
              <option value="triggers_scope_change">Triggers scope change</option>
            </select>
            <input
              type="text"
              required
              placeholder="Target item label..."
              value={tgtLabel}
              onChange={(e) => setTgtLabel(e.target.value)}
              className="px-2.5 py-1.5 text-xs bg-white border border-[#E6E2EE] rounded-lg"
            />
            <button
              type="submit"
              disabled={savingLink}
              className="px-3 py-1.5 text-xs font-semibold text-white bg-[#4C1D95] rounded-lg cursor-pointer"
            >
              {savingLink ? 'Linking...' : 'Save Link'}
            </button>
          </form>
        )}

        {links.length === 0 ? (
          <div className="text-xs text-[#64748B]">
            No knowledge graph links recorded yet.
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
            {links.map((link) => (
              <div
                key={link.id}
                className="rounded-xl border border-[#E6E2EE] bg-[#FAF9FC] px-3.5 py-2.5 text-xs flex flex-col gap-1"
              >
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="font-semibold text-[#0F172A]">
                    {link.sourceLabel}
                  </span>
                  <span className="px-2 py-0.5 rounded-full bg-white border border-[#DDD6FE] text-[#4C1D95] font-mono text-[10px]">
                    {link.relationType.replaceAll('_', ' ')}
                  </span>
                  <span className="font-semibold text-[#0F172A]">
                    {link.targetLabel}
                  </span>
                </div>
                <div className="text-[11px] text-[#64748B]">
                  {link.sourceKind} → {link.targetKind} ·{' '}
                  {link.approvalStatus === 'approved' ? 'Confirmed' : 'AI Suggested'}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
