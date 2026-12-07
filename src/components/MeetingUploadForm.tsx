import { useRef, useState } from 'react';
import {
  Upload,
  FileText,
  Sparkles,
  ShieldCheck,
  AlertTriangle,
  Calendar,
  FolderGit2,
  X,
  Video,
  Puzzle,
} from 'lucide-react';
import type { ProjectSummaryRecord } from '../types/briefready.ts';
import type {
  IngestMeetingPayload,
  MeetingSourceType,
} from '../types/meetings.ts';
import { GoogleWorkspaceSyncPanel } from './GoogleWorkspaceSyncPanel.tsx';
import { ChromeExtensionPanel } from './ChromeExtensionPanel.tsx';

interface MeetingUploadFormProps {
  projects: ProjectSummaryRecord[];
  defaultProjectId: number | null;
  groqConfigured: boolean | null;
  uploading: boolean;
  errorMessage: string | null;
  onSubmitUpload: (input: {
    file: File;
    projectName: string;
    meetingTitle: string;
    meetingDate: string;
    projectId: number | null;
    consentConfirmed: boolean;
    sourceType?: MeetingSourceType;
  }) => Promise<void>;
  onIngestTextAndAnalyze: (payload: IngestMeetingPayload) => Promise<void>;
  onNotify: (message: string, tone: 'success' | 'error' | 'info') => void;
  onCancel?: () => void;
}

const SAMPLE_ECOMMERCE_TRANSCRIPT = `[00:00:12] Priya (Client): Thanks for jumping on. We reviewed the initial e-commerce brief and want to walk through details before kickoff.
[00:01:05] Alex (Lead Developer): Great. On the product listing side, how do you want customers to browse items?
[00:01:28] Priya (Client): Definitely product categories with filters for price and availability. That is a must-have for launch.
[00:02:14] Priya (Client): Also, most of our shoppers are on phones, so we definitely need a mobile-friendly responsive design from day one.
[00:03:02] Alex (Lead Developer): Got it. What about online payments? Have you chosen Stripe, Razorpay, or PayPal yet?
[00:03:29] Priya (Client): We talked internally about Stripe and Razorpay, especially for UPI and cards, but our finance lead hasn't signed off on the gateway provider yet. We'll decide by next Friday.
[00:04:40] Alex (Lead Developer): Okay, we'll keep payment gateway selection open until finance confirms. What about launch speed and design expectations?
[00:05:10] Priya (Client): We want the storefront to feel super fast and clean, and actually instead of launching in 8 weeks like we mentioned earlier, marketing wants a soft launch in 5 weeks if possible.
[00:06:00] Alex (Lead Developer): I'll send over a revised milestone breakdown by Wednesday, and Priya can share the brand logo files once your designer wraps up.`;

const INGESTION_SOURCES = [
  {
    name: 'Google Meet & Drive OAuth',
    status: 'Active',
    detail: 'Official read-only OAuth sync for Meet transcripts and Drive Docs',
  },
  {
    name: 'BriefReady Chrome Extension',
    status: 'Active',
    detail: 'Side Panel for Meet, Zoom Web, and Teams Web with consent gate',
  },
  {
    name: 'Zoom & Teams Cloud APIs',
    status: 'Planned',
    detail: 'Direct cloud recording transcript sync (use Chrome Extension today)',
  },
];

