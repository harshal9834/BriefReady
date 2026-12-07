// BriefReady Meeting Companion — Manifest V3 Background Service Worker

chrome.runtime.onInstalled.addListener(() => {
  if (chrome.sidePanel && chrome.sidePanel.setPanelBehavior) {
    chrome.sidePanel
      .setPanelBehavior({ openPanelOnActionClick: true })
      .catch((err) => {
        console.warn('Unable to configure sidePanel behavior:', err);
      });
  }
});

async function getActiveTab() {
  const tabs = await chrome.tabs.query({ active: true, currentWindow: true });
  return tabs[0] || null;
}

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (!message || typeof message.type !== 'string') {
    return false;
  }

  if (
    message.type === 'START_CAPTURE' ||
    message.type === 'STOP_CAPTURE' ||
    message.type === 'GET_TAB_STATUS'
  ) {
    getActiveTab()
      .then((tab) => {
        if (!tab || !tab.id) {
          sendResponse({
            ok: false,
            error: 'No active meeting tab found.',
          });
          return;
        }
        chrome.tabs.sendMessage(tab.id, message, (reply) => {
          if (chrome.runtime.lastError) {
            sendResponse({
              ok: false,
              error:
                'Open Google Meet, Zoom Web, or Microsoft Teams Web in the active tab to capture live captions. You can also type or paste notes directly in the Side Panel.',
            });
            return;
          }
          sendResponse(reply || { ok: true });
        });
      })
      .catch(() => {
        sendResponse({
          ok: false,
          error: 'Unable to communicate with the active browser tab.',
        });
      });
    return true;
  }

  return false;
});
