import { useCallback, useEffect, useState } from 'react';
import {
  Video,
  HardDrive,
  Search,
  RefreshCw,
  Loader2,
  FolderGit2,
  Calendar,
  Sparkles,
  AlertTriangle,
  ShieldCheck,
  CheckCircle2,
  LogOut,
  FileText,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import {
  downloadGoogleDriveTranscript,
  fetchGoogleMeetTranscriptText,
  listGoogleDriveTranscriptFiles,
  listGoogleMeetConferences,
  WorkspaceApiError,
} from '../lib/googleWorkspaceMeetings.ts';
import type { ProjectSummaryRecord } from '../types/briefready.ts';
import type {
  GoogleDriveFileItem,
  GoogleMeetConferenceItem,
  IngestMeetingPayload,
} from '../types/meetings.ts';

interface GoogleWorkspaceSyncPanelProps {
  projects: ProjectSummaryRecord[];
  defaultProjectId: number | null;
  busy: boolean;
  onImportTextAndAnalyze: (payload: IngestMeetingPayload) => Promise<void>;
  onImportFileAndAnalyze: (input: {
    file: File;
    projectName: string;
    meetingTitle: string;
    meetingDate: string;
    projectId: number | null;
    consentConfirmed: boolean;
    sourceType: 'google_meet';
  }) => Promise<void>;
}

function formatDriveMimeLabel(mimeType: string): string {
  if (mimeType === 'application/vnd.google-apps.document') return 'Google Doc';
  if (mimeType === 'application/pdf') return 'PDF';
  if (
    mimeType ===
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
  ) {
    return 'DOCX';
  }
  return 'TXT';
}

function formatIsoDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return new Date().toISOString().slice(0, 10);
  return d.toISOString().slice(0, 10);
}

function formatShortDateTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function GoogleBrandGIcon() {
  return (
    <svg
      className="w-4 h-4 shrink-0"
      viewBox="0 0 24 24"
      aria-hidden="true"
    >
      <path
        fill="#4285F4"
        d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17z"
      />
      <path
        fill="#34A853"
        d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24z"
      />
      <path
        fill="#FBBC05"
        d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14z"
      />
      <path
        fill="#EA4335"
        d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96z"
      />
    </svg>
  );
}

