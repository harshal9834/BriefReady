// BriefReady Meeting Companion — Microsoft Teams Web Platform & Caption Adapter (Phase 2)
// Uses stable Teams Web data-tid and ARIA attributes; fails safely when captions are disabled
// or unavailable under tenant/organizer policies.

((root) => {
  const ns = (root.BriefReadyExt = root.BriefReadyExt || {});
  const { PLATFORMS, MEETING_STATES, cleanText } = ns.constants;

  const TEAMS_UI_NOISE = new Set([
    'live captions',
    'turn on live captions',
    'turn off live captions',
    'captions are off',
    'language settings',
    'more actions',
  ]);

  function isTeamsNoise(text) {
    const lower = cleanText(text).toLowerCase();
    if (!lower) return true;
    if (TEAMS_UI_NOISE.has(lower)) return true;
    if (/^(live captions (have )?(started|stopped)|transcription (has )?(started|stopped))/.test(lower)) {
      return true;
    }
    return false;
  }

  const TeamsWebAdapter = {
    id: PLATFORMS.MICROSOFT_TEAMS,
    label: 'Teams Web',

    matchesUrl(urlString) {
      try {
        const u = new URL(urlString);
        const host = u.hostname.toLowerCase();
        return host === 'teams.microsoft.com' || host === 'teams.live.com';
      } catch {
        return false;
      }
    },

    extractMeetingKey(urlString) {
      try {
        const u = new URL(urlString);
        const hashOrPath = `${u.pathname}${u.hash}`;
        const meetupMatch = hashOrPath.match(/(meetup-join\/[^/?&#]+|l\/meetup-join\/[^/?&#]+)/i);
        if (meetupMatch) {
          return `teams:${meetupMatch[1].slice(0, 64)}`;
        }
        const pathSeg = u.pathname.replace(/^\/+|\/+$/g, '').slice(0, 64);
        return pathSeg ? `teams:${pathSeg}` : 'teams:web';
      } catch {
        return 'teams:unknown';
      }
    },

    findCaptionRegion(doc = document) {
      const selectors = [
        '[data-tid="closed-captions-renderer"]',
        '[data-tid="closed-captions-v2-wrapper"]',
        '[data-tid*="closed-captions" i]',
        '[aria-label*="Live captions" i]',
        '[aria-label*="Closed captions" i]',
      ];
      for (const sel of selectors) {
        const el = doc.querySelector(sel);
        if (el) return el;
      }
      return null;
    },

    detectMeetingState(doc = document, _urlString = window.location.href) {
      const bodyText = cleanText(doc.body?.innerText || doc.body?.textContent || '').slice(0, 2000).toLowerCase();
      if (
        bodyText.includes('you left the meeting') ||
        bodyText.includes('call ended') ||
        bodyText.includes('rejoin') && doc.querySelector('[data-tid="call-ended-screen"], [data-tid="rejoin-button"]')
      ) {
        return {
          inMeeting: false,
          ended: true,
          state: MEETING_STATES.COMPLETED,
          reason: 'Microsoft Teams Web call ended',
        };
      }

      // Pre-join lobby check
      const joinPreBtn = doc.querySelector('[data-tid="prejoin-join-button"]');
      if (joinPreBtn) {
        return {
          inMeeting: false,
          ended: false,
          state: MEETING_STATES.DETECTED,
          reason: 'In Microsoft Teams pre-join screen',
        };
      }

      const hangupBtn = doc.querySelector(
        '[data-tid="call-hangup"], #hangup-button, button[aria-label*="Leave" i][data-tid]'
      );
      const captionRegion = this.findCaptionRegion(doc);
      if (hangupBtn || captionRegion) {
        return {
          inMeeting: true,
          ended: false,
          state: MEETING_STATES.ACTIVE,
          reason: 'Active Microsoft Teams Web call detected',
        };
      }

      return {
        inMeeting: false,
        ended: false,
        state: MEETING_STATES.DETECTED,
        reason: 'Microsoft Teams workspace (no active call detected)',
      };
    },

    isCaptionsDisabledInUi(doc = document) {
      const btn = doc.querySelector(
        '[data-tid="closed-captions-button"], button[aria-label*="Turn on live captions" i]'
      );
      if (!btn) return false;
      const label = (btn.getAttribute('aria-label') || '').toLowerCase();
      if (label.includes('turn on')) return true;
      return btn.getAttribute('aria-pressed') === 'false';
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

      const textNodes = Array.from(
        region.querySelectorAll(
          '[data-tid="closed-caption-text"], [data-tid*="caption-text" i], [class*="ui-chat__messagecontent"]'
        )
      );

      const results = [];
      if (textNodes.length > 0) {
        textNodes.forEach((node, idx) => {
          const text = cleanText(node.innerText || node.textContent || '');
          if (!text || text.length < 2 || text.length > 1000 || isTeamsNoise(text)) {
            return;
          }

          const container =
            node.closest('[data-tid="closed-caption-item"], [data-tid*="caption-row"], [role="listitem"]') ||
            node.parentElement;
          const authorEl = container?.querySelector(
            '[data-tid="author"], [data-tid*="author" i], [data-tid*="speaker" i]'
          );
          const speakerName = authorEl ? cleanText(authorEl.textContent || '') : null;

          const platformCaptionId =
            container?.getAttribute?.('data-cid') ||
            container?.getAttribute?.('data-tid-id') ||
            node.getAttribute?.('data-id') ||
            container?.id ||
            null;

          results.push({
            node: container || node,
            platformCaptionId,
            speakerId: container?.getAttribute?.('data-user-id') || null,
            speakerName: speakerName ? speakerName.slice(0, 80) : null,
            slotKey:
              container?.getAttribute?.('data-user-id') ||
              (speakerName ? `teams-name:${speakerName.toLowerCase()}` : `teams-slot-${idx}`),
            text,
            sourceMetadata: {
              adapter: 'microsoft_teams',
            },
          });
        });
      } else {
        // Fallback: direct list items inside Teams caption region
        const children = Array.from(region.children).filter(
          (el) => !el.matches || !el.matches('button, [role="button"], svg, i')
        );
        children.forEach((child, idx) => {
          const authorEl = child.querySelector?.('[data-tid*="author" i]');
          const speakerName = authorEl ? cleanText(authorEl.textContent || '') : null;
          let text = cleanText(child.innerText || child.textContent || '');
          if (speakerName && text.startsWith(speakerName)) {
            text = cleanText(text.slice(speakerName.length));
          }
          if (!text || text.length < 2 || isTeamsNoise(text)) return;

          results.push({
            node: child,
            platformCaptionId: child.id || null,
            speakerId: null,
            speakerName: speakerName ? speakerName.slice(0, 80) : null,
            slotKey: `teams-slot-${idx}`,
            text,
            sourceMetadata: {
              adapter: 'microsoft_teams',
            },
          });
        });
      }

      return {
        hasCaptionContainer: true,
        region,
        blocks: results,
      };
    },
  };

  ns.adapters = ns.adapters || {};
  ns.adapters.microsoft_teams = TeamsWebAdapter;
})(typeof globalThis !== 'undefined' ? globalThis : self);
