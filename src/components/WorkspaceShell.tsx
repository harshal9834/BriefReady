import { useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  FileSearch,
  FileText,
  MessageSquareMore,
  Plus,
  Trash2,
  LogOut,
  Menu,
  X,
  FolderOpen,
  Home,
  AudioLines,
  BookOpen,
} from 'lucide-react';
import type {
  ProjectDetailRecord,
  ProjectSummaryRecord,
  ReadinessStatus,
} from '../types/briefready.ts';
import { useAuth } from '../context/AuthContext.tsx';
import { BriefReadyLogo } from './BriefReadyLogo.tsx';

export type WorkspaceView =
  | 'analysis'
  | 'brief'
  | 'clarifications'
  | 'meetings'
  | 'knowledge';

interface WorkspaceShellProps {
  activeView: WorkspaceView;
  projects: ProjectSummaryRecord[];
  activeProject: ProjectDetailRecord | null;
  loadingProjects: boolean;
  onSelectView: (view: WorkspaceView) => void;
  onSelectProject: (projectId: number) => void;
  onNewAnalysis: () => void;
  onRequestDeleteProject: (project: ProjectSummaryRecord) => void;
  onGoHome: () => void;
  children: React.ReactNode;
}

const READINESS_SHORT: Record<ReadinessStatus, { text: string; className: string }> = {
  ready_for_planning: { text: 'Ready', className: 'text-[#15803D]' },
  needs_clarification: { text: 'Clarify', className: 'text-[#B45309]' },
  critical_decisions_pending: { text: 'Blocked', className: 'text-[#B91C1C]' },
};

const NAV_ITEMS: Array<{
  id: WorkspaceView;
  label: string;
  icon: typeof FileSearch;
}> = [
  { id: 'analysis', label: 'Requirement Analysis', icon: FileSearch },
  { id: 'brief', label: 'Project Brief', icon: FileText },
  { id: 'clarifications', label: 'Clarifications', icon: MessageSquareMore },
  { id: 'meetings', label: 'Meeting Intelligence', icon: AudioLines },
  { id: 'knowledge', label: 'Project Knowledge', icon: BookOpen },
];