export function GoogleWorkspaceSyncPanel({
  projects,
  defaultProjectId,
  busy,
  onImportTextAndAnalyze,
  onImportFileAndAnalyze,
}: GoogleWorkspaceSyncPanelProps) {
  const {
    workspaceAccessToken,
    connectingWorkspace,
    authError,
    connectGoogleWorkspace,
    clearWorkspaceToken,
  } = useAuth();

  const initialProject = projects.find((p) => p.id === defaultProjectId) ?? null;

  const [sourceSubTab, setSourceSubTab] = useState<'drive' | 'meet'>('meet');
  const [meetItems, setMeetItems] = useState<GoogleMeetConferenceItem[]>([]);
  const [driveItems, setDriveItems] = useState<GoogleDriveFileItem[]>([]);
  const [driveQuery, setDriveQuery] = useState('');
  const [loadingMeet, setLoadingMeet] = useState(false);
  const [loadingDrive, setLoadingDrive] = useState(false);
  const [meetNotice, setMeetNotice] = useState<string | null>(null);
  const [driveError, setDriveError] = useState<string | null>(null);
  const [importing, setImporting] = useState(false);
  const [importError, setImportError] = useState<string | null>(null);

  const [selectedMeet, setSelectedMeet] =
    useState<GoogleMeetConferenceItem | null>(null);
  const [selectedDrive, setSelectedDrive] =
    useState<GoogleDriveFileItem | null>(null);

  const [selectedProjectId, setSelectedProjectId] = useState<string>(
    initialProject ? String(initialProject.id) : ''
  );
  const [projectName, setProjectName] = useState(initialProject?.title || '');
  const [meetingTitle, setMeetingTitle] = useState('');
  const [meetingDate, setMeetingDate] = useState(() =>
    new Date().toISOString().slice(0, 10)
  );
  const [consentConfirmed, setConsentConfirmed] = useState(false);

  const loadMeet = useCallback(
    async (token: string) => {
      setLoadingMeet(true);
      setMeetNotice(null);
      try {
        const items = await listGoogleMeetConferences(token);
        setMeetItems(items);
        if (items.length === 0) {
          setMeetNotice(
            'No recent Google Meet conference records were returned for this account. You can import saved Google Meet transcript Docs directly from the Google Drive tab.'
          );
        }
      } catch (err) {
        if (err instanceof WorkspaceApiError && err.status === 401) {
          clearWorkspaceToken();
          setMeetNotice(
            'Your Google Workspace session expired. Click Connect Google Meet & Drive to authorize again.'
          );
        } else if (err instanceof WorkspaceApiError && err.status === 403) {
          setMeetNotice(
            'Google Meet API returned restricted access (Meet transcripts require a Google Workspace plan with transcription enabled). Switch to the Google Drive tab to browse and import any transcript Google Doc, TXT, DOCX, or PDF.'
          );
        } else {
          setMeetNotice(
            err instanceof Error
              ? err.message
              : 'Unable to fetch Google Meet sessions.'
          );
        }
      } finally {
        setLoadingMeet(false);
      }
    },
    [clearWorkspaceToken]
  );

  const loadDrive = useCallback(
    async (token: string, query = '') => {
      setLoadingDrive(true);
      setDriveError(null);
      try {
        const files = await listGoogleDriveTranscriptFiles(token, query);
        setDriveItems(files);
      } catch (err) {
        if (err instanceof WorkspaceApiError && err.status === 401) {
          clearWorkspaceToken();
          setDriveError(
            'Your Google Workspace session expired. Click Connect Google Meet & Drive to authorize again.'
          );
        } else {
          setDriveError(
            err instanceof Error
              ? err.message
              : 'Unable to list Google Drive transcript files.'
          );
        }
      } finally {
        setLoadingDrive(false);
      }
    },
    [clearWorkspaceToken]
  );

  useEffect(() => {
    if (!workspaceAccessToken) return;
    loadMeet(workspaceAccessToken);
    loadDrive(workspaceAccessToken, '');
  }, [workspaceAccessToken, loadMeet, loadDrive]);

  const handleProjectChange = (val: string) => {
    setSelectedProjectId(val);
    if (val) {
      const found = projects.find((p) => String(p.id) === val);
      if (found) setProjectName(found.title);
    }
  };

  const handleSelectMeet = (item: GoogleMeetConferenceItem) => {
    setSelectedMeet(item);
    setSelectedDrive(null);
    setImportError(null);
    setMeetingTitle(`Google Meet Session (${item.meetingCode})`);
    setMeetingDate(formatIsoDate(item.startTime));
  };

  const handleSelectDrive = (file: GoogleDriveFileItem) => {
    setSelectedDrive(file);
    setSelectedMeet(null);
    setImportError(null);
    const cleanedTitle = file.name.replace(/\.(txt|docx|pdf)$/i, '');
    setMeetingTitle(cleanedTitle);
    setMeetingDate(formatIsoDate(file.modifiedTime));
  };

  const handleImportSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setImportError(null);

    if (!workspaceAccessToken) {
      setImportError('Connect Google Meet & Drive first.');
      return;
    }
    if (!selectedMeet && !selectedDrive) {
      setImportError(
        'Select a Google Meet session or Google Drive transcript file to import.'
      );
      return;
    }
    if (!projectName.trim()) {
      setImportError('Please enter a project name.');
      return;
    }
    if (!meetingTitle.trim()) {
      setImportError('Please enter a meeting title.');
      return;
    }
    if (!consentConfirmed) {
      setImportError(
        'Please confirm participant consent before importing and analyzing this transcript.'
      );
      return;
    }

    setImporting(true);
    try {
      if (selectedMeet) {
        const fetched = await fetchGoogleMeetTranscriptText(
          workspaceAccessToken,
          selectedMeet
        );
        await onImportTextAndAnalyze({
          projectName: projectName.trim(),
          meetingTitle: meetingTitle.trim(),
          meetingDate,
          projectId: selectedProjectId ? Number(selectedProjectId) : null,
          sourceType: 'google_meet',
          originalFilename: fetched.filename,
          fileType: 'google_doc',
          transcriptText: fetched.text,
          consentConfirmed: true,
        });
      } else if (selectedDrive) {
        const downloaded = await downloadGoogleDriveTranscript(
          workspaceAccessToken,
          selectedDrive
        );
        if (downloaded.kind === 'text') {
          await onImportTextAndAnalyze({
            projectName: projectName.trim(),
            meetingTitle: meetingTitle.trim(),
            meetingDate,
            projectId: selectedProjectId ? Number(selectedProjectId) : null,
            sourceType: 'google_meet',
            originalFilename: downloaded.filename,
            fileType: downloaded.fileType,
            transcriptText: downloaded.text,
            consentConfirmed: true,
          });
        } else {
          await onImportFileAndAnalyze({
            file: downloaded.file,
            projectName: projectName.trim(),
            meetingTitle: meetingTitle.trim(),
            meetingDate,
            projectId: selectedProjectId ? Number(selectedProjectId) : null,
            consentConfirmed: true,
            sourceType: 'google_meet',
          });
        }
      }
    } catch (err) {
      if (err instanceof WorkspaceApiError && err.status === 401) {
        clearWorkspaceToken();
        setImportError(
          'Your Google OAuth session expired. Reconnect Google Meet & Drive and retry.'
        );
      } else {
        setImportError(
          err instanceof Error
            ? err.message
            : 'Unable to import the selected transcript from Google.'
        );
      }
    } finally {
      setImporting(false);
    }
  };

  if (!workspaceAccessToken) {
    return (
      <div className="rounded-2xl bg-white border border-[#E6E2EE] p-6 sm:p-8 space-y-5">
        <div className="space-y-2 max-w-2xl">
          <h2 className="text-lg font-semibold text-[#0F172A]">
            Official Google Meet &amp; Google Drive Transcript Sync
          </h2>
          <p className="text-sm text-[#475569] leading-relaxed">
            Authorize read-only access to your Google Meet conference transcripts
            and Google Drive meeting documents (Google Docs, TXT, DOCX, PDF) so
            BriefReady can import and check them against your project brief.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs text-[#334155]">
          <div className="rounded-xl bg-[#FAF9FC] border border-[#E6E2EE] p-3.5 space-y-1">
            <div className="font-semibold text-[#0F172A] flex items-center gap-1.5">
              <Video className="w-3.5 h-3.5 text-[#4C1D95]" />
              Google Meet v2 Read-Only
            </div>
            <p className="text-[#64748B] leading-relaxed">
              Lists recent Google Meet conference records and fetches available
              transcript entries or attached transcript Google Docs.
            </p>
          </div>
          <div className="rounded-xl bg-[#FAF9FC] border border-[#E6E2EE] p-3.5 space-y-1">
            <div className="font-semibold text-[#0F172A] flex items-center gap-1.5">
              <HardDrive className="w-3.5 h-3.5 text-[#4C1D95]" />
              Google Drive v3 Read-Only
            </div>
            <p className="text-[#64748B] leading-relaxed">
              Searches your Meet Recordings &amp; Drive folder for Google Docs,
              TXT, DOCX, and PDF meeting transcripts without modifying any files.
            </p>
          </div>
        </div>

        {authError && (
          <div className="rounded-xl bg-[#FEF2F2] border border-[#FECACA] p-3 text-xs text-[#991B1B]">
            {authError}
          </div>
        )}

        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 pt-3 border-t border-[#E6E2EE]">
          <div className="flex items-center gap-2 text-xs text-[#64748B]">
            <ShieldCheck className="w-4 h-4 text-[#4C1D95] shrink-0" />
            <span>
              OAuth access token stays strictly in browser memory and clears on
              sign-out or reload.
            </span>
          </div>

          <button
            type="button"
            disabled={connectingWorkspace}
            onClick={connectGoogleWorkspace}
            className="inline-flex items-center justify-center gap-2.5 px-4 py-2.5 text-sm font-medium text-[#1F1F1F] bg-white border border-[#747775] hover:bg-[#F8FAFC] disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer shadow-xs"
          >
            {connectingWorkspace ? (
              <Loader2 className="w-4 h-4 animate-spin text-[#4C1D95]" />
            ) : (
              <GoogleBrandGIcon />
            )}
            <span>
              {connectingWorkspace
                ? 'Connecting Google...'
                : 'Sign in with Google for Meet & Drive'}
            </span>
          </button>
        </div>
      </div>
    );
  }

  return (
    <form
      onSubmit={handleImportSubmit}
      className="rounded-2xl bg-white border border-[#E6E2EE] p-6 space-y-6"
    >
      {/* Connected Header & Sub-tab Switcher */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pb-4 border-b border-[#E6E2EE]">
        <div className="flex items-center gap-1 p-1 bg-[#F3F1F7] rounded-lg self-start">
          <button
            type="button"
            onClick={() => setSourceSubTab('meet')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap cursor-pointer ${
              sourceSubTab === 'meet'
                ? 'bg-white text-[#4C1D95] shadow-xs'
                : 'text-[#475569] hover:text-[#0F172A]'
            }`}
          >
            <Video className="w-3.5 h-3.5" />
            Google Meet Sessions ({meetItems.length})
          </button>
          <button
            type="button"
            onClick={() => setSourceSubTab('drive')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap cursor-pointer ${
              sourceSubTab === 'drive'
                ? 'bg-white text-[#4C1D95] shadow-xs'
                : 'text-[#475569] hover:text-[#0F172A]'
            }`}
          >
            <HardDrive className="w-3.5 h-3.5" />
            Google Drive Transcripts ({driveItems.length})
          </button>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => {
              if (sourceSubTab === 'meet') loadMeet(workspaceAccessToken);
              else loadDrive(workspaceAccessToken, driveQuery);
            }}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#334155] bg-white border border-[#E6E2EE] hover:bg-[#FAF9FC] rounded-lg transition-colors whitespace-nowrap cursor-pointer"
          >
            <RefreshCw
              className={`w-3.5 h-3.5 ${
                loadingMeet || loadingDrive ? 'animate-spin' : ''
              }`}
            />
            Refresh
          </button>
          <button
            type="button"
            onClick={clearWorkspaceToken}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#64748B] hover:text-[#0F172A] rounded-lg transition-colors whitespace-nowrap cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            Disconnect
          </button>
        </div>
      </div>

      {/* Sub-tab Content */}
      {sourceSubTab === 'meet' ? (
        <div className="space-y-3">
          {meetNotice && (
            <div className="rounded-xl bg-[#FAF9FC] border border-[#E6E2EE] p-3.5 text-xs text-[#475569] flex items-start justify-between gap-3">
              <span>{meetNotice}</span>
              <button
                type="button"
                onClick={() => setSourceSubTab('drive')}
                className="font-semibold text-[#4C1D95] hover:underline whitespace-nowrap shrink-0 cursor-pointer"
              >
                Browse Google Drive
              </button>
            </div>
          )}

          {loadingMeet ? (
            <div className="py-8 flex items-center justify-center gap-2 text-xs text-[#64748B]">
              <Loader2 className="w-4 h-4 animate-spin text-[#4C1D95]" />
              Loading recent Google Meet conference records...
            </div>
          ) : meetItems.length > 0 ? (
            <div className="divide-y divide-[#E6E2EE] rounded-xl border border-[#E6E2EE] overflow-hidden max-h-60 overflow-y-auto">
              {meetItems.map((item) => {
                const hasTranscript = Boolean(
                  item.transcriptName || item.googleDocId
                );
                const isSelected =
                  selectedMeet?.conferenceRecordName ===
                  item.conferenceRecordName;
                return (
                  <button
                    key={item.conferenceRecordName}
                    type="button"
                    disabled={!hasTranscript}
                    onClick={() => handleSelectMeet(item)}
                    className={`w-full text-left px-4 py-3 flex items-center justify-between gap-4 transition-colors ${
                      isSelected
                        ? 'bg-[#EDE9FE]/45'
                        : hasTranscript
                          ? 'hover:bg-[#FAF9FC] cursor-pointer'
                          : 'opacity-55 cursor-not-allowed bg-[#FAF9FC]/50'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="text-sm font-semibold text-[#0F172A] truncate">
                        Meeting {item.meetingCode}
                      </div>
                      <div className="text-xs text-[#64748B] mt-0.5 flex flex-wrap items-center gap-x-2 tabular-nums">
                        <span className="font-mono">
                          {formatShortDateTime(item.startTime)}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>
                          {hasTranscript
                            ? item.googleDocId
                              ? 'Transcript Google Doc ready'
                              : 'Transcript entries ready'
                            : 'No transcript recorded'}
                        </span>
                      </div>
                    </div>
                    {isSelected && (
                      <CheckCircle2 className="w-4 h-4 text-[#4C1D95] shrink-0" />
                    )}
                  </button>
                );
              })}
            </div>
          ) : null}
        </div>
      ) : (
        <div className="space-y-3">
          <div className="flex gap-2">
            <div className="relative flex-1">
              <Search className="w-3.5 h-3.5 text-[#94A3B8] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={driveQuery}
                onChange={(e) => setDriveQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    loadDrive(workspaceAccessToken, driveQuery);
                  }
                }}
                placeholder="Search Drive by title (e.g., Transcript, Discovery Call, Meet)..."
                className="w-full rounded-lg border border-[#E6E2EE] bg-[#FAF9FC] pl-8 pr-3 py-2 text-xs text-[#0F172A] placeholder:text-[#94A3B8] focus:bg-white focus:border-[#4C1D95] focus:outline-none"
              />
            </div>
            <button
              type="button"
              onClick={() => loadDrive(workspaceAccessToken, driveQuery)}
              className="px-3.5 py-2 text-xs font-semibold text-[#4C1D95] bg-[#EDE9FE]/60 hover:bg-[#EDE9FE] rounded-lg transition-colors whitespace-nowrap cursor-pointer"
            >
              Search
            </button>
          </div>

          {driveError && (
            <div className="rounded-xl bg-[#FEF2F2] border border-[#FECACA] p-3 text-xs text-[#991B1B]">
              {driveError}
            </div>
          )}

          {loadingDrive ? (
            <div className="py-8 flex items-center justify-center gap-2 text-xs text-[#64748B]">
              <Loader2 className="w-4 h-4 animate-spin text-[#4C1D95]" />
              Listing Google Drive transcript documents...
            </div>
          ) : driveItems.length === 0 ? (
            <div className="rounded-xl border border-[#E6E2EE] bg-[#FAF9FC] p-6 text-center text-xs text-[#64748B]">
              No matching Google Docs, TXT, DOCX, or PDF files found in your
              Drive.
            </div>
          ) : (
            <div className="divide-y divide-[#E6E2EE] rounded-xl border border-[#E6E2EE] overflow-hidden max-h-60 overflow-y-auto">
              {driveItems.map((file) => {
                const isSelected = selectedDrive?.id === file.id;
                return (
                  <button
                    key={file.id}
                    type="button"
                    onClick={() => handleSelectDrive(file)}
                    className={`w-full text-left px-4 py-3 flex items-center justify-between gap-4 transition-colors cursor-pointer ${
                      isSelected ? 'bg-[#EDE9FE]/45' : 'hover:bg-[#FAF9FC]'
                    }`}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <FileText className="w-4 h-4 text-[#4C1D95] shrink-0" />
                      <div className="min-w-0">
                        <div className="text-sm font-semibold text-[#0F172A] truncate">
                          {file.name}
                        </div>
                        <div className="text-xs text-[#64748B] mt-0.5 flex flex-wrap items-center gap-x-2 tabular-nums">
                          <span>{formatDriveMimeLabel(file.mimeType)}</span>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono">
                            Updated {formatShortDateTime(file.modifiedTime)}
                          </span>
                        </div>
                      </div>
                    </div>
                    {isSelected && (
                      <CheckCircle2 className="w-4 h-4 text-[#4C1D95] shrink-0" />
                    )}
                  </button>
                );
              })}
            </div>
          )}
        </div>
      )}

      {importError && (
        <div
          role="alert"
          className="rounded-xl bg-[#FEF2F2] border border-[#FECACA] p-3.5 flex items-start gap-2.5 text-xs text-[#991B1B]"
        >
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-[#B91C1C]" />
          <span>{importError}</span>
        </div>
      )}

      {/* Project Comparison & Metadata */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2 border-t border-[#E6E2EE]">
        <div className="space-y-1.5 md:col-span-2">
          <label
            htmlFor="workspace-project-select"
            className="flex items-center gap-1.5 text-xs font-medium text-[#475569]"
          >
            <FolderGit2 className="w-3.5 h-3.5 text-[#4C1D95]" />
            Compare Against Existing BriefReady Project (Optional)
          </label>
          <select
            id="workspace-project-select"
            value={selectedProjectId}
            onChange={(e) => handleProjectChange(e.target.value)}
            className="w-full rounded-lg border border-[#E6E2EE] bg-[#FAF9FC] px-3.5 py-2.5 text-sm text-[#0F172A] focus:bg-white focus:border-[#4C1D95] focus:outline-none"
          >
            <option value="">
              Standalone meeting analysis (no existing project linked)
            </option>
            {projects.map((p) => (
              <option key={p.id} value={String(p.id)}>
                {p.title} ({p.confirmedCount} confirmed · {p.unclearCount}{' '}
                unclear · {p.missingCount} missing)
              </option>
            ))}
          </select>
        </div>

        <div className="space-y-1.5">
          <label
            htmlFor="workspace-project-name"
            className="block text-xs font-medium text-[#475569]"
          >
            Project Name
          </label>
          <input
            id="workspace-project-name"
            type="text"
            required
            maxLength={160}
            value={projectName}
            onChange={(e) => setProjectName(e.target.value)}
            placeholder="e.g., E-Commerce Storefront"
            className="w-full rounded-lg border border-[#E6E2EE] bg-[#FAF9FC] px-3.5 py-2.5 text-sm text-[#0F172A] placeholder:text-[#94A3B8] focus:bg-white focus:border-[#4C1D95] focus:outline-none"
          />
        </div>

        <div className="space-y-1.5">
          <label
            htmlFor="workspace-meeting-date"
            className="flex items-center gap-1.5 text-xs font-medium text-[#475569]"
          >
            <Calendar className="w-3.5 h-3.5 text-[#64748B]" />
            Meeting Date
          </label>
          <input
            id="workspace-meeting-date"
            type="date"
            required
            value={meetingDate}
            onChange={(e) => setMeetingDate(e.target.value)}
            className="w-full rounded-lg border border-[#E6E2EE] bg-[#FAF9FC] px-3.5 py-2.5 text-sm text-[#0F172A] font-mono tabular-nums focus:bg-white focus:border-[#4C1D95] focus:outline-none"
          />
        </div>

        <div className="space-y-1.5 md:col-span-2">
          <label
            htmlFor="workspace-meeting-title"
            className="block text-xs font-medium text-[#475569]"
          >
            Meeting Title
          </label>
          <input
            id="workspace-meeting-title"
            type="text"
            required
            maxLength={200}
            value={meetingTitle}
            onChange={(e) => setMeetingTitle(e.target.value)}
            placeholder="Select a Meet session or Drive file above, or enter a title"
            className="w-full rounded-lg border border-[#E6E2EE] bg-[#FAF9FC] px-3.5 py-2.5 text-sm text-[#0F172A] placeholder:text-[#94A3B8] focus:bg-white focus:border-[#4C1D95] focus:outline-none"
          />
        </div>
      </div>

      {/* Explicit Participant Consent */}
      <label className="flex items-start gap-3 rounded-xl bg-[#FAF9FC] border border-[#E6E2EE] p-4 cursor-pointer">
        <input
          type="checkbox"
          checked={consentConfirmed}
          onChange={(e) => setConsentConfirmed(e.target.checked)}
          className="mt-0.5 w-4 h-4 accent-[#4C1D95] rounded shrink-0 cursor-pointer"
        />
        <span className="text-xs text-[#334155] leading-relaxed">
          <strong className="font-semibold text-[#0F172A]">
            Participant consent confirmed:
          </strong>{' '}
          I confirm participants were notified of transcription and consented to
          analyzing this Google Meet / Drive transcript in BriefReady.
        </span>
      </label>

      <div className="flex items-center justify-between gap-4 pt-2 border-t border-[#E6E2EE]">
        <div className="text-xs text-[#64748B] truncate">
          {selectedMeet
            ? `Selected Meet: ${selectedMeet.meetingCode}`
            : selectedDrive
              ? `Selected Drive file: ${selectedDrive.name}`
              : 'Select a Meet session or Drive document above'}
        </div>
        <button
          type="submit"
          disabled={
            busy ||
            importing ||
            (!selectedMeet && !selectedDrive) ||
            !consentConfirmed
          }
          className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-[#4C1D95] hover:bg-[#3B0764] disabled:bg-[#94A3B8] disabled:cursor-not-allowed rounded-xl transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          {importing || busy ? (
            <Loader2 className="w-4 h-4 animate-spin" />
          ) : (
            <Sparkles className="w-4 h-4" />
          )}
          {importing || busy
            ? 'Importing...'
            : 'Import & Analyze Transcript'}
        </button>
      </div>
    </form>
  );
}
