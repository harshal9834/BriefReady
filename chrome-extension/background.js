// BriefReady Meeting Companion — Manifest V3 Background Service Worker (Phase 2)
// Manages tab lifecycle, persistent per-meeting caption buffering, batched backend sync,
// periodic alarms, and proactive token refresh across service worker restarts.

importScripts(
  'shared/constants.js',
  'core/transcriptBuffer.js',
  'core/syncManager.js'
);

const {
  STORAGE_KEYS,
  SYNC_CONFIG,
  CONTENT_SCRIPT_FILES,
  MEETING_STATES,
  CAPTURE_STATUSES,
} = BriefReadyExt.constants;

const SUPPORTED_MEETING_HOST_PATTERNS = [
  /^https:\/\/meet\.google\.com\//i,
  /^https:\/\/([a-z0-9-]+\.)?zoom\.us\//i,
  /^https:\/\/teams\.microsoft\.com\//i,
  /^https:\/\/teams\.live\.com\//i,
];

function isSupportedMeetingUrl(url) {
  if (!url || typeof url !== 'string') return false;
  return SUPPORTED_MEETING_HOST_PATTERNS.some((re) => re.test(url));
}

const buffer = BriefReadyExt.transcriptBuffer.createTranscriptBuffer(chrome.storage.local);

// Track which tabId is currently associated with which clientSessionId (persisted in session storage across SW restarts)
const tabSessionMap = new Map();
const TAB_SESSION_STORAGE_KEY = 'briefreadyTabSessionMap';

async function setTabSession(tabId, clientSessionId) {
  if (!tabId || !clientSessionId) return;
  tabSessionMap.set(tabId, clientSessionId);
  if (chrome.storage.session) {
    try {
      const data = await chrome.storage.session.get([TAB_SESSION_STORAGE_KEY]);
      const mapObj = data?.[TAB_SESSION_STORAGE_KEY] && typeof data[TAB_SESSION_STORAGE_KEY] === 'object'
        ? { ...data[TAB_SESSION_STORAGE_KEY] }
        : {};
      mapObj[String(tabId)] = clientSessionId;
      await chrome.storage.session.set({ [TAB_SESSION_STORAGE_KEY]: mapObj });
    } catch {
      // ignore session storage failures
    }
  }
}

async function popTabSession(tabId) {
  let clientSessionId = tabSessionMap.get(tabId) || null;
  tabSessionMap.delete(tabId);
  if (chrome.storage.session) {
    try {
      const data = await chrome.storage.session.get([TAB_SESSION_STORAGE_KEY]);
      const mapObj = data?.[TAB_SESSION_STORAGE_KEY] && typeof data[TAB_SESSION_STORAGE_KEY] === 'object'
        ? { ...data[TAB_SESSION_STORAGE_KEY] }
        : {};
      if (!clientSessionId && mapObj[String(tabId)]) {
        clientSessionId = mapObj[String(tabId)];
      }
      if (String(tabId) in mapObj) {
        delete mapObj[String(tabId)];
        await chrome.storage.session.set({ [TAB_SESSION_STORAGE_KEY]: mapObj });
      }
    } catch {
      // ignore
    }
  }
  return clientSessionId;
}

async function getCredentials() {
  const localData = await chrome.storage.local.get([STORAGE_KEYS.SERVER_URL]);
  const baseUrl = localData?.[STORAGE_KEYS.SERVER_URL] || null;
  let token = null;
  if (chrome.storage.session) {
    const sessData = await chrome.storage.session.get([STORAGE_KEYS.SESSION_TOKEN]);
    token = sessData?.[STORAGE_KEYS.SESSION_TOKEN] || null;
  }
  return { baseUrl, token };
}

async function saveRefreshedToken(nextToken) {
  if (chrome.storage.session && nextToken) {
    await chrome.storage.session.set({ [STORAGE_KEYS.SESSION_TOKEN]: nextToken });
    relayToSidePanel({
      type: 'TOKEN_REFRESHED',
      payload: { refreshedAt: new Date().toISOString() },
    });
  }
}

const syncManager = BriefReadyExt.syncManager.createSyncManager({
  buffer,
  getCredentials,
  saveRefreshedToken,
  onStatusChange(statusPayload) {
    relayToSidePanel({
      type: 'SYNC_STATUS_UPDATE',
      payload: statusPayload,
    });
  },
});