export function WorkspaceShell({
  activeView,
  projects,
  activeProject,
  loadingProjects,
  onSelectView,
  onSelectProject,
  onNewAnalysis,
  onRequestDeleteProject,
  onGoHome,
  children,
}: WorkspaceShellProps) {
  const { user, signOutUser } = useAuth();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const activeNavLabel =
    NAV_ITEMS.find((i) => i.id === activeView)?.label || 'Workspace';

  const sidebarContent = (
    <div className="flex flex-col h-full bg-white border-r border-[#E6E2EE]">
      {/* Brand Row */}
      <div className="h-16 px-5 border-b border-[#E6E2EE] flex items-center justify-between gap-2 shrink-0">
        <button
          type="button"
          onClick={onGoHome}
          aria-label="BriefReady Home"
          className="flex items-center cursor-pointer rounded-lg focus:outline-none focus-visible:ring-2 focus-visible:ring-[#4C1D95]"
        >
          <BriefReadyLogo variant="full" size="md" />
        </button>
        <button
          type="button"
          onClick={() => setMobileMenuOpen(false)}
          aria-label="Close navigation menu"
          className="lg:hidden p-1.5 text-[#64748B] hover:text-[#0F172A]"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Primary New Analysis Button */}
      <div className="p-4 border-b border-[#E6E2EE]">
        <button
          type="button"
          onClick={() => {
            onNewAnalysis();
            setMobileMenuOpen(false);
          }}
          className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-semibold text-white bg-[#4C1D95] hover:bg-[#3B0764] rounded-xl transition-colors cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          New Requirement Analysis
        </button>
      </div>

      {/* Workspace Navigation */}
      <nav className="p-3 space-y-1 border-b border-[#E6E2EE]">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const active = activeView === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                onSelectView(item.id);
                setMobileMenuOpen(false);
              }}
              className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-sm font-medium transition-colors cursor-pointer ${
                active
                  ? 'bg-[#EDE9FE] text-[#4C1D95]'
                  : 'text-[#475569] hover:bg-[#FAF9FC] hover:text-[#0F172A]'
              }`}
            >
              <Icon className="w-4 h-4 shrink-0" />
              <span className="truncate">{item.label}</span>
            </button>
          );
        })}
      </nav>

      {/* Saved Projects List */}
      <div className="flex-1 overflow-y-auto p-3 space-y-2">
        <div className="px-2 flex items-center justify-between text-xs font-medium text-[#64748B]">
          <span>Saved Projects</span>
          <span className="font-mono tabular-nums">{projects.length}</span>
        </div>

        {loadingProjects ? (
          <div className="space-y-2 px-2 py-2">
            {[1, 2, 3].map((n) => (
              <div
                key={n}
                className="h-12 rounded-lg bg-[#F3F1F7] animate-pulse"
              />
            ))}
          </div>
        ) : projects.length === 0 ? (
          <div className="px-3 py-6 text-center space-y-1.5">
            <FolderOpen className="w-5 h-5 text-[#94A3B8] mx-auto" />
            <p className="text-xs text-[#64748B]">
              Analyzed briefs appear here and persist automatically.
            </p>
          </div>
        ) : (
          <div className="space-y-1">
            {projects.map((p) => {
              const selected = activeProject?.id === p.id;
              const readiness =
                READINESS_SHORT[p.readinessStatus] ||
                READINESS_SHORT.needs_clarification;
              return (
                <div
                  key={p.id}
                  className={`group flex items-center justify-between gap-2 rounded-lg px-3 py-2.5 transition-colors ${
                    selected
                      ? 'bg-[#F3F1F7] text-[#0F172A]'
                      : 'text-[#334155] hover:bg-[#FAF9FC]'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => {
                      onSelectProject(p.id);
                      setMobileMenuOpen(false);
                    }}
                    className="flex-1 min-w-0 text-left cursor-pointer"
                  >
                    <div className="text-xs font-semibold truncate">
                      {p.title}
                    </div>
                    <div className="flex items-center gap-1.5 text-[11px] text-[#64748B] mt-0.5 tabular-nums">
                      <span className={`font-medium ${readiness.className}`}>
                        {readiness.text}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>{p.confirmedCount}C</span>
                      <span>{p.unclearCount}U</span>
                      <span>{p.missingCount}M</span>
                    </div>
                  </button>
                  <button
                    type="button"
                    aria-label={`Delete ${p.title}`}
                    onClick={() => onRequestDeleteProject(p)}
                    className="opacity-0 group-hover:opacity-100 focus:opacity-100 p-1 text-[#94A3B8] hover:text-[#B91C1C] transition-all cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* User Account Footer */}
      <div className="p-3 border-t border-[#E6E2EE] space-y-2 shrink-0">
        {user && (
          <div className="px-2 py-1 flex items-center justify-between gap-2">
            <div className="min-w-0">
              <div className="text-xs font-semibold text-[#0F172A] truncate">
                {user.displayName || 'Workspace Member'}
              </div>
              <div className="text-[11px] text-[#64748B] truncate">
                {user.email}
              </div>
            </div>
            <button
              type="button"
              onClick={signOutUser}
              title="Sign out"
              className="p-1.5 text-[#64748B] hover:text-[#0F172A] rounded-lg hover:bg-[#F3F1F7] transition-colors shrink-0 cursor-pointer"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        )}
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-[#FAF9FC] flex">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:block w-[264px] shrink-0 sticky top-0 h-screen">
        {sidebarContent}
      </aside>

      {/* Mobile Drawer */}
      <AnimatePresence>
        {mobileMenuOpen && (
          <div className="fixed inset-0 z-40 lg:hidden flex">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setMobileMenuOpen(false)}
              className="fixed inset-0 bg-[#0F172A]/40"
            />
            <motion.aside
              initial={{ x: -280 }}
              animate={{ x: 0 }}
              exit={{ x: -280 }}
              transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
              className="relative z-10 w-[272px] max-w-[85vw] h-full"
            >
              {sidebarContent}
            </motion.aside>
          </div>
        )}
      </AnimatePresence>

      {/* Main Content Canvas */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Contextual Workspace Header */}
        <header className="sticky top-0 z-20 h-16 bg-[#FAF9FC]/90 backdrop-blur-md border-b border-[#E6E2EE] px-4 sm:px-6 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open navigation menu"
              className="lg:hidden p-2 rounded-lg text-[#475569] hover:bg-[#F3F1F7]"
            >
              <Menu className="w-5 h-5" />
            </button>
            <button
              type="button"
              onClick={onGoHome}
              aria-label="BriefReady Home"
              className="lg:hidden flex items-center shrink-0 cursor-pointer"
            >
              <BriefReadyLogo variant="icon" size="sm" />
            </button>
            <div className="flex items-center gap-2 text-xs sm:text-sm text-[#64748B] truncate">
              <button
                type="button"
                onClick={onGoHome}
                className="hover:text-[#0F172A] transition-colors inline-flex items-center gap-1 whitespace-nowrap cursor-pointer"
              >
                <Home className="w-3.5 h-3.5" />
                Home
              </button>
              <span aria-hidden="true">/</span>
              {activeProject && (
                <>
                  <span className="truncate max-w-[180px] sm:max-w-[260px] text-[#334155]">
                    {activeProject.title}
                  </span>
                  <span aria-hidden="true">/</span>
                </>
              )}
              <span className="font-semibold text-[#0F172A] whitespace-nowrap">
                {activeNavLabel}
              </span>
            </div>
          </div>

          <div className="hidden sm:flex items-center gap-1 p-1 bg-[#F3F1F7] rounded-lg shrink-0">
            {NAV_ITEMS.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectView(item.id)}
                className={`px-3 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  activeView === item.id
                    ? 'bg-white text-[#4C1D95] shadow-sm'
                    : 'text-[#475569] hover:text-[#0F172A]'
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>
        </header>

        <main className="flex-1 min-w-0">{children}</main>
      </div>
    </div>
  );
}
