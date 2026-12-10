// BriefReady Meeting Companion — Manifest V3 Background Service Worker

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

chrome.runtime.onInstalled.addListener(() => {
  if (chrome.sidePanel && chrome.sidePanel.setPanelBehavior) {
    chrome.sidePanel
      .setPanelBehavior({ openPanelOnActionClick: true })
      .catch((err) => {
        console.warn('[BriefReady] Unable to configure sidePanel behavior:', err);
      });
  }
});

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

      // Attempt on-demand content script injection (handles tabs open before extension reload)
      if (
        chrome.scripting &&
        chrome.scripting.executeScript &&
        lastErr.includes('Receiving end does not exist')
      ) {
        try {
          await chrome.scripting.executeScript({
            target: { tabId: tab.id },
            files: ['content.js'],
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

// Notify Side Panel on tab switches or URL changes so capture status stays synced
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

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (!message || typeof message.type !== 'string') {
    return false;
  }

  // Relay caption updates and diagnostics from content script to Side Panel
  if (
    message.type === 'CAPTION_UPDATE' ||
    message.type === 'CAPTURE_DIAGNOSTIC'
  ) {
    if (message.type === 'CAPTION_UPDATE') {
      console.log('[BriefReady] Caption sent to side panel');
    }
    relayToSidePanel({
      ...message,
      tabId: sender?.tab?.id ?? null,
    });
    return false;
  }

  if (
    message.type === 'START_CAPTURE' ||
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

  return false;
});
