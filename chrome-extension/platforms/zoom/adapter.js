// BriefReady Meeting Companion — Zoom Web Platform & Caption Adapter (Phase 2)
// Relies on observable Zoom Web Client DOM elements only; fails safely when captions are disabled
// or unavailable (e.g. host did not enable automated captions or Zoom uses canvas/custom rendering).

((root) => {
  const ns = (root.BriefReadyExt = root.BriefReadyExt || {});
  const { PLATFORMS, MEETING_STATES, cleanText } = ns.constants;

  const ZOOM_UI_NOISE = new Set([
    'live transcript',
    'show captions',
    'hide captions',
    'view full transcript',
    'closed caption',
    'captions',
    'leave',
    'end',
    'settings',
  ]);

  function isZoomNoise(text) {
    const lower = cleanText(text).toLowerCase();
    if (!lower) return true;
    if (ZOOM_UI_NOISE.has(lower)) return true;
    if (/^(live transcription (is )?(on|off)|host has (enabled|disabled) live transcript)/.test(lower)) {
      return true;
    }
    return false;
  }

  const ZoomWebAdapter = {
    id: PLATFORMS.ZOOM,
    label: 'Zoom Web',

    matchesUrl(urlString) {
      try {
        const u = new URL(urlString);
        const host = u.hostname.toLowerCase();
        return host === 'zoom.us' || host.endsWith('.zoom.us');
      } catch {
        return false;
      }
    },

    extractMeetingKey(urlString) {
      try {
        const u = new URL(urlString);
        // Matches /wc/123456789/join or /j/123456789
        const wcMatch = u.pathname.match(/\/(?:wc|j|s)\/([0-9]{6,15})/i);
        if (wcMatch) {
          return `zoom:${wcMatch[1]}`;
        }
        const pathKey = u.pathname.replace(/^\/+|\/+$/g, '').slice(0, 64);
        return pathKey ? `zoom:${pathKey}` : 'zoom:web';
      } catch {
        return 'zoom:unknown';
      }
    },

    findCaptionRegion(doc = document) {
      // Strategy 1: Zoom Web live transcription / closed caption subtitle containers
      const selectors = [
        '#live-transcription-subtitle',
        '.live-transcription-subtitle__box',
        '[aria-label*="Closed Caption" i]',
        '[aria-label*="Live Transcript" i]',
        '[data-testid*="caption" i]',
        '[class*="closed-caption" i]',
        '[class*="live-transcription" i]',
      ];

      for (const sel of selectors) {
        const el = doc.querySelector(sel);
        if (el) return el;
      }

      // Strategy 2: ARIA live region inside Zoom web client container
      const wcRoot = doc.querySelector('#wc-container-left, #wc-content, main, [role="main"]');
      if (wcRoot) {
        const live = wcRoot.querySelector('[aria-live="polite"][aria-atomic="false"], [aria-live="polite"]');
        if (live) return live;
      }

      return null;
    },

    detectMeetingState(doc = document, urlString = window.location.href) {
      let path = '';
      try {
        path = new URL(urlString).pathname.toLowerCase();
      } catch {
        path = '';
      }

      const isWebClientPath =
        path.includes('/wc/') ||
        path.includes('/j/') ||
        path.includes('/s/') ||
        Boolean(doc.querySelector('#wc-content, #wc-footer, .meeting-client'));

      if (!isWebClientPath) {
        return {
          inMeeting: false,
          ended: false,
          state: MEETING_STATES.DETECTED,
          reason: 'Zoom page outside active Web Client call',
        };
      }

      const bodyText = cleanText(doc.body?.innerText || doc.body?.textContent || '').slice(0, 2000).toLowerCase();
      if (
        bodyText.includes('this meeting has been ended') ||
        bodyText.includes('you have left the meeting') ||
        bodyText.includes('removed from the meeting')
      ) {
        return {
          inMeeting: false,
          ended: true,
          state: MEETING_STATES.COMPLETED,
          reason: 'Zoom Web meeting ended',
        };
      }

      const leaveBtn = doc.querySelector(
        '.footer__leave-btn, button[aria-label*="Leave" i], button[aria-label*="End meeting" i], #wc-footer'
      );
      const captionRegion = this.findCaptionRegion(doc);
      if (leaveBtn || captionRegion) {
        return {
          inMeeting: true,
          ended: false,
          state: MEETING_STATES.ACTIVE,
          reason: 'Active Zoom Web Client meeting detected',
        };
      }

      return {
        inMeeting: false,
        ended: false,
        state: MEETING_STATES.DETECTED,
        reason: 'Waiting for Zoom Web Client meeting room to become active',
      };
    },

    isCaptionsDisabledInUi(doc = document) {
      const buttons = Array.from(
        doc.querySelectorAll('button[aria-label], [role="button"][aria-label]')
      );
      for (const btn of buttons) {
        const label = (btn.getAttribute('aria-label') || '').toLowerCase();
        if (label.includes('show captions') || label.includes('turn on captions')) {
          return true;
        }
        if (label.includes('caption') && btn.getAttribute('aria-pressed') === 'false') {
          return true;
        }
      }
      return false;
    },

    extractBlocks(doc = document) {
      const region = this.findCaptionRegion(doc);
      if (!region) {
        return {
          hasCaptionContainer: false,
          region: null,
          blocks: [],
        };
      }

      const itemNodes = Array.from(
        region.querySelectorAll(
          '[class*="transcript-list-item" i], [class*="subtitle-item" i], [data-testid*="caption-item" i], [role="listitem"]'
        )
      );

      const candidates =
        itemNodes.length > 0
          ? itemNodes
          : Array.from(region.children).length > 0
            ? Array.from(region.children)
            : [region];

      const results = [];
      candidates.forEach((node, idx) => {
        if (node.matches && node.matches('button, [role="button"], svg, i')) return;

        // Check explicit speaker element inside item first
        const speakerEl = node.querySelector?.(
          '[class*="speaker" i], [class*="author" i], [data-testid*="speaker" i], strong'
        );
        const textEl = node.querySelector?.(
          '[class*="text" i], [class*="content" i], [data-testid*="caption-text" i]'
        );

        let speakerName = null;
        let text = '';

        if (speakerEl && textEl && speakerEl !== textEl) {
          speakerName = cleanText(speakerEl.textContent || '');
          text = cleanText(textEl.textContent || '');
        } else {
          const raw = cleanText(node.innerText || node.textContent || '');
          if (!raw) return;
          const colonIdx = raw.indexOf(':');
          if (colonIdx > 0 && colonIdx < 45) {
            const candidateSpeaker = cleanText(raw.slice(0, colonIdx));
            const rest = cleanText(raw.slice(colonIdx + 1));
            if (candidateSpeaker && rest && !/\d{1,2}:\d{2}/.test(candidateSpeaker)) {
              speakerName = candidateSpeaker;
              text = rest;
            } else {
              text = raw;
            }
          } else {
            text = raw;
          }
        }

        if (!text || text.length < 2 || text.length > 1000 || isZoomNoise(text)) {
          return;
        }

        const platformCaptionId =
          node.getAttribute?.('data-id') ||
          node.getAttribute?.('data-item-id') ||
          node.id ||
          null;

        results.push({
          node,
          platformCaptionId,
          speakerId: node.getAttribute?.('data-speaker-id') || null,
          speakerName: speakerName ? speakerName.slice(0, 80) : null,
          slotKey:
            node.getAttribute?.('data-speaker-id') ||
            (speakerName ? `zoom-name:${speakerName.toLowerCase()}` : `zoom-slot-${idx}`),
          text,
          sourceMetadata: {
            adapter: 'zoom_web',
          },
        });
      });

      return {
        hasCaptionContainer: true,
        region,
        blocks: results,
      };
    },
  };

  ns.adapters = ns.adapters || {};
  ns.adapters.zoom = ZoomWebAdapter;
})(typeof globalThis !== 'undefined' ? globalThis : self);
