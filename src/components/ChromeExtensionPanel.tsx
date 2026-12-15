import { useState } from 'react';
import {
  Puzzle,
  Copy,
  Check,
  KeyRound,
  Eye,
  EyeOff,
  ShieldCheck,
  Globe,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';

interface ChromeExtensionPanelProps {
  onNotify: (message: string, tone: 'success' | 'error' | 'info') => void;
}

const SUPPORTED_PLATFORMS = [
  {
    name: 'Google Meet',
    host: 'meet.google.com',
    capture: 'Live captions DOM adapter, speaker extraction & incremental sync',
  },
  {
    name: 'Zoom Web Client',
    host: 'app.zoom.us',
    capture: 'Live captions DOM adapter (when CC/Live Transcript enabled) + manual fallback',
  },
  {
    name: 'Microsoft Teams Web',
    host: 'teams.microsoft.com · teams.live.com',
    capture: 'Live captions DOM adapter (data-tid selectors) + manual fallback',
  },
];

export function ChromeExtensionPanel({ onNotify }: ChromeExtensionPanelProps) {
  const { getShortLivedToken } = useAuth();
  const [copiedUrl, setCopiedUrl] = useState(false);
  const [sessionToken, setSessionToken] = useState<string | null>(null);
  const [showToken, setShowToken] = useState(false);
  const [generatingToken, setGeneratingToken] = useState(false);
  const [copiedToken, setCopiedToken] = useState(false);

  const serverUrl =
    typeof window !== 'undefined' ? window.location.origin : '';

  const handleCopyUrl = async () => {
    try {
      await navigator.clipboard.writeText(serverUrl);
      setCopiedUrl(true);
      onNotify('BriefReady Server URL copied to clipboard.', 'success');
      window.setTimeout(() => setCopiedUrl(false), 2000);
    } catch {
      onNotify('Unable to copy URL to clipboard.', 'error');
    }
  };

  const handleGenerateAndCopyToken = async () => {
    setGeneratingToken(true);
    try {
      const token = await getShortLivedToken();
      setSessionToken(token);
      try {
        await navigator.clipboard.writeText(token);
        setCopiedToken(true);
        onNotify(
          'Short-lived session token copied. Paste it into the Chrome Extension Side Panel.',
          'success'
        );
        window.setTimeout(() => setCopiedToken(false), 2500);
      } catch {
        onNotify(
          'Session token generated. Click Reveal to copy it manually.',
          'info'
        );
      }
    } catch (err) {
      onNotify(
        err instanceof Error
          ? err.message
          : 'Unable to generate session token.',
        'error'
      );
    } finally {
      setGeneratingToken(false);
    }
  };

  return (
    <div className="rounded-2xl bg-white border border-[#E6E2EE] p-6 space-y-6">
      <div className="space-y-1.5">
        <div className="flex items-center gap-2 text-base font-semibold text-[#0F172A]">
          <Puzzle className="w-4 h-4 text-[#4C1D95]" />
          <span>BriefReady Chrome Extension (Manifest V3)</span>
        </div>
        <p className="text-sm text-[#475569] leading-relaxed">
          Use the ready-to-load <code className="font-mono text-xs bg-[#F3F1F7] px-1.5 py-0.5 rounded">chrome-extension/</code> folder
          included in this project to open a BriefReady Side Panel right beside
          your Google Meet, Zoom Web, or Microsoft Teams Web call.
        </p>
      </div>

      {/* Step-by-step Unpacked Install Guide */}
      <div className="rounded-xl bg-[#FAF9FC] border border-[#E6E2EE] p-4 space-y-3">
        <h3 className="text-xs font-semibold uppercase tracking-wide text-[#475569]">
          Load Unpacked in Chrome (4 Steps)
        </h3>
        <ol className="space-y-2 text-xs text-[#334155] leading-relaxed list-decimal list-inside">
          <li>
            Open <code className="font-mono bg-white border border-[#E6E2EE] px-1.5 py-0.5 rounded">chrome://extensions</code> in Google Chrome and enable{' '}
            <strong className="text-[#0F172A]">Developer mode</strong> (top right).
          </li>
          <li>
            Click <strong className="text-[#0F172A]">Load unpacked</strong> and select the{' '}
            <code className="font-mono bg-white border border-[#E6E2EE] px-1.5 py-0.5 rounded">chrome-extension</code> folder from this repository.
          </li>
          <li>
            Join a call on Google Meet, Zoom Web, or Microsoft Teams Web, turn on{' '}
            <strong className="text-[#0F172A]">Closed Captions (CC)</strong>, and click the BriefReady toolbar icon to open the Side Panel.
          </li>
          <li>
            Paste the <strong className="text-[#0F172A]">Server URL</strong> and{' '}
            <strong className="text-[#0F172A]">Session Token</strong> below, confirm participant consent, and send captured captions directly to{' '}
            <code className="font-mono bg-white border border-[#E6E2EE] px-1.5 py-0.5 rounded">POST /api/meetings/ingest</code>.
          </li>
        </ol>
      </div>

      {/* Connection Credentials */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="rounded-xl border border-[#E6E2EE] p-4 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-[#0F172A] flex items-center gap-1.5">
              <Globe className="w-3.5 h-3.5 text-[#4C1D95]" />
              1. BriefReady Server URL
            </span>
            <button
              type="button"
              onClick={handleCopyUrl}
              className="inline-flex items-center gap-1 text-xs font-semibold text-[#4C1D95] hover:underline cursor-pointer"
            >
              {copiedUrl ? (
                <>
                  <Check className="w-3.5 h-3.5 text-[#15803D]" />
                  Copied
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5" />
                  Copy URL
                </>
              )}
            </button>
          </div>
          <div className="rounded-lg bg-[#FAF9FC] border border-[#E6E2EE] px-3 py-2 font-mono text-xs text-[#334155] truncate">
            {serverUrl}
          </div>
          <p className="text-[11px] text-[#64748B]">
            CORS is restricted exclusively to verified Chrome extension origins
            with Bearer authentication.
          </p>
        </div>

        <div className="rounded-xl border border-[#E6E2EE] p-4 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-[#0F172A] flex items-center gap-1.5">
              <KeyRound className="w-3.5 h-3.5 text-[#4C1D95]" />
              2. Short-Lived Session Token
            </span>
            <div className="flex items-center gap-2">
              {sessionToken && (
                <button
                  type="button"
                  onClick={() => setShowToken((prev) => !prev)}
                  className="inline-flex items-center gap-1 text-xs font-medium text-[#64748B] hover:text-[#0F172A] cursor-pointer"
                >
                  {showToken ? (
                    <>
                      <EyeOff className="w-3.5 h-3.5" />
                      Hide
                    </>
                  ) : (
                    <>
                      <Eye className="w-3.5 h-3.5" />
                      Reveal
                    </>
                  )}
                </button>
              )}
              <button
                type="button"
                disabled={generatingToken}
                onClick={handleGenerateAndCopyToken}
                className="inline-flex items-center gap-1 text-xs font-semibold text-[#4C1D95] hover:underline disabled:opacity-50 cursor-pointer"
              >
                {copiedToken ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-[#15803D]" />
                    Copied
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" />
                    {generatingToken ? 'Generating...' : 'Generate & Copy'}
                  </>
                )}
              </button>
            </div>
          </div>
          <div className="rounded-lg bg-[#FAF9FC] border border-[#E6E2EE] px-3 py-2 font-mono text-xs text-[#334155] truncate">
            {sessionToken
              ? showToken
                ? sessionToken
                : `${sessionToken.slice(0, 14)}••••••••••••••••••••••••••••`
              : 'Click Generate & Copy to get a 1-hour Bearer token'}
          </div>
          <p className="text-[11px] text-[#64748B]">
            Authenticates only your BriefReady account. Your Groq API key stays
            strictly on the server and is never sent to Chrome.
          </p>
        </div>
      </div>

      {/* Supported Meeting Platforms */}
      <div className="space-y-2.5 pt-2 border-t border-[#E6E2EE]">
        <h3 className="text-xs font-semibold text-[#0F172A]">
          Supported Browser Meeting Platforms
        </h3>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          {SUPPORTED_PLATFORMS.map((platform) => (
            <div
              key={platform.name}
              className="rounded-xl bg-[#FAF9FC] border border-[#E6E2EE] p-3.5 space-y-1"
            >
              <div className="text-xs font-semibold text-[#0F172A]">
                {platform.name}
              </div>
              <div className="font-mono text-[11px] text-[#4C1D95]">
                {platform.host}
              </div>
              <p className="text-[11px] text-[#64748B] leading-relaxed">
                {platform.capture}
              </p>
            </div>
          ))}
        </div>
      </div>

      <div className="flex items-start gap-2.5 text-xs text-[#64748B] pt-2 border-t border-[#E6E2EE]">
        <ShieldCheck className="w-4 h-4 text-[#4C1D95] shrink-0 mt-0.5" />
        <span>
          Consent-first architecture: the Chrome extension never records audio
          or scrapes captions silently. Capture starts only after you check the
          participant consent box in the Side Panel, and you can also paste or
          edit meeting notes before sending them to BriefReady.
        </span>
      </div>
    </div>
  );
}
