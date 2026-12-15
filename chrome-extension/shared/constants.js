// BriefReady Meeting Companion — Shared Constants & Contracts (Phase 2)
// Zero-build UMD-style module exposing BriefReadyExt.constants for MV3 scripts & Node tests.

((root) => {
  const ns = (root.BriefReadyExt = root.BriefReadyExt || {});

  const PLATFORMS = Object.freeze({
    GOOGLE_MEET: 'google_meet',
    ZOOM: 'zoom',
    MICROSOFT_TEAMS: 'microsoft_teams',
    CHROME_EXTENSION: 'chrome_extension',
  });

  const MEETING_STATES = Object.freeze({
    DETECTED: 'detected',
    ACTIVE: 'active',
    CAPTURING: 'capturing',
    SYNCING: 'syncing',
    SYNC_PENDING: 'sync_pending',
    COMPLETED: 'completed',
    INTERRUPTED: 'interrupted',
    FAILED: 'failed',
  });

  const CAPTURE_STATUSES = Object.freeze({
    IDLE: 'idle',
    WAITING_FOR_CAPTIONS: 'waiting_for_captions',
    CAPTURING: 'capturing',
    PAUSED: 'paused',
    UNAVAILABLE: 'unavailable',
    COMPLETED: 'completed',
    INTERRUPTED: 'interrupted',
  });

  const STORAGE_KEYS = Object.freeze({
    SERVER_URL: 'briefreadyServerUrl',
    SESSION_TOKEN: 'briefreadySessionToken',
    TOKEN_META: 'briefreadyTokenMeta',
    MEETING_SESSIONS: 'briefreadyMeetingSessions',
    BUFFER_PREFIX: 'briefreadyCaptionBuffer:',
    ACTIVE_CAPTURE_META: 'briefreadyActiveCaptureMeta',
  });

  const SYNC_CONFIG = Object.freeze({
    BATCH_SIZE: 12,
    FLUSH_INTERVAL_MS: 4000,
    INITIAL_BACKOFF_MS: 2000,
    MAX_BACKOFF_MS: 60000,
    MAX_RETRIES: 8,
    MAX_BUFFER_ITEMS_PER_MEETING: 2500,
    MAX_TOTAL_SESSIONS: 20,
    COMPLETED_RETENTION_MS: 24 * 60 * 60 * 1000, // 24 hours after full sync
    TOKEN_REFRESH_THRESHOLD_SEC: 10 * 60, // Refresh when < 10 min left
  });

  const CONTENT_SCRIPT_FILES = Object.freeze([
    'shared/constants.js',
    'core/deduplication.js',
    'core/speakerTracker.js',
    'platforms/meet/adapter.js',
    'platforms/zoom/adapter.js',
    'platforms/teams/adapter.js',
    'core/platformRegistry.js',
    'core/captionManager.js',
    'content.js',
  ]);

  function formatTimestamp(dateInput) {
    const now = dateInput ? new Date(dateInput) : new Date();
    const hh = String(now.getHours()).padStart(2, '0');
    const mm = String(now.getMinutes()).padStart(2, '0');
    const ss = String(now.getSeconds()).padStart(2, '0');
    return `${hh}:${mm}:${ss}`;
  }

  function cleanText(raw) {
    return String(raw || '')
      .replace(/\u200B/g, '')
      .replace(/\u00A0/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }

  ns.constants = {
    PLATFORMS,
    MEETING_STATES,
    CAPTURE_STATUSES,
    STORAGE_KEYS,
    SYNC_CONFIG,
    CONTENT_SCRIPT_FILES,
    formatTimestamp,
    cleanText,
  };
})(typeof globalThis !== 'undefined' ? globalThis : self);
