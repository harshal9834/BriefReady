// BriefReady Meeting Companion — Backend Synchronization & Auth Reliability (Phase 2)
// Implements at-least-once batch synchronization with idempotent server processing,
// exponential backoff, permanent vs retryable error classification, and proactive JWT refresh.

((root) => {
  const ns = (root.BriefReadyExt = root.BriefReadyExt || {});
  const { SYNC_CONFIG, MEETING_STATES } = ns.constants;

  function decodeJwtExp(token) {
    if (!token || typeof token !== 'string') return null;
    const parts = token.split('.');
    if (parts.length !== 3) return null;
    try {
      const normalized = parts[1].replace(/-/g, '+').replace(/_/g, '/');
      const pad = '='.repeat((4 - (normalized.length % 4)) % 4);
      const json = atob(normalized + pad);
      const payload = JSON.parse(json);
      return typeof payload.exp === 'number' ? payload.exp : null;
    } catch {
      return null;
    }
  }

  function isTokenExpired(token, nowSec = Math.floor(Date.now() / 1000)) {
    const exp = decodeJwtExp(token);
    if (exp === null) return false;
    return exp <= nowSec;
  }

  function shouldRefreshToken(token, nowSec = Math.floor(Date.now() / 1000)) {
    const exp = decodeJwtExp(token);
    if (exp === null) return false;
    return exp > nowSec && exp - nowSec <= SYNC_CONFIG.TOKEN_REFRESH_THRESHOLD_SEC;
  }

  function classifyHttpError(status, message) {
    if (status === 401 || status === 403) {
      return {
        category: 'AUTH_REQUIRED',
        retryable: false,
        message:
          message ||
          'Session token expired or unauthorized. Generate a fresh Session Token in BriefReady to resume sync.',
      };
    }
    if (status === 400 || status === 404 || status === 422) {
      return {
        category: 'PERMANENT_ERROR',
        retryable: false,
        message: message || `Request rejected by server (${status}).`,
      };
    }
    if (status === 408 || status === 429 || status >= 500) {
      return {
        category: 'RETRYABLE_ERROR',
        retryable: true,
        message: message || `Temporary server error (${status}). Will retry automatically.`,
      };
    }
    return {
      category: 'RETRYABLE_ERROR',
      retryable: true,
      message: message || `Unexpected response (${status}).`,
    };
  }

  function computeBackoffMs(retryCount) {
    const exp = Math.min(
      SYNC_CONFIG.MAX_BACKOFF_MS,
      SYNC_CONFIG.INITIAL_BACKOFF_MS * Math.pow(2, Math.max(0, retryCount - 1))
    );
    const jitter = Math.floor(exp * 0.15 * Math.random());
    return exp + jitter;
  }

  function isAllowedServerUrl(rawUrl) {
    if (!rawUrl || typeof rawUrl !== 'string') return false;
    try {
      const parsed = new URL(rawUrl);
      return (
        parsed.protocol === 'https:' ||
        parsed.hostname === 'localhost' ||
        parsed.hostname === '127.0.0.1'
      );
    } catch {
      return false;
    }
  }

  function createSyncManager(deps) {
    const buffer = deps.buffer;
    const fetchImpl = deps.fetchImpl || ((url, init) => fetch(url, init));
    const getCredentials = deps.getCredentials; // async () => ({ baseUrl, token })
    const saveRefreshedToken = deps.saveRefreshedToken || (async () => {});
    const onStatusChange = deps.onStatusChange || (() => {});

    let isSyncing = false;
    let authPaused = false;
    let refreshInFlight = null;

    async function ensureValidToken(baseUrl, token) {
      if (!baseUrl || !token) {
        return { ok: false, reason: 'AUTH_REQUIRED', message: 'BriefReady server URL and session token are required.' };
      }
      if (!isAllowedServerUrl(baseUrl)) {
        return {
          ok: false,
          reason: 'PERMANENT_ERROR',
          message: 'Remote synchronization requires HTTPS (http:// is allowed only for localhost/127.0.0.1).',
        };
      }

      const nowSec = Math.floor(Date.now() / 1000);
      if (isTokenExpired(token, nowSec)) {
        authPaused = true;
        return {
          ok: false,
          reason: 'AUTH_REQUIRED',
          message: 'Session token expired. Generate a fresh token in BriefReady to resume syncing buffered captions.',
        };
      }

      if (shouldRefreshToken(token, nowSec)) {
        try {
          if (!refreshInFlight) {
            refreshInFlight = (async () => {
              const res = await fetchImpl(`${baseUrl}/api/auth/token`, {
                method: 'POST',
                headers: {
                  Authorization: `Bearer ${token}`,
                  Accept: 'application/json',
                },
              });
              if (res.ok) {
                const data = await res.json();
                if (data?.token) {
                  await saveRefreshedToken(data.token);
                  return data.token;
                }
              }
              return token;
            })().finally(() => {
              refreshInFlight = null;
            });
          }
          const nextToken = await refreshInFlight;
          authPaused = false;
          return { ok: true, token: nextToken };
        } catch {
          // Network glitch during proactive refresh — proceed with existing still-valid token
          return { ok: true, token };
        }
      }

      authPaused = false;
      return { ok: true, token };
    }

    async function apiRequest(baseUrl, token, path, bodyObj) {
      let res;
      try {
        res = await fetchImpl(`${baseUrl}${path}`, {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${token}`,
            'Content-Type': 'application/json',
            Accept: 'application/json',
          },
          body: JSON.stringify(bodyObj),
        });
      } catch {
        return {
          ok: false,
          classification: {
            category: 'RETRYABLE_ERROR',
            retryable: true,
            message: 'Network unavailable. Captions are safely buffered locally and will sync on recovery.',
          },
        };
      }

      let data = null;
      try {
        data = await res.json();
      } catch {
        // non-JSON response
      }

      if (!res.ok) {
        return {
          ok: false,
          status: res.status,
          classification: classifyHttpError(res.status, data?.error),
        };
      }

      return { ok: true, data };
    }

    async function ensureSessionOnBackend(sessionMeta) {
      if (sessionMeta.backendMeetingId) {
        return { ok: true, meetingId: sessionMeta.backendMeetingId };
      }

      const creds = await getCredentials();
      const authCheck = await ensureValidToken(creds?.baseUrl, creds?.token);
      if (!authCheck.ok) {
        return {
          ok: false,
          classification: {
            category: 'AUTH_REQUIRED',
            retryable: false,
            message: authCheck.message,
          },
        };
      }

      const res = await apiRequest(
        creds.baseUrl,
        authCheck.token,
        '/api/meetings/sessions',
        {
          clientSessionId: sessionMeta.clientSessionId,
          externalMeetingKey: sessionMeta.meetingKey || undefined,
          projectId: sessionMeta.projectId || null,
          projectName: sessionMeta.projectName || 'Client Project',
          meetingTitle: sessionMeta.meetingTitle || 'Live Client Meeting',
          meetingDate: sessionMeta.meetingDate || new Date().toISOString().slice(0, 10),
          sourceType: sessionMeta.platform || 'chrome_extension',
          consentConfirmed: Boolean(sessionMeta.consentConfirmed),
        }
      );

      if (!res.ok) {
        return res;
      }

      const meetingId = res.data?.meeting?.id;
      if (!meetingId) {
        return {
          ok: false,
          classification: {
            category: 'RETRYABLE_ERROR',
            retryable: true,
            message: 'Server did not return a valid meeting ID.',
          },
        };
      }

      await buffer.upsertSession({
        clientSessionId: sessionMeta.clientSessionId,
        backendMeetingId: meetingId,
      });

      return { ok: true, meetingId };
    }

    async function handleSyncFailure(sessionMeta, classification) {
      if (classification.category === 'AUTH_REQUIRED') {
        authPaused = true;
        await buffer.upsertSession({
          clientSessionId: sessionMeta.clientSessionId,
          lifecycleState: MEETING_STATES.SYNC_PENDING,
          lastError: classification.message,
        });
        onStatusChange({
          clientSessionId: sessionMeta.clientSessionId,
          syncState: 'auth_required',
          error: classification.message,
        });
        return { ok: false, syncState: 'auth_required', error: classification.message };
      }

      if (!classification.retryable) {
        await buffer.upsertSession({
          clientSessionId: sessionMeta.clientSessionId,
          lifecycleState: MEETING_STATES.FAILED,
          lastError: classification.message,
        });
        onStatusChange({
          clientSessionId: sessionMeta.clientSessionId,
          syncState: 'failed',
          error: classification.message,
        });
        return { ok: false, syncState: 'failed', error: classification.message };
      }

      const nextRetryCount = (sessionMeta.retryCount || 0) + 1;
      const exhausted = nextRetryCount > SYNC_CONFIG.MAX_RETRIES;
      const delay = computeBackoffMs(nextRetryCount);
      const nextRetryAt = exhausted ? 0 : Date.now() + delay;

      await buffer.upsertSession({
        clientSessionId: sessionMeta.clientSessionId,
        lifecycleState: exhausted ? MEETING_STATES.FAILED : MEETING_STATES.SYNC_PENDING,
        retryCount: nextRetryCount,
        nextRetryAt,
        lastError: exhausted
          ? `${classification.message} (Max retries reached — click Retry Sync when ready.)`
          : classification.message,
      });

      onStatusChange({
        clientSessionId: sessionMeta.clientSessionId,
        syncState: exhausted ? 'failed' : 'retrying',
        error: classification.message,
        nextRetryAt,
      });

      return {
        ok: false,
        syncState: exhausted ? 'failed' : 'retrying',
        error: classification.message,
        nextRetryAt,
      };
    }

    async function flushSession(clientSessionId, opts = {}) {
      if (isSyncing) {
        return { ok: false, syncState: 'busy' };
      }
      isSyncing = true;
      try {
        const sessionMeta = await buffer.getSession(clientSessionId);
        if (!sessionMeta) {
          return { ok: true, syncState: 'idle', synced: 0 };
        }
        if (!sessionMeta.consentConfirmed) {
          return { ok: false, syncState: 'consent_required' };
        }

        if (!opts.force && (sessionMeta.retryCount || 0) > SYNC_CONFIG.MAX_RETRIES) {
          return { ok: false, syncState: 'max_retries_exceeded' };
        }
        if (!opts.force && sessionMeta.nextRetryAt && Date.now() < sessionMeta.nextRetryAt) {
          return { ok: false, syncState: 'backoff_waiting' };
        }

        if (opts.finalizeRemaining) {
          await buffer.finalizeBufferedItems(clientSessionId);
        }

        const batch = await buffer.getPendingBatch(
          clientSessionId,
          SYNC_CONFIG.BATCH_SIZE,
          Boolean(opts.includeInterim)
        );
        if (batch.length === 0) {
          return { ok: true, syncState: 'synchronized', synced: 0 };
        }

        const creds = await getCredentials();
        const authCheck = await ensureValidToken(creds?.baseUrl, creds?.token);
        if (!authCheck.ok) {
          if (authCheck.reason === 'PERMANENT_ERROR') {
            return handleSyncFailure(sessionMeta, {
              category: 'PERMANENT_ERROR',
              retryable: false,
              message: authCheck.message,
            });
          }
          return handleSyncFailure(sessionMeta, {
            category: 'AUTH_REQUIRED',
            retryable: false,
            message: authCheck.message,
          });
        }

        onStatusChange({
          clientSessionId,
          syncState: 'syncing',
          pendingCount: await buffer.getAllPendingCount(clientSessionId),
        });

        const sessionRes = await ensureSessionOnBackend(sessionMeta);
        if (!sessionRes.ok) {
          return handleSyncFailure(sessionMeta, sessionRes.classification);
        }

        const uploadRes = await apiRequest(
          creds.baseUrl,
          authCheck.token,
          `/api/meetings/${sessionRes.meetingId}/captions`,
          {
            captions: batch.map((c) => ({
              captionId: c.captionId,
              platform: c.platform,
              speakerId: c.speakerId,
              speakerName: c.speakerName,
              text: c.text,
              timestamp: c.timestamp,
              capturedAt: c.capturedAt,
              sequenceNumber: c.sequenceNumber,
              captureStatus: c.captureStatus,
              sourceMetadata: c.sourceMetadata,
            })),
            captureStatus: sessionMeta.captureStatus,
            meetingStatus:
              sessionMeta.lifecycleState === MEETING_STATES.COMPLETED
                ? MEETING_STATES.COMPLETED
                : MEETING_STATES.CAPTURING,
          }
        );

        if (!uploadRes.ok) {
          return handleSyncFailure(sessionMeta, uploadRes.classification);
        }

        const payload = uploadRes.data || {};
        const ackedIds = [
          ...(Array.isArray(payload.acceptedCaptionIds) ? payload.acceptedCaptionIds : []),
          ...(Array.isArray(payload.alreadyExistingCaptionIds)
            ? payload.alreadyExistingCaptionIds
            : []),
        ];
        const rejectedIds = Array.isArray(payload.rejectedCaptions)
          ? payload.rejectedCaptions.map((r) => r.captionId).filter(Boolean)
          : [];

        const ackSummary = await buffer.acknowledgeCaptions(
          clientSessionId,
          ackedIds,
          rejectedIds
        );

        const lastSyncedAt = payload.lastSyncedAt || new Date().toISOString();
        await buffer.upsertSession({
          clientSessionId,
          backendMeetingId: sessionRes.meetingId,
          lifecycleState:
            sessionMeta.lifecycleState === MEETING_STATES.COMPLETED
              ? MEETING_STATES.COMPLETED
              : ackSummary.remainingCount > 0
                ? MEETING_STATES.SYNCING
                : MEETING_STATES.CAPTURING,
          retryCount: 0,
          nextRetryAt: 0,
          lastSyncedAt,
          lastError:
            rejectedIds.length > 0
              ? `${rejectedIds.length} caption item(s) rejected by validation.`
              : null,
        });

        onStatusChange({
          clientSessionId,
          backendMeetingId: sessionRes.meetingId,
          syncState: ackSummary.remainingCount > 0 ? 'sync_pending' : 'synchronized',
          lastSyncedAt,
          pendingCount: ackSummary.remainingCount,
        });

        return {
          ok: true,
          syncState: ackSummary.remainingCount > 0 ? 'sync_pending' : 'synchronized',
          meetingId: sessionRes.meetingId,
          synced: ackSummary.removedAckCount,
          remaining: ackSummary.remainingCount,
          lastSyncedAt,
        };
      } finally {
        isSyncing = false;
      }
    }

    async function completeMeetingOnBackend(clientSessionId, opts = {}) {
      // Flush all remaining captions first
      await buffer.finalizeBufferedItems(clientSessionId);
      let remaining = await buffer.getAllPendingCount(clientSessionId);
      let guard = 0;
      while (remaining > 0 && guard < 25) {
        guard += 1;
        const step = await flushSession(clientSessionId, { force: true, finalizeRemaining: true });
        if (!step.ok) {
          return step;
        }
        remaining = step.remaining ?? 0;
      }

      const sessionMeta = await buffer.getSession(clientSessionId);
      if (!sessionMeta || !sessionMeta.backendMeetingId) {
        return { ok: false, error: 'No synchronized meeting session found to complete.' };
      }

      const creds = await getCredentials();
      const authCheck = await ensureValidToken(creds?.baseUrl, creds?.token);
      if (!authCheck.ok) {
        return handleSyncFailure(sessionMeta, {
          category: 'AUTH_REQUIRED',
          retryable: false,
          message: authCheck.message,
        });
      }

      const res = await apiRequest(
        creds.baseUrl,
        authCheck.token,
        `/api/meetings/${sessionMeta.backendMeetingId}/complete`,
        {
          status: opts.interrupted ? 'interrupted' : 'completed',
          autoAnalyze: Boolean(opts.autoAnalyze),
        }
      );

      if (!res.ok) {
        return handleSyncFailure(sessionMeta, res.classification);
      }

      await buffer.upsertSession({
        clientSessionId,
        lifecycleState: opts.interrupted ? MEETING_STATES.INTERRUPTED : MEETING_STATES.COMPLETED,
        captureStatus: opts.interrupted ? 'interrupted' : 'completed',
        lastError: res.data?.analysisError || null,
      });

      return {
        ok: true,
        meeting: res.data?.meeting || null,
        analyzed: Boolean(res.data?.analyzed),
        analysisError: res.data?.analysisError || null,
      };
    }

    async function flushAllPending(opts = {}) {
      const sessions = await buffer.listSessions();
      const results = [];
      for (const sess of sessions) {
        if ((sess.pendingCount || 0) > 0 || opts.force) {
          const r = await flushSession(sess.clientSessionId, opts);
          results.push({ clientSessionId: sess.clientSessionId, ...r });
        }
      }
      return results;
    }

    return {
      decodeJwtExp,
      isTokenExpired,
      shouldRefreshToken,
      classifyHttpError,
      computeBackoffMs,
      ensureValidToken,
      ensureSessionOnBackend,
      flushSession,
      flushAllPending,
      completeMeetingOnBackend,
      isAuthPaused: () => authPaused,
    };
  }

  ns.syncManager = {
    decodeJwtExp,
    isTokenExpired,
    shouldRefreshToken,
    classifyHttpError,
    computeBackoffMs,
    createSyncManager,
  };
})(typeof globalThis !== 'undefined' ? globalThis : self);
