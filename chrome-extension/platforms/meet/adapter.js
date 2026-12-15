// BriefReady Meeting Companion — Google Meet Platform & Caption Adapter (Phase 2)
// Preserves and hardens the working Google Meet implementation.

((root) => {
  const ns = (root.BriefReadyExt = root.BriefReadyExt || {});
  const { PLATFORMS, MEETING_STATES, cleanText } = ns.constants;

  const MEET_ICON_AND_UI_NOISE = new Set([
    'arrow_downward',
    'keyboard_arrow_down',
    'closed_caption',
    'closed_caption_off',
    'settings',
    'more_vert',
    'translate',
    'jump to bottom',
    'scroll to bottom',
    'turn on captions',
    'turn off captions',
    'captions are turned off',
    'live captions',
  ]);

  function isUiNoise(text) {
    const lower = cleanText(text).toLowerCase();
    if (!lower) return true;
    if (MEET_ICON_AND_UI_NOISE.has(lower)) return true;
    if (
      /^(you (muted|unmuted) your microphone|your microphone is muted|you turned (on|off) captions|captions (are )?(on|off)|.+ (joined|left) the meeting|.+ is presenting)/.test(
        lower
      )
    ) {
      return true;
    }
    return false;
  }

  function extractVisibleTextExcludingControls(rootEl) {
    if (!rootEl) return '';
    const clone = rootEl.cloneNode(true);
    const junk = clone.querySelectorAll(
      'button, [role="button"], svg, i, img, [aria-hidden="true"]'
    );
    junk.forEach((el) => el.remove());
    return cleanText(clone.textContent || '');
  }

  const GoogleMeetAdapter = {
    id: PLATFORMS.GOOGLE_MEET,
    label: 'Google Meet',

    matchesUrl(urlString) {
      try {
        const u = new URL(urlString);
        const host = u.hostname.toLowerCase();
        return host === 'meet.google.com' || host.endsWith('.meet.google.com');
      } catch {
        return false;
      }
    },

    extractMeetingKey(urlString) {
      try {
        const u = new URL(urlString);
        const seg = u.pathname.replace(/^\/+|\/+$/g, '').split('/')[0] || '';
        if (/^[a-z]{3}-[a-z]{4}-[a-z]{3}$/i.test(seg)) {
          return `google_meet:${seg.toLowerCase()}`;
        }
        return seg ? `google_meet:${seg.toLowerCase()}` : 'google_meet:home';
      } catch {
        return 'google_meet:unknown';
      }
    },

    findCaptionRegion(doc = document) {
      // Strategy 1: Semantic ARIA region for Captions (primary in modern Google Meet)
      const regions = Array.from(doc.querySelectorAll('[role="region"][aria-label]'));
      for (const region of regions) {
        const label = (region.getAttribute('aria-label') || '').toLowerCase();
        if (
          label.includes('caption') ||
          label.includes('subtitle') ||
          label.includes('transcri')
        ) {
          return region;
        }
      }

      // Strategy 2: Direct aria-label match without role="region"
      const ariaLabeled = doc.querySelector(
        '[aria-label="Captions"], [aria-label*="Caption" i][aria-live], [aria-label*="Subtitle" i]'
      );
      if (ariaLabeled) return ariaLabeled;

      // Strategy 3: Fallback legacy Meet containers
      const legacy = doc.querySelector('[jsname="dsyhDe"], [jsname="tgaKEf"]');
      if (legacy) return legacy;

      return null;
    },

    detectMeetingState(doc = document, urlString = window.location.href) {
      let path = '';
      try {
        path = new URL(urlString).pathname;
      } catch {
        path = '';
      }

      const meetingCodePresent = /\/[a-z]{3}-[a-z]{4}-[a-z]{3}/i.test(path);
      if (!meetingCodePresent) {
        return {
          inMeeting: false,
          ended: false,
          state: MEETING_STATES.DETECTED,
          reason: 'Google Meet home page (not inside a meeting)',
        };
      }

      // Check post-call ended screen
      const bodyText = cleanText(doc.body?.innerText || doc.body?.textContent || '').slice(0, 2000).toLowerCase();
      const rejoinBtn = doc.querySelector('button[aria-label*="Rejoin" i], [data-mdc-dialog-action="rejoin"]');
      if (
        rejoinBtn ||
        bodyText.includes('you left the meeting') ||
        bodyText.includes('the meeting has ended') ||
        bodyText.includes('returning to home screen')
      ) {
        return {
          inMeeting: false,
          ended: true,
          state: MEETING_STATES.COMPLETED,
          reason: 'Google Meet session ended',
        };
      }

      // Check pre-call green room / lobby
      const joinBtn = Array.from(doc.querySelectorAll('button, [role="button"]')).find((btn) => {
        const txt = cleanText(btn.textContent || btn.getAttribute('aria-label') || '').toLowerCase();
        return txt === 'join now' || txt === 'ask to join' || txt === 'switch here';
      });
      if (joinBtn) {
        return {
          inMeeting: false,
          ended: false,
          state: MEETING_STATES.DETECTED,
          reason: 'In Google Meet pre-join lobby',
        };
      }

      // Active call indicators: leave call button, microphone/camera controls, or live caption region
      const leaveBtn = doc.querySelector(
        'button[aria-label*="Leave call" i], [role="button"][aria-label*="Leave call" i], [data-tooltip*="Leave call" i]'
      );
      const captionRegion = this.findCaptionRegion(doc);
      if (leaveBtn || captionRegion) {
        return {
          inMeeting: true,
          ended: false,
          state: MEETING_STATES.ACTIVE,
          reason: 'Active Google Meet call detected',
        };
      }

      return {
        inMeeting: false,
        ended: false,
        state: MEETING_STATES.DETECTED,
        reason: 'Waiting for Google Meet call controls to load',
      };
    },

    isCaptionsDisabledInUi(doc = document) {
      const buttons = Array.from(
        doc.querySelectorAll('button[aria-pressed], [role="button"][aria-pressed]')
      );
      for (const btn of buttons) {
        const label = (
          (btn.getAttribute('aria-label') || '') +
          ' ' +
          (btn.getAttribute('data-tooltip') || '')
        ).toLowerCase();
        if (label.includes('caption') || label.includes('subtitle')) {
          return btn.getAttribute('aria-pressed') === 'false';
        }
      }
      return false;
    },

    extractTurnFromBlock(blockEl, indexHint = 0) {
      if (!blockEl || typeof blockEl.querySelectorAll !== 'function') return null;

      const candidateTextEls = [];
      const children = Array.from(blockEl.children || []);

      let speaker = '';
      const headerImg = blockEl.querySelector('img');
      if (headerImg && headerImg.parentElement) {
        const headerContainer = headerImg.closest('div') || headerImg.parentElement;
        const headerText = extractVisibleTextExcludingControls(headerContainer);
        if (headerText && headerText.length <= 60 && !isUiNoise(headerText)) {
          speaker = headerText;
        }
        if (!speaker && headerContainer.parentElement) {
          for (const sib of Array.from(headerContainer.parentElement.children)) {
            if (sib === headerContainer) continue;
            const sibText = extractVisibleTextExcludingControls(sib);
            if (sibText && sibText.length <= 60 && !isUiNoise(sibText)) {
              speaker = sibText;
              break;
            }
          }
        }
      }

      for (const child of children) {
        if (child.matches && child.matches('button, [role="button"], svg, i, img')) {
          continue;
        }
        const txt = extractVisibleTextExcludingControls(child);
        if (!txt || isUiNoise(txt)) continue;
        candidateTextEls.push({ el: child, text: txt });
      }

      let captionText = '';
      if (candidateTextEls.length >= 2) {
        if (!speaker && candidateTextEls[0].text.length <= 60) {
          speaker = candidateTextEls[0].text;
          captionText = candidateTextEls
            .slice(1)
            .map((c) => c.text)
            .join(' ')
            .trim();
        } else {
          const nonSpeakerParts = candidateTextEls
            .filter((c) => c.text !== speaker)
            .map((c) => c.text);
          captionText = nonSpeakerParts.join(' ').trim();
        }
      } else if (candidateTextEls.length === 1) {
        const rawBlock = cleanText(blockEl.innerText || blockEl.textContent || '');
        const lines = rawBlock
          .split('\n')
          .map((l) => cleanText(l))
          .filter((l) => l && !isUiNoise(l));
        if (lines.length >= 2 && lines[0].length <= 60) {
          speaker = speaker || lines[0];
          captionText = lines.slice(1).join(' ').trim();
        } else {
          captionText = candidateTextEls[0].text;
        }
      } else {
        const rawBlock = (blockEl.innerText || blockEl.textContent || '').trim();
        const lines = rawBlock
          .split('\n')
          .map((l) => cleanText(l))
          .filter((l) => l && !isUiNoise(l));
        if (lines.length >= 2 && lines[0].length <= 60) {
          speaker = speaker || lines[0];
          captionText = lines.slice(1).join(' ').trim();
        } else if (lines.length === 1) {
          captionText = lines[0];
        }
      }

      captionText = cleanText(captionText);
      if (speaker && captionText.startsWith(speaker + ' ')) {
        captionText = cleanText(captionText.slice(speaker.length));
      }

      if (!captionText || captionText.length < 2 || isUiNoise(captionText)) {
        return null;
      }

      const platformCaptionId =
        blockEl.getAttribute?.('data-message-id') ||
        blockEl.getAttribute?.('data-turn-id') ||
        blockEl.id ||
        null;

      const avatarAlt = headerImg?.getAttribute?.('alt') || null;
      const imgSrc = headerImg?.getAttribute?.('src') || null;
      const slotKey =
        blockEl.getAttribute?.('data-speaker-id') ||
        (avatarAlt ? `meet-avatar:${avatarAlt}` : null) ||
        (imgSrc ? `meet-img:${imgSrc.slice(-32)}` : `meet-slot-${indexHint}`);

      return {
        node: blockEl,
        platformCaptionId,
        speakerId: blockEl.getAttribute?.('data-speaker-id') || null,
        speakerName: cleanText(speaker).slice(0, 60) || null,
        slotKey,
        text: captionText,
        sourceMetadata: {
          adapter: 'google_meet',
          hasAvatar: Boolean(headerImg),
        },
      };
    },

    extractBlocks(doc = document) {
      const region = this.findCaptionRegion(doc);
      if (!region) {
        // Fallback: aria-live nodes excluding system toasts
        const liveNodes = Array.from(
          doc.querySelectorAll('[aria-live="polite"], [aria-live="assertive"]')
        );
        const fallbackResults = [];
        liveNodes.forEach((node, idx) => {
          const extracted = this.extractTurnFromBlock(node, idx);
          if (extracted) fallbackResults.push(extracted);
        });
        return {
          hasCaptionContainer: fallbackResults.length > 0,
          region: null,
          blocks: fallbackResults,
        };
      }

      const avatarTurnNodes = [];
      const imgs = Array.from(region.querySelectorAll('img'));
      for (const img of imgs) {
        let turnRoot = img.parentElement;
        while (
          turnRoot &&
          turnRoot.parentElement &&
          turnRoot.parentElement !== region &&
          turnRoot.parentElement.children.length <= 2
        ) {
          turnRoot = turnRoot.parentElement;
        }
        if (turnRoot && turnRoot !== region && !avatarTurnNodes.includes(turnRoot)) {
          avatarTurnNodes.push(turnRoot);
        }
      }

      let candidateBlocks = avatarTurnNodes;
      if (candidateBlocks.length === 0) {
        candidateBlocks = Array.from(region.children).filter(
          (el) => !el.matches || !el.matches('button, [role="button"], svg, i')
        );
        if (candidateBlocks.length === 1 && candidateBlocks[0].children.length > 1) {
          const nested = Array.from(candidateBlocks[0].children).filter(
            (el) => !el.matches || !el.matches('button, [role="button"], svg, i')
          );
          if (nested.length > 0) candidateBlocks = nested;
        }
      }

      const results = [];
      candidateBlocks.forEach((block, idx) => {
        const parsed = this.extractTurnFromBlock(block, idx);
        if (parsed) {
          results.push(parsed);
        }
      });

      if (results.length === 0) {
        const direct = this.extractTurnFromBlock(region, 0);
        if (direct) results.push(direct);
      }

      return {
        hasCaptionContainer: true,
        region,
        blocks: results,
      };
    },
  };

  ns.adapters = ns.adapters || {};
  ns.adapters.google_meet = GoogleMeetAdapter;
})(typeof globalThis !== 'undefined' ? globalThis : self);
