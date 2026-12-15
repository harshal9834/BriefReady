import { useState } from 'react';
import {
  AlertTriangle,
  BookOpen,
  CalendarClock,
  CheckSquare,
  Edit3,
  FolderOpen,
  Loader2,
  RefreshCw,
  Search,
  ShieldCheck,
} from 'lucide-react';
import type {
  ActionItemPriority,
  ActionItemStatus,
  DecisionType,
  KnowledgeGraphRelationType,
  ProjectDecisionHistoryRecord,
  ProjectKnowledgeBundle,
  ProjectKnowledgeSearchResult,
} from '../../types/knowledge.ts';
import type { ProjectSummaryRecord } from '../../types/briefready.ts';
import type { WorkspaceView } from '../../lib/urlState.ts';
import { KnowledgeSearchPanel } from './KnowledgeSearchPanel.tsx';
import { KnowledgeExplorerPanel } from './KnowledgeExplorerPanel.tsx';
import { DecisionsPanel } from './DecisionsPanel.tsx';
import { ActionItemsPanel } from './ActionItemsPanel.tsx';
import { ProjectTimelinePanel } from './ProjectTimelinePanel.tsx';

type KnowledgeTabId =
  | 'search'
  | 'explorer'
  | 'decisions'
  | 'actions'
  | 'timeline';

interface ProjectKnowledgePageProps {
  bundle: ProjectKnowledgeBundle | null;
  loading: boolean;
  syncing: boolean;
  errorMessage: string | null;
  projects: ProjectSummaryRecord[];
  onSelectProject: (projectId: number) => void;
  onSyncKnowledge: (projectId: number) => Promise<void>;
  onUpdateMeta: (
    projectId: number,
    updates: {
      clientName?: string | null;
      targetTimeline?: string | null;
      budgetInfo?: string | null;
    }
  ) => Promise<void>;
  onSearch: (
    projectId: number,
    query: string
  ) => Promise<ProjectKnowledgeSearchResult>;
  onAddDocument: (
    projectId: number,
    payload: {
      sourceType: 'document' | 'client_request';
      title: string;
      content: string;
      sourceAuthor?: string;
      autoExtract?: boolean;
    }
  ) => Promise<void>;
  onCreateLink: (
    projectId: number,
    payload: {
      sourceKind: string;
      sourceLabel: string;
      relationType: KnowledgeGraphRelationType;
      targetKind: string;
      targetLabel: string;
    }
  ) => Promise<void>;
  onCreateDecision: (
    projectId: number,
    payload: {
      title: string;
      description: string;
      decisionType: DecisionType;
      decisionMaker?: string;
      reason?: string;
    }
  ) => Promise<void>;
  onUpdateDecision: (
    projectId: number,
    decisionId: number,
    payload: {
      action: 'approve' | 'reject' | 'supersede' | 'reset_pending';
      reason?: string;
    }
  ) => Promise<void>;
  onLoadDecisionHistory: (
    projectId: number,
    decisionId: number
  ) => Promise<ProjectDecisionHistoryRecord[]>;
  onCreateActionItem: (
    projectId: number,
    payload: {
      task: string;
      owner?: string;
      deadline?: string;
      dueDateIso?: string;
      priority: ActionItemPriority;
    }
  ) => Promise<void>;
  onUpdateActionItem: (
    projectId: number,
    actionItemId: number,
    payload: {
      status?: ActionItemStatus;
      priority?: ActionItemPriority;
    }
  ) => Promise<void>;
  onNavigateView: (view: WorkspaceView) => void;
}