let flushTimer = null;
function scheduleFlush(delayMs = SYNC_CONFIG.FLUSH_INTERVAL_MS) {
  if (flushTimer) return;
  flushTimer = setTimeout(() => {
    flushTimer = null;
    syncManager.flushAllPending().catch(() => {});
  }, delayMs);
}

chrome.runtime.onInstalled.addListener(() => {
  if (chrome.sidePanel && chrome.sidePanel.setPanelBehavior) {
    chrome.sidePanel
      .setPanelBehavior({ openPanelOnActionClick: true })
      .catch((err) => {
        console.warn('[BriefReady] Unable to configure sidePanel behavior:', err);
      });
  }
  if (chrome.alarms) {
    chrome.alarms.create('briefready-sync-tick', { periodInMinutes: 1 });
  }
});

if (chrome.runtime.onStartup) {
  chrome.runtime.onStartup.addListener(() => {
    buffer.cleanupExpiredSessions().catch(() => {});
    if (chrome.alarms) {
      chrome.alarms.create('briefready-sync-tick', { periodInMinutes: 1 });
    }
  });
}

if (chrome.alarms) {
  chrome.alarms.onAlarm.addListener((alarm) => {
    if (alarm.name === 'briefready-sync-tick') {
      syncManager.flushAllPending().catch(() => {});
      buffer.cleanupExpiredSessions().catch(() => {});
    }
  });
}

// Recover pending syncs on network restoration
if (typeof self !== 'undefined' && self.addEventListener) {
  self.addEventListener('online', () => {
    syncManager.flushAllPending({ force: true }).catch(() => {});
  });
}

async function getActiveTab() {
  const tabs = await chrome.tabs.query({ active: true, currentWindow: true });
  return tabs[0] || null;
}

async function sendMessageWithAutoInject(tab, message) {
  return new Promise((resolve) => {
    chrome.tabs.sendMessage(tab.id, message, async (reply) => {
      if (!chrome.runtime.lastError) {
        resolve(reply || { ok: true });
        return;
      }

      const lastErr = chrome.runtime.lastError.message || '';
      if (!isSupportedMeetingUrl(tab.url)) {
        resolve({
          ok: false,
          code: 'UNSUPPORTED_TAB',
          error:
            'Open Google Meet, Zoom Web, or Microsoft Teams Web in the active tab for live captions, or enter notes manually below.',
        });
        return;
      }

      if (
        chrome.scripting &&
        chrome.scripting.executeScript &&
        lastErr.includes('Receiving end does not exist')
      ) {
        try {
          await chrome.scripting.executeScript({
            target: { tabId: tab.id },
            files: [...CONTENT_SCRIPT_FILES],
          });
          chrome.tabs.sendMessage(tab.id, message, (retryReply) => {
            if (chrome.runtime.lastError) {
              resolve({
                ok: false,
                code: 'CONTENT_SCRIPT_NOT_INJECTED',
                error:
                  'Content script could not connect to the meeting tab. Refresh the meeting page once and try again.',
              });
              return;
            }
            resolve(retryReply || { ok: true });
          });
          return;
        } catch {
          resolve({
            ok: false,
            code: 'CONTENT_SCRIPT_NOT_INJECTED',
            error:
              'Unable to inject BriefReady caption script into this tab. Refresh the meeting tab and retry.',
          });
          return;
        }
      }

      resolve({
        ok: false,
        code: 'MESSAGING_FAILED',
        error:
          'Unable to communicate with the meeting tab. Refresh the meeting page and try again.',
      });
    });
  });
}

function relayToSidePanel(message) {
  try {
    chrome.runtime.sendMessage(message).catch(() => {
      // Side panel may be closed temporarily
    });
  } catch {
    // ignore
  }
}

// Notify Side Panel on tab switches (never treats tab switch as meeting end)
if (chrome.tabs && chrome.tabs.onActivated) {
  chrome.tabs.onActivated.addListener(async ({ tabId }) => {
    try {
      const tab = await chrome.tabs.get(tabId);
      relayToSidePanel({
        type: 'TAB_CHANGED',
        payload: {
          tabId,
          url: tab?.url || '',
          title: tab?.title || '',
          supported: isSupportedMeetingUrl(tab?.url),
        },
      });
    } catch {
      // ignore tab lookup errors
    }
  });
}

