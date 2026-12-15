// BriefReady Meeting Companion — Platform Registry & SPA Navigation Watcher (Phase 2)

((root) => {
  const ns = (root.BriefReadyExt = root.BriefReadyExt || {});
  const { PLATFORMS, MEETING_STATES } = ns.constants;

  function getAdapters() {
    return [
      ns.adapters?.google_meet,
      ns.adapters?.zoom,
      ns.adapters?.microsoft_teams,
    ].filter(Boolean);
  }

  function resolveAdapterByUrl(urlString) {
    if (!urlString || typeof urlString !== 'string') return null;
    for (const adapter of getAdapters()) {
      if (adapter.matchesUrl(urlString)) {
        return adapter;
      }
    }
    return null;
  }

  function getAdapterById(platformId) {
    return (ns.adapters && ns.adapters[platformId]) || null;
  }

  function inspectPage(urlString, doc = typeof document !== 'undefined' ? document : null) {
    const adapter = resolveAdapterByUrl(urlString);
    if (!adapter) {
      return {
        supported: false,
        platform: PLATFORMS.CHROME_EXTENSION,
        platformLabel: 'Manual / Unsupported Page',
        meetingKey: null,
        inMeeting: false,
        ended: false,
        state: MEETING_STATES.DETECTED,
        captionsDisabled: false,
        reason: 'Unsupported browser page',
      };
    }

    const meetingState = doc
      ? adapter.detectMeetingState(doc, urlString)
      : { inMeeting: false, ended: false, state: MEETING_STATES.DETECTED, reason: 'No DOM' };

    return {
      supported: true,
      platform: adapter.id,
      platformLabel: adapter.label,
      meetingKey: adapter.extractMeetingKey(urlString),
      inMeeting: Boolean(meetingState.inMeeting),
      ended: Boolean(meetingState.ended),
      state: meetingState.state,
      captionsDisabled: doc ? Boolean(adapter.isCaptionsDisabledInUi(doc)) : false,
      reason: meetingState.reason || '',
    };
  }

  /**
   * Watches SPA route changes (`pushState`, `replaceState`, `popstate`, `hashchange`)
   * without duplicating listeners. Returns a cleanup function.
   */
  function watchSpaNavigation(win, onRouteChange) {
    if (!win || typeof onRouteChange !== 'function') return () => {};

    let lastHref = win.location.href;
    const notifyIfChanged = () => {
      const current = win.location.href;
      if (current !== lastHref) {
        const prev = lastHref;
        lastHref = current;
        onRouteChange(current, prev);
      }
    };

    const origPush = win.history?.pushState;
    const origReplace = win.history?.replaceState;

    if (origPush && !win.__briefReadyHistoryPatched) {
      win.__briefReadyHistoryPatched = true;
      win.history.pushState = function (...args) {
        const res = origPush.apply(this, args);
        win.dispatchEvent(new Event('briefready:locationchange'));
        return res;
      };
      win.history.replaceState = function (...args) {
        const res = origReplace.apply(this, args);
        win.dispatchEvent(new Event('briefready:locationchange'));
        return res;
      };
    }

    const handler = () => notifyIfChanged();
    win.addEventListener('popstate', handler);
    win.addEventListener('hashchange', handler);
    win.addEventListener('briefready:locationchange', handler);

    return () => {
      win.removeEventListener('popstate', handler);
      win.removeEventListener('hashchange', handler);
      win.removeEventListener('briefready:locationchange', handler);
    };
  }

  ns.platformRegistry = {
    getAdapters,
    resolveAdapterByUrl,
    getAdapterById,
    inspectPage,
    watchSpaNavigation,
  };
})(typeof globalThis !== 'undefined' ? globalThis : self);