function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function MeetingUploadForm({
  projects,
  defaultProjectId,
  groqConfigured,
  uploading,
  errorMessage,
  onSubmitUpload,
  onIngestTextAndAnalyze,
  onNotify,
  onCancel,
}: MeetingUploadFormProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const initialProject = projects.find((p) => p.id === defaultProjectId) ?? null;

  const [intakeTab, setIntakeTab] = useState<'upload' | 'google' | 'extension'>(
    'upload'
  );
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [dragActive, setDragActive] = useState(false);
  const [selectedProjectId, setSelectedProjectId] = useState<string>(
    initialProject ? String(initialProject.id) : ''
  );
  const [projectName, setProjectName] = useState(
    initialProject?.title || ''
  );
  const [meetingTitle, setMeetingTitle] = useState('');
  const [meetingDate, setMeetingDate] = useState(() =>
    new Date().toISOString().slice(0, 10)
  );
  const [consentConfirmed, setConsentConfirmed] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);

  const handleProjectChange = (val: string) => {
    setSelectedProjectId(val);
    if (val) {
      const found = projects.find((p) => String(p.id) === val);
      if (found) setProjectName(found.title);
    }
  };

  const acceptFile = (file: File | null) => {
    setLocalError(null);
    if (!file) return;
    const lower = file.name.toLowerCase();
    if (
      !lower.endsWith('.txt') &&
      !lower.endsWith('.docx') &&
      !lower.endsWith('.pdf')
    ) {
      setLocalError(
        'Unsupported file format. Please upload a .txt, .docx, or .pdf transcript.'
      );
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setLocalError('File exceeds the 5 MB limit.');
      return;
    }
    setSelectedFile(file);
  };

  const handleLoadSample = () => {
    const sampleFile = new File(
      [SAMPLE_ECOMMERCE_TRANSCRIPT],
      'ecommerce-discovery-call.txt',
      { type: 'text/plain' }
    );
    setSelectedFile(sampleFile);
    if (!projectName.trim()) {
      setProjectName('E-Commerce Storefront');
    }
    if (!meetingTitle.trim()) {
      setMeetingTitle('Scope & Payment Discovery Call');
    }
    setConsentConfirmed(true);
    setLocalError(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLocalError(null);

    if (!selectedFile) {
      setLocalError('Please choose a TXT, DOCX, or PDF transcript file.');
      return;
    }
    if (!projectName.trim()) {
      setLocalError('Please enter a project name.');
      return;
    }
    if (!meetingTitle.trim()) {
      setLocalError('Please enter a meeting title.');
      return;
    }
    if (!consentConfirmed) {
      setLocalError(
        'Please confirm participant consent before uploading and analyzing this transcript.'
      );
      return;
    }

    await onSubmitUpload({
      file: selectedFile,
      projectName: projectName.trim(),
      meetingTitle: meetingTitle.trim(),
      meetingDate,
      projectId: selectedProjectId ? Number(selectedProjectId) : null,
      consentConfirmed,
    });
  };

  const displayError = localError || errorMessage;

  return (
    <div className="max-w-4xl mx-auto py-6 px-4 sm:px-6 space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-4">
        <div className="space-y-1.5">
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-[#0F172A]">
            Meeting Intelligence
          </h1>
          <p className="text-sm sm:text-base text-[#475569] leading-relaxed max-w-2xl">
            Upload a client meeting transcript to detect confirmed agreements,
            unfinalized decisions, contradictions, missing requirements, and scope
            gaps against your BriefReady project brief.
          </p>
        </div>
        {onCancel && (
          <button
            type="button"
            onClick={onCancel}
            className="px-3.5 py-2 text-xs font-semibold text-[#334155] bg-white border border-[#E6E2EE] hover:bg-[#F3F1F7] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer self-start"
          >
            Back to Meeting Report
          </button>
        )}
      </div>

      {groqConfigured === false && (
        <div className="rounded-xl bg-[#FFFBEB] border border-[#FDE68A] p-4 flex items-start gap-3 text-sm text-[#92400E]">
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-[#B45309]" />
          <div>
            <span className="font-semibold">Groq API key not configured: </span>
            Transcript upload works now, and adding{' '}
            <code className="font-mono text-xs bg-white/80 px-1.5 py-0.5 rounded">
              GROQ_API_KEY
            </code>{' '}
            in AI Studio Settings → Secrets enables live Groq meeting analysis.
          </div>
        </div>
      )}

      {displayError && (
        <div
          role="alert"
          className="rounded-xl bg-[#FEF2F2] border border-[#FECACA] p-4 flex items-start gap-3 text-sm text-[#991B1B]"
        >
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-[#B91C1C]" />
          <span>{displayError}</span>
        </div>
      )}

      {/* 3-Tab Meeting Ingestion Mode Switcher */}
      <div
        role="tablist"
        aria-label="Meeting transcript ingestion sources"
        className="flex flex-wrap items-center gap-1 p-1 bg-[#F3F1F7] rounded-xl w-fit"
      >
        <button
          type="button"
          role="tab"
          aria-selected={intakeTab === 'upload'}
          onClick={() => setIntakeTab('upload')}
          className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
            intakeTab === 'upload'
              ? 'bg-white text-[#4C1D95] shadow-xs'
              : 'text-[#475569] hover:text-[#0F172A]'
          }`}
        >
          <Upload className="w-3.5 h-3.5" />
          Upload File (TXT / DOCX / PDF)
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={intakeTab === 'google'}
          onClick={() => setIntakeTab('google')}
          className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
            intakeTab === 'google'
              ? 'bg-white text-[#4C1D95] shadow-xs'
              : 'text-[#475569] hover:text-[#0F172A]'
          }`}
        >
          <Video className="w-3.5 h-3.5" />
          Google Meet &amp; Drive
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={intakeTab === 'extension'}
          onClick={() => setIntakeTab('extension')}
          className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
            intakeTab === 'extension'
              ? 'bg-white text-[#4C1D95] shadow-xs'
              : 'text-[#475569] hover:text-[#0F172A]'
          }`}
        >
          <Puzzle className="w-3.5 h-3.5" />
          Chrome Extension
        </button>
      </div>

      {intakeTab === 'google' && (
        <GoogleWorkspaceSyncPanel
          projects={projects}
          defaultProjectId={defaultProjectId}
          busy={uploading}
          onImportTextAndAnalyze={onIngestTextAndAnalyze}
          onImportFileAndAnalyze={onSubmitUpload}
        />
      )}

      {intakeTab === 'extension' && (
        <ChromeExtensionPanel onNotify={onNotify} />
      )}

      {intakeTab === 'upload' && (
      <form
        onSubmit={handleSubmit}
        className="rounded-2xl bg-white border border-[#E6E2EE] p-6 space-y-6"
      >
        {/* File Dropzone */}
        <div className="space-y-2">
          <div className="flex items-center justify-between gap-4">
            <label className="text-xs font-semibold text-[#334155]">
              Meeting Transcript File (TXT, DOCX, or PDF · Max 5 MB)
            </label>
            <button
              type="button"
              onClick={handleLoadSample}
              className="text-xs font-medium text-[#4C1D95] hover:text-[#3B0764] hover:underline underline-offset-4 cursor-pointer"
            >
              Load sample discovery call (.txt)
            </button>
          </div>

          <div
            onDragOver={(e) => {
              e.preventDefault();
              setDragActive(true);
            }}
            onDragLeave={() => setDragActive(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragActive(false);
              const file = e.dataTransfer.files?.[0] ?? null;
              acceptFile(file);
            }}
            className={`rounded-xl border border-dashed p-6 transition-colors text-center ${
              dragActive
                ? 'border-[#4C1D95] bg-[#EDE9FE]/30'
                : 'border-[#CBD5E1] bg-[#FAF9FC] hover:border-[#4C1D95]/60'
            }`}
          >
            <input
              ref={fileInputRef}
              type="file"
              accept=".txt,.docx,.pdf"
              className="sr-only"
              onChange={(e) => acceptFile(e.target.files?.[0] ?? null)}
            />

            {selectedFile ? (
              <div className="flex items-center justify-between gap-4 bg-white border border-[#E6E2EE] rounded-lg px-4 py-3 text-left">
                <div className="flex items-center gap-3 min-w-0">
                  <FileText className="w-5 h-5 text-[#4C1D95] shrink-0" />
                  <div className="min-w-0">
                    <div className="text-sm font-semibold text-[#0F172A] truncate">
                      {selectedFile.name}
                    </div>
                    <div className="text-xs text-[#64748B] font-mono tabular-nums">
                      {formatFileSize(selectedFile.size)} · Ready for extraction
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  aria-label="Remove selected transcript file"
                  onClick={() => {
                    setSelectedFile(null);
                    if (fileInputRef.current) fileInputRef.current.value = '';
                  }}
                  className="p-1.5 text-[#64748B] hover:text-[#B91C1C] transition-colors cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            ) : (
              <div className="space-y-2.5 py-2">
                <Upload className="w-6 h-6 text-[#4C1D95] mx-auto" />
                <div className="text-sm text-[#0F172A]">
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="font-semibold text-[#4C1D95] hover:underline underline-offset-4 cursor-pointer"
                  >
                    Choose a transcript file
                  </button>{' '}
                  or drag and drop here
                </div>
                <p className="text-xs text-[#64748B]">
                  Supports .txt, .docx, and .pdf transcripts. Speaker names and
                  timestamps are preserved when present.
                </p>
              </div>
            )}
          </div>
        </div>

        {/* Project Link & Meeting Details */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="space-y-1.5 md:col-span-2">
            <label
              htmlFor="meeting-project-select"
              className="flex items-center gap-1.5 text-xs font-medium text-[#475569]"
            >
              <FolderGit2 className="w-3.5 h-3.5 text-[#4C1D95]" />
              Compare Against Existing BriefReady Project (Optional)
            </label>
            <select
              id="meeting-project-select"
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
            <p className="text-xs text-[#64748B]">
              Linking a BriefReady project enables Requirement Gap Detection
              against its existing scope and lets you approve updates into the
              brief.
            </p>
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="meeting-project-name"
              className="block text-xs font-medium text-[#475569]"
            >
              Project Name
            </label>
            <input
              id="meeting-project-name"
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
              htmlFor="meeting-date-input"
              className="flex items-center gap-1.5 text-xs font-medium text-[#475569]"
            >
              <Calendar className="w-3.5 h-3.5 text-[#64748B]" />
              Meeting Date
            </label>
            <input
              id="meeting-date-input"
              type="date"
              required
              value={meetingDate}
              onChange={(e) => setMeetingDate(e.target.value)}
              className="w-full rounded-lg border border-[#E6E2EE] bg-[#FAF9FC] px-3.5 py-2.5 text-sm text-[#0F172A] font-mono tabular-nums focus:bg-white focus:border-[#4C1D95] focus:outline-none"
            />
          </div>

          <div className="space-y-1.5 md:col-span-2">
            <label
              htmlFor="meeting-title-input"
              className="block text-xs font-medium text-[#475569]"
            >
              Meeting Title
            </label>
            <input
              id="meeting-title-input"
              type="text"
              required
              maxLength={200}
              value={meetingTitle}
              onChange={(e) => setMeetingTitle(e.target.value)}
              placeholder="e.g., Client Discovery & Checkout Scope Alignment"
              className="w-full rounded-lg border border-[#E6E2EE] bg-[#FAF9FC] px-3.5 py-2.5 text-sm text-[#0F172A] placeholder:text-[#94A3B8] focus:bg-white focus:border-[#4C1D95] focus:outline-none"
            />
          </div>
        </div>

        {/* Participant Consent Confirmation */}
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
            I confirm that meeting participants consented to recording or
            transcribing this session for project requirement analysis. I can
            permanently delete this transcript and all extracted data at any
            time.
          </span>
        </label>

        <div className="flex items-center justify-between gap-4 pt-2 border-t border-[#E6E2EE]">
          <div className="flex items-center gap-2 text-xs text-[#64748B]">
            <ShieldCheck className="w-4 h-4 text-[#4C1D95] shrink-0" />
            <span>Processed privately in memory and stored under your account</span>
          </div>
          <button
            type="submit"
            disabled={uploading || !selectedFile || !consentConfirmed}
            className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-[#4C1D95] hover:bg-[#3B0764] disabled:bg-[#94A3B8] disabled:cursor-not-allowed rounded-xl transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Sparkles className="w-4 h-4" />
            {uploading ? 'Uploading...' : 'Analyze Meeting Transcript'}
          </button>
        </div>
      </form>
      )}

      {/* Ingestion Sources Overview */}
      <section className="rounded-2xl bg-white border border-[#E6E2EE] p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-semibold text-[#0F172A]">
            Connected Transcript Ingestion Sources
          </h2>
          <span className="text-xs text-[#64748B]">
            File Upload, Google Meet &amp; Drive OAuth, and Chrome Extension active
          </span>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-1">
          {INGESTION_SOURCES.map((item) => (
            <div
              key={item.name}
              className="rounded-xl bg-[#FAF9FC] border border-[#E6E2EE] p-3.5 space-y-1"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-[#0F172A]">
                  {item.name}
                </span>
                <span
                  className={`text-[11px] font-semibold ${
                    item.status === 'Active'
                      ? 'text-[#15803D]'
                      : 'text-[#64748B]'
                  }`}
                >
                  {item.status}
                </span>
              </div>
              <p className="text-xs text-[#64748B] leading-relaxed">
                {item.detail}
              </p>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