if (chrome.tabs && chrome.tabs.onUpdated) {
  chrome.tabs.onUpdated.addListener((tabId, changeInfo, tab) => {
    if (changeInfo.status === 'complete' && tab.active) {
      relayToSidePanel({
        type: 'TAB_CHANGED',
        payload: {
          tabId,
          url: tab?.url || '',
          title: tab?.title || '',
          supported: isSupportedMeetingUrl(tab?.url),
        },
      });
    }
  });
}

// Handle meeting tab closure gracefully without losing pending captions
if (chrome.tabs && chrome.tabs.onRemoved) {
  chrome.tabs.onRemoved.addListener(async (tabId) => {
    const clientSessionId = await popTabSession(tabId);
    if (!clientSessionId) return;
    try {
      const sess = await buffer.getSession(clientSessionId);
      if (sess && sess.lifecycleState === MEETING_STATES.CAPTURING) {
        await buffer.finalizeBufferedItems(clientSessionId);
        await buffer.upsertSession({
          clientSessionId,
          lifecycleState: MEETING_STATES.INTERRUPTED,
          captureStatus: CAPTURE_STATUSES.INTERRUPTED,
        });
        await syncManager.flushSession(clientSessionId, { force: true, finalizeRemaining: true });
      }
    } catch {
      // ignore cleanup errors
    }
  });
}

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (!message || typeof message.type !== 'string') {
    return false;
  }

  if (message.type === 'PAGE_STATE_UPDATE' && message.payload) {
    if (sender?.tab?.id && message.payload.clientSessionId) {
      setTabSession(sender.tab.id, message.payload.clientSessionId);
    }
    relayToSidePanel({
      ...message,
      tabId: sender?.tab?.id ?? null,
    });
    return false;
  }

  if (message.type === 'CAPTION_UPDATE' && message.payload) {
    const payload = message.payload;
    if (sender?.tab?.id && payload.clientSessionId) {
      setTabSession(sender.tab.id, payload.clientSessionId);
    }

    buffer
      .enqueueCaption(payload)
      .then((stats) => {
        if (payload.isFinal) {
          scheduleFlush(1200);
        }
        relayToSidePanel({
          type: 'CAPTION_UPDATE',
          payload,
          bufferStats: stats,
          tabId: sender?.tab?.id ?? null,
        });
      })
      .catch(() => {
        relayToSidePanel({
          ...message,
          tabId: sender?.tab?.id ?? null,
        });
      });
    return false;
  }

  if (message.type === 'CAPTURE_DIAGNOSTIC') {
    relayToSidePanel({
      ...message,
      tabId: sender?.tab?.id ?? null,
    });
    return false;
  }

  if (message.type === 'MEETING_ENDED' && message.payload) {
    const { clientSessionId } = message.payload;
    if (clientSessionId) {
      buffer
        .finalizeBufferedItems(clientSessionId)
        .then(() =>
          buffer.upsertSession({
            clientSessionId,
            lifecycleState: MEETING_STATES.COMPLETED,
            captureStatus: CAPTURE_STATUSES.COMPLETED,
          })
        )
        .then(() => syncManager.completeMeetingOnBackend(clientSessionId, { autoAnalyze: false }))
        .catch(() => {});
    }
    relayToSidePanel({
      ...message,
      tabId: sender?.tab?.id ?? null,
    });
    return false;
  }

  if (message.type === 'MEETING_INTERRUPTED' && message.payload) {
    const { clientSessionId } = message.payload;
    if (clientSessionId) {
      buffer
        .finalizeBufferedItems(clientSessionId)
        .then(() =>
          buffer.upsertSession({
            clientSessionId,
            lifecycleState: MEETING_STATES.INTERRUPTED,
            captureStatus: CAPTURE_STATUSES.INTERRUPTED,
          })
        )
        .then(() => syncManager.flushSession(clientSessionId, { force: true, finalizeRemaining: true }))
        .catch(() => {});
    }
    relayToSidePanel({
      ...message,
      tabId: sender?.tab?.id ?? null,
    });
    return false;
  }

  if (message.type === 'CAPTURE_STOPPED' && message.payload?.clientSessionId) {
    const { clientSessionId } = message.payload;
    buffer
      .finalizeBufferedItems(clientSessionId)
      .then(() =>
        buffer.upsertSession({
          clientSessionId,
          captureStatus: CAPTURE_STATUSES.IDLE,
        })
      )
      .then(() => syncManager.flushSession(clientSessionId, { force: true, finalizeRemaining: true }))
      .catch(() => {});
    return false;
  }

  if (
    message.type === 'START_CAPTURE' ||
    message.type === 'PAUSE_CAPTURE' ||
    message.type === 'RESUME_CAPTURE' ||
    message.type === 'STOP_CAPTURE' ||
    message.type === 'GET_TAB_STATUS'
  ) {
    getActiveTab()
      .then(async (tab) => {
        if (!tab || !tab.id) {
          sendResponse({
            ok: false,
            code: 'NO_ACTIVE_TAB',
            error: 'No active browser tab found.',
          });
          return;
        }
        const reply = await sendMessageWithAutoInject(tab, message);
        if (reply?.ok && reply.clientSessionId) {
          setTabSession(tab.id, reply.clientSessionId);
          if (message.type === 'START_CAPTURE' && message.sessionMeta) {
            await buffer.upsertSession({
              ...message.sessionMeta,
              clientSessionId: reply.clientSessionId,
              meetingKey: reply.meetingKey,
              platform: reply.platform,
              consentConfirmed: true,
              lifecycleState: MEETING_STATES.CAPTURING,
              captureStatus: CAPTURE_STATUSES.CAPTURING,
            });
          } else if (message.type === 'PAUSE_CAPTURE' && message.clientSessionId) {
            await buffer.upsertSession({
              clientSessionId: message.clientSessionId,
              captureStatus: CAPTURE_STATUSES.PAUSED,
            });
            await syncManager.flushSession(message.clientSessionId, {
              force: true,
              finalizeRemaining: true,
            });
          } else if (message.type === 'RESUME_CAPTURE' && message.clientSessionId) {
            await buffer.upsertSession({
              clientSessionId: message.clientSessionId,
              lifecycleState: MEETING_STATES.CAPTURING,
              captureStatus: CAPTURE_STATUSES.CAPTURING,
            });
          }
        }
        sendResponse(reply);
      })
      .catch(() => {
        sendResponse({
          ok: false,
          code: 'MESSAGING_FAILED',
          error: 'Unable to communicate with the active browser tab.',
        });
      });
    return true;
  }

  if (message.type === 'UPDATE_SESSION_META' && message.payload?.clientSessionId) {
    buffer
      .upsertSession(message.payload)
      .then((sess) => sendResponse({ ok: true, session: sess }))
      .catch((err) => sendResponse({ ok: false, error: err?.message || 'Failed to update session' }));
    return true;
  }

  if (message.type === 'GET_SYNC_STATUS') {
    (async () => {
      const sessions = await buffer.listSessions();
      const target = message.clientSessionId
        ? sessions.find((s) => s.clientSessionId === message.clientSessionId) || null
        : sessions[0] || null;
      const pendingCount = target
        ? await buffer.getAllPendingCount(target.clientSessionId)
        : 0;
      sendResponse({
        ok: true,
        session: target ? { ...target, pendingCount } : null,
        sessions,
        authPaused: syncManager.isAuthPaused(),
      });
    })().catch(() => sendResponse({ ok: false }));
    return true;
  }

  if (message.type === 'RETRY_SYNC') {
    (async () => {
      if (message.clientSessionId) {
        const res = await syncManager.flushSession(message.clientSessionId, {
          force: true,
          finalizeRemaining: Boolean(message.finalizeRemaining),
        });
        sendResponse(res);
      } else {
        const results = await syncManager.flushAllPending({ force: true });
        sendResponse({ ok: true, results });
      }
    })().catch((err) => sendResponse({ ok: false, error: err?.message || 'Sync failed.' }));
    return true;
  }

  if (message.type === 'COMPLETE_AND_ANALYZE' && message.payload?.clientSessionId) {
    (async () => {
      const { sessionMeta, autoAnalyze } = message.payload;
      if (sessionMeta) {
        await buffer.upsertSession(sessionMeta);
      }
      const res = await syncManager.completeMeetingOnBackend(
        message.payload.clientSessionId,
        { autoAnalyze: Boolean(autoAnalyze) }
      );
      sendResponse(res);
    })().catch((err) => sendResponse({ ok: false, error: err?.message || 'Completion failed.' }));
    return true;
  }

  if (message.type === 'DELETE_SESSION_BUFFER' && message.clientSessionId) {
    buffer
      .deleteSessionBuffer(message.clientSessionId)
      .then(() => sendResponse({ ok: true }))
      .catch(() => sendResponse({ ok: false }));
    return true;
  }

  return false;
});