export function ProjectKnowledgePage({
  bundle,
  loading,
  syncing,
  errorMessage,
  projects,
  onSelectProject,
  onSyncKnowledge,
  onUpdateMeta,
  onSearch,
  onAddDocument,
  onCreateLink,
  onCreateDecision,
  onUpdateDecision,
  onLoadDecisionHistory,
  onCreateActionItem,
  onUpdateActionItem,
  onNavigateView,
}: ProjectKnowledgePageProps) {
  const [activeTab, setActiveTab] = useState<KnowledgeTabId>('search');
  const [editingMeta, setEditingMeta] = useState(false);
  const [clientDraft, setClientDraft] = useState('');
  const [timelineDraft, setTimelineDraft] = useState('');
  const [budgetDraft, setBudgetDraft] = useState('');
  const [savingMeta, setSavingMeta] = useState(false);

  if (loading && !bundle) {
    return (
      <div className="max-w-5xl mx-auto py-16 px-4 flex items-center justify-center gap-2 text-sm text-[#475569]">
        <Loader2 className="w-4 h-4 animate-spin text-[#4C1D95]" />
        Synchronizing centralized project knowledge base...
      </div>
    );
  }

  if (!bundle) {
    return (
      <div className="max-w-4xl mx-auto py-12 px-4 sm:px-6 space-y-6">
        <div className="rounded-2xl bg-white border border-[#E6E2EE] p-8 text-center space-y-4">
          <div className="w-12 h-12 rounded-2xl bg-[#F5F3FF] border border-[#DDD6FE] flex items-center justify-center mx-auto">
            <BookOpen className="w-6 h-6 text-[#4C1D95]" />
          </div>
          <div className="space-y-1">
            <h1 className="text-xl font-bold text-[#0F172A]">
              Select a Project to Open Its Knowledge Base
            </h1>
            <p className="text-sm text-[#475569]">
              Project Knowledge connects client requests, extracted requirements, meetings, clarifications, decisions, action items, scope changes, and timeline history strictly scoped per project.
            </p>
          </div>
          {projects.length > 0 ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 text-left max-w-2xl mx-auto">
              {projects.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => onSelectProject(p.id)}
                  className="rounded-xl border border-[#E6E2EE] hover:border-[#4C1D95] bg-[#FAF9FC] p-3.5 transition-colors cursor-pointer space-y-1"
                >
                  <div className="flex items-center gap-2 text-sm font-semibold text-[#0F172A]">
                    <FolderOpen className="w-4 h-4 text-[#4C1D95]" />
                    <span className="truncate">{p.title}</span>
                  </div>
                  <div className="text-xs text-[#64748B]">
                    {p.confirmedCount} confirmed · {p.unclearCount} unclear · {p.missingCount} missing
                  </div>
                </button>
              ))}
            </div>
          ) : (
            <button
              type="button"
              onClick={() => onNavigateView('analysis')}
              className="px-4 py-2 text-xs font-semibold text-white bg-[#4C1D95] rounded-xl cursor-pointer"
            >
              Create Your First Project
            </button>
          )}
        </div>
      </div>
    );
  }

  const { project, overview } = bundle;

  return (
    <div className="max-w-6xl mx-auto py-8 px-4 sm:px-6 space-y-6">
      {/* Header & Sync */}
      <div className="flex flex-col md:flex-row md:items-start md:justify-between gap-4">
        <div className="space-y-1">
          <span className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-[#4C1D95]">
            <BookOpen className="w-3.5 h-3.5" />
            Centralized Project Knowledge System
          </span>
          <h1 className="text-2xl font-bold tracking-tight text-[#0F172A]">
            {project.title}
          </h1>
          <p className="text-sm text-[#475569]">{project.summary}</p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            disabled={syncing}
            onClick={() => onSyncKnowledge(project.id)}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#4C1D95] hover:bg-[#3B0764] rounded-xl disabled:opacity-50 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${syncing ? 'animate-spin' : ''}`} />
            {syncing ? 'Synchronizing...' : 'Sync Knowledge'}
          </button>
        </div>
      </div>

      {errorMessage && (
        <div className="rounded-xl bg-[#FEF2F2] border border-[#FECACA] px-4 py-3 text-xs text-[#991B1B] flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>{errorMessage}</span>
        </div>
      )}

      {/* Overview Stats */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
        <OverviewCard label="Knowledge Records" value={overview.totalKnowledgeItems} />
        <OverviewCard
          label="Approved Reqs"
          value={overview.approvedRequirements}
          tone="emerald"
        />
        <OverviewCard
          label="Pending Decisions"
          value={overview.pendingDecisions}
          tone={overview.pendingDecisions > 0 ? 'amber' : 'neutral'}
        />
        <OverviewCard
          label="Unresolved Qs"
          value={overview.unresolvedQuestions}
          tone={overview.unresolvedQuestions > 0 ? 'rose' : 'neutral'}
        />
        <OverviewCard
          label="Open Action Items"
          value={overview.openActionItems}
          tone={overview.openActionItems > 0 ? 'purple' : 'neutral'}
        />
        <OverviewCard label="Timeline Events" value={overview.timelineEventsCount} />
      </div>

      {/* Project Context Metadata (Client / Timeline / Budget) */}
      <div className="rounded-2xl bg-white border border-[#E6E2EE] p-4 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-semibold text-[#0F172A]">
            Project Context (Client · Timeline · Budget)
          </span>
          <button
            type="button"
            onClick={() => {
              setClientDraft(project.clientName ?? '');
              setTimelineDraft(project.targetTimeline ?? '');
              setBudgetDraft(project.budgetInfo ?? '');
              setEditingMeta((p) => !p);
            }}
            className="inline-flex items-center gap-1 text-xs font-medium text-[#4C1D95] hover:underline cursor-pointer"
          >
            <Edit3 className="w-3.5 h-3.5" />
            {editingMeta ? 'Cancel' : 'Edit Context'}
          </button>
        </div>

        {editingMeta ? (
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              setSavingMeta(true);
              try {
                await onUpdateMeta(project.id, {
                  clientName: clientDraft.trim() || null,
                  targetTimeline: timelineDraft.trim() || null,
                  budgetInfo: budgetDraft.trim() || null,
                });
                setEditingMeta(false);
              } finally {
                setSavingMeta(false);
              }
            }}
            className="grid grid-cols-1 sm:grid-cols-4 gap-2.5"
          >
            <input
              type="text"
              placeholder="Authorized client name"
              value={clientDraft}
              onChange={(e) => setClientDraft(e.target.value)}
              className="px-3 py-1.5 text-xs bg-[#FAF9FC] border border-[#E6E2EE] rounded-lg"
            />
            <input
              type="text"
              placeholder="Target timeline"
              value={timelineDraft}
              onChange={(e) => setTimelineDraft(e.target.value)}
              className="px-3 py-1.5 text-xs bg-[#FAF9FC] border border-[#E6E2EE] rounded-lg"
            />
            <input
              type="text"
              placeholder="Budget details (when agreed)"
              value={budgetDraft}
              onChange={(e) => setBudgetDraft(e.target.value)}
              className="px-3 py-1.5 text-xs bg-[#FAF9FC] border border-[#E6E2EE] rounded-lg"
            />
            <button
              type="submit"
              disabled={savingMeta}
              className="px-3 py-1.5 text-xs font-semibold text-white bg-[#4C1D95] rounded-lg cursor-pointer"
            >
              {savingMeta ? 'Saving...' : 'Save Context'}
            </button>
          </form>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
            <div className="rounded-xl bg-[#FAF9FC] border border-[#E6E2EE] px-3 py-2">
              <span className="text-[#64748B]">Client: </span>
              <strong className="text-[#0F172A]">
                {project.clientName || 'Not specified'}
              </strong>
            </div>
            <div className="rounded-xl bg-[#FAF9FC] border border-[#E6E2EE] px-3 py-2">
              <span className="text-[#64748B]">Timeline: </span>
              <strong className="text-[#0F172A]">
                {project.targetTimeline || 'Pending clarification'}
              </strong>
            </div>
            <div className="rounded-xl bg-[#FAF9FC] border border-[#E6E2EE] px-3 py-2">
              <span className="text-[#64748B]">Budget: </span>
              <strong className="text-[#0F172A]">
                {project.budgetInfo || 'Pending agreement'}
              </strong>
            </div>
          </div>
        )}
      </div>

      {/* Knowledge Sub-Tabs */}
      <div className="flex flex-wrap items-center gap-2 border-b border-[#E6E2EE] pb-3">
        {(
          [
            { id: 'search', label: 'AI Project Search', icon: Search },
            {
              id: 'explorer',
              label: `Explorer & Graph (${bundle.items.length})`,
              icon: BookOpen,
            },
            {
              id: 'decisions',
              label: `Decision History (${bundle.decisions.length})`,
              icon: ShieldCheck,
            },
            {
              id: 'actions',
              label: `Action Items (${bundle.actionItems.length})`,
              icon: CheckSquare,
            },
            {
              id: 'timeline',
              label: `Activity Timeline (${bundle.timeline.length})`,
              icon: CalendarClock,
            },
          ] as Array<{ id: KnowledgeTabId; label: string; icon: typeof Search }>
        ).map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-xl border transition-colors cursor-pointer ${
                active
                  ? 'bg-[#4C1D95] text-white border-[#4C1D95]'
                  : 'bg-white text-[#475569] border-[#E6E2EE] hover:bg-[#F3F1F7] hover:text-[#0F172A]'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              {tab.label}
            </button>
          );
        })}
      </div>

      {activeTab === 'search' && (
        <KnowledgeSearchPanel
          projectTitle={project.title}
          onSearch={(q) => onSearch(project.id, q)}
        />
      )}

      {activeTab === 'explorer' && (
        <KnowledgeExplorerPanel
          items={bundle.items}
          links={bundle.links}
          onAddDocument={(payload) => onAddDocument(project.id, payload)}
          onCreateLink={(payload) => onCreateLink(project.id, payload)}
        />
      )}

      {activeTab === 'decisions' && (
        <DecisionsPanel
          decisions={bundle.decisions}
          onCreateDecision={(payload) => onCreateDecision(project.id, payload)}
          onUpdateDecision={(decId, payload) =>
            onUpdateDecision(project.id, decId, payload)
          }
          onLoadHistory={(decId) => onLoadDecisionHistory(project.id, decId)}
        />
      )}

      {activeTab === 'actions' && (
        <ActionItemsPanel
          actionItems={bundle.actionItems}
          onCreateActionItem={(payload) => onCreateActionItem(project.id, payload)}
          onUpdateActionItem={(actId, payload) =>
            onUpdateActionItem(project.id, actId, payload)
          }
        />
      )}

      {activeTab === 'timeline' && (
        <ProjectTimelinePanel
          events={bundle.timeline}
          onNavigateView={onNavigateView}
        />
      )}
    </div>
  );
}

function OverviewCard({
  label,
  value,
  tone = 'neutral',
}: {
  label: string;
  value: number;
  tone?: 'neutral' | 'emerald' | 'amber' | 'rose' | 'purple';
}) {
  const tones: Record<typeof tone, string> = {
    neutral: 'bg-white border-[#E6E2EE] text-[#0F172A]',
    emerald: 'bg-[#F0FDF4] border-[#BBF7D0] text-[#15803D]',
    amber: 'bg-[#FFFBEB] border-[#FDE68A] text-[#B45309]',
    rose: 'bg-[#FEF2F2] border-[#FECACA] text-[#B91C1C]',
    purple: 'bg-[#F5F3FF] border-[#DDD6FE] text-[#4C1D95]',
  };
  return (
    <div className={`rounded-2xl border px-4 py-3 ${tones[tone]}`}>
      <div className="text-[11px] font-medium opacity-80">{label}</div>
      <div className="text-xl font-bold tabular-nums mt-0.5">{value}</div>
    </div>
  );
}
