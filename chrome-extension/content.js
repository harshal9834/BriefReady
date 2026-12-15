// BriefReady Meeting Companion — Content Script Coordinator (Phase 2)
// Guards against duplicate injection, tracks SPA navigation & active meeting state,
// and delegates caption observation to BriefReadyExt.captionManager.

(() => {
  if (window.__briefReadyContentLoaded) {
    return;
  }
  window.__briefReadyContentLoaded = true;

  const { platformRegistry, captionManager, deduplication, constants } = window.BriefReadyExt;
  const { CAPTURE_STATUSES } = constants;

  let currentSessionId = null;
  let currentMeetingKey = null;

  function sendRuntimeMessage(message) {
    try {
      chrome.runtime.sendMessage(message).catch(() => {
        // Service worker / side panel may be sleeping or closed temporarily
      });
    } catch {
      // Extension context invalidated on reload
    }
  }

  function buildSessionId(meetingKey) {
    const keyPart = deduplication.deterministicHash(meetingKey || window.location.href);
    const dayBucket = new Date().toISOString().slice(0, 10);
    return `br-${keyPart}-${dayBucket}`;
  }

  const manager = captionManager.createCaptionManager({
    doc: document,
    win: window,
    onCaption(payload) {
      sendRuntimeMessage({
        type: 'CAPTION_UPDATE',
        payload,
      });
    },
    onDiagnostic(payload) {
      sendRuntimeMessage({
        type: 'CAPTURE_DIAGNOSTIC',
        payload,
      });
    },
    onMeetingEnded(payload) {
      sendRuntimeMessage({
        type: 'MEETING_ENDED',
        payload,
      });
    },
  });

  function reportPageState(trigger) {
    const info = platformRegistry.inspectPage(window.location.href, document);
    if (info.meetingKey && info.meetingKey !== currentMeetingKey) {
      currentMeetingKey = info.meetingKey;
      currentSessionId = buildSessionId(info.meetingKey);
    }
    sendRuntimeMessage({
      type: 'PAGE_STATE_UPDATE',
      payload: {
        ...info,
        clientSessionId: currentSessionId,
        title: document.title || `${info.platformLabel} Meeting`,
        url: window.location.href,
        trigger,
      },
    });
    return info;
  }

  // Watch SPA route transitions (Google Meet lobby -> call, Teams channel -> call, Zoom join)
  platformRegistry.watchSpaNavigation(window, (newHref, prevHref) => {
    const prevAdapter = platformRegistry.resolveAdapterByUrl(prevHref);
    const nextAdapter = platformRegistry.resolveAdapterByUrl(newHref);
    const prevKey = prevAdapter?.extractMeetingKey(prevHref) || null;
    const nextKey = nextAdapter?.extractMeetingKey(newHref) || null;

    if (manager.getState().isCapturing && prevKey !== nextKey) {
      manager.stop();
      sendRuntimeMessage({
        type: 'MEETING_ENDED',
        payload: {
          platform: prevAdapter?.id || 'chrome_extension',
          clientSessionId: currentSessionId,
          reason: 'Navigated away from active meeting route',
        },
      });
    }
    currentMeetingKey = nextKey;
    currentSessionId = nextKey ? buildSessionId(nextKey) : null;
    reportPageState('spa_navigation');
  });

  // Flush active turns safely if tab closes or navigates away
  window.addEventListener('pagehide', () => {
    if (manager.getState().isCapturing) {
      manager.stop();
      sendRuntimeMessage({
        type: 'MEETING_INTERRUPTED',
        payload: {
          clientSessionId: currentSessionId,
          reason: 'Meeting page unloaded or closed',
        },
      });
    }
  });

  chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
    if (!message || typeof message.type !== 'string') return false;

    const pageInfo = platformRegistry.inspectPage(window.location.href, document);
    if (!currentSessionId && pageInfo.meetingKey) {
      currentMeetingKey = pageInfo.meetingKey;
      currentSessionId = buildSessionId(pageInfo.meetingKey);
    }

    if (message.type === 'GET_TAB_STATUS') {
      const capState = manager.getState();
      sendResponse({
        ok: true,
        supported: pageInfo.supported,
        platform: pageInfo.platform,
        platformLabel: pageInfo.platformLabel,
        meetingKey: pageInfo.meetingKey,
        clientSessionId: currentSessionId,
        inMeeting: pageInfo.inMeeting,
        ended: pageInfo.ended,
        meetingState: pageInfo.state,
        isCapturing: capState.isCapturing,
        isPaused: capState.isPaused,
        captionsDisabled: pageInfo.captionsDisabled,
        captureStatus: capState.isCapturing
          ? capState.isPaused
            ? CAPTURE_STATUSES.PAUSED
            : CAPTURE_STATUSES.CAPTURING
          : pageInfo.captionsDisabled
            ? CAPTURE_STATUSES.UNAVAILABLE
            : CAPTURE_STATUSES.IDLE,
        title: document.title || 'Live Client Meeting',
        reason: pageInfo.reason,
      });
      return false;
    }

    if (message.type === 'START_CAPTURE') {
      if (message.consentConfirmed !== true) {
        sendResponse({
          ok: false,
          code: 'CONSENT_REQUIRED',
          error:
            'Explicit participant consent is required before starting caption capture.',
        });
        return false;
      }

      const adapter = platformRegistry.resolveAdapterByUrl(window.location.href);
      if (!adapter) {
        sendResponse({
          ok: false,
          code: 'UNSUPPORTED_TAB',
          error: 'Current tab is not a supported meeting platform.',
        });
        return false;
      }

      if (pageInfo.ended) {
        sendResponse({
          ok: false,
          code: 'MEETING_ENDED',
          error: 'This meeting appears to have ended. Use manual notes or upload a transcript.',
        });
        return false;
      }

      if (!pageInfo.inMeeting && message.allowPreJoinOverride !== true) {
        // If user clicked Start while still in lobby/loading, allow only if active call controls or caption container are detected,
        // otherwise return a clear diagnostic so we don't capture outside an active meeting.
        sendResponse({
          ok: false,
          code: 'NOT_IN_ACTIVE_MEETING',
          error:
            pageInfo.reason ||
            'Join the active meeting first before starting live caption capture.',
        });
        return false;
      }

      const sessionToUse = message.clientSessionId || currentSessionId || buildSessionId(pageInfo.meetingKey);
      currentSessionId = sessionToUse;
      manager.start(adapter, sessionToUse);

      sendResponse({
        ok: true,
        platform: adapter.id,
        platformLabel: adapter.label,
        meetingKey: pageInfo.meetingKey,
        clientSessionId: sessionToUse,
        isCapturing: true,
        isPaused: false,
        captionsDisabled: adapter.isCaptionsDisabledInUi(document),
      });
      return false;
    }

    if (message.type === 'PAUSE_CAPTURE') {
      manager.pause();
      sendResponse({
        ok: true,
        platform: pageInfo.platform,
        isCapturing: manager.getState().isCapturing,
        isPaused: true,
      });
      return false;
    }

    if (message.type === 'RESUME_CAPTURE') {
      manager.resume();
      sendResponse({
        ok: true,
        platform: pageInfo.platform,
        isCapturing: manager.getState().isCapturing,
        isPaused: false,
      });
      return false;
    }

    if (message.type === 'STOP_CAPTURE') {
      manager.stop();
      sendRuntimeMessage({
        type: 'CAPTURE_STOPPED',
        payload: {
          platform: pageInfo.platform,
          clientSessionId: currentSessionId,
        },
      });
      sendResponse({
        ok: true,
        platform: pageInfo.platform,
        clientSessionId: currentSessionId,
        isCapturing: false,
        isPaused: false,
      });
      return false;
    }

    return false;
  });

  reportPageState('init');
})();
