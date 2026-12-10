// BriefReady Meeting Companion — Consent-Gated Live Caption Content Script
// Captures visible closed-caption text ONLY after explicit participant consent is confirmed in the Side Panel.

(() => {
  if (window.__briefReadyContentLoaded) {
    return;
  }
  window.__briefReadyContentLoaded = true;

  console.log('[BriefReady] Content script injected');

  const STABILIZE_MS = 2200;
  const MUTATION_DEBOUNCE_MS = 140;
  const SAFETY_POLL_MS = 650;
  const MISSING_CAPTION_WARN_MS = 5000;

  let isCapturing = false;
  let observer = null;
  let scanDebounceTimer = null;
  let pollTimer = null;
  let missingCaptionWarned = false;
  let lastDisabledNoticeAt = 0;
  let captureStartedAt = 0;
  let detectedElementLogged = false;
  let turnCounter = 0;

  // Stable DOM element -> turn state
  let nodeTurnMap = new WeakMap();
  // turnId -> { turnId, speaker, text, timestamp, updatedAt, finalized, lastSentText }
  const activeTurns = new Map();
  // Recently finalized normalized signatures to prevent duplicates across DOM re-renders
  const finalizedSignatures = new Set();

  function detectPlatform() {
    const host = window.location.hostname.toLowerCase();
    if (host === 'meet.google.com' || host.endsWith('.meet.google.com')) {
      return 'google_meet';
    }
    if (host.includes('zoom.us')) return 'zoom';
    if (host.includes('teams.microsoft.com') || host.includes('teams.live.com')) {
      return 'microsoft_teams';
    }
    return 'chrome_extension';
  }

  const initialPlatform = detectPlatform();
  if (initialPlatform === 'google_meet') {
    console.log('[BriefReady] Google Meet detected');
  }

  function formatTimestamp() {
    const now = new Date();
    const hh = String(now.getHours()).padStart(2, '0');
    const mm = String(now.getMinutes()).padStart(2, '0');
    const ss = String(now.getSeconds()).padStart(2, '0');
    return `${hh}:${mm}:${ss}`;
  }

  function cleanText(raw) {
    return String(raw || '')
      .replace(/\u200B/g, '')
      .replace(/\s+/g, ' ')
      .trim();
  }

  // Merge streaming / scrolling caption updates without losing scrolled-off prefixes
  function mergeStreamingText(previousText, currentVisibleText) {
    const prev = cleanText(previousText);
    const curr = cleanText(currentVisibleText);
    if (!prev) return curr;
    if (!curr) return prev;
    if (curr === prev) return prev;
    if (curr.startsWith(prev)) return curr;
    if (prev.endsWith(curr)) return prev;

    // If Meet slightly revised punctuation/capitalization in the existing utterance
    if (curr.length >= prev.length * 0.75 && curr.toLowerCase().startsWith(prev.slice(0, 12).toLowerCase())) {
      return curr;
    }

    // Sliding-window overlap merge (when Meet scrolls earlier words out of the caption box)
    const prevWords = prev.split(' ');
    const currWords = curr.split(' ');
    const maxOverlap = Math.min(prevWords.length, currWords.length);
    for (let overlap = maxOverlap; overlap >= 2; overlap--) {
      const prevTail = prevWords.slice(prevWords.length - overlap).join(' ').toLowerCase();
      const currHead = currWords.slice(0, overlap).join(' ').toLowerCase();
      if (prevTail === currHead) {
        return [...prevWords, ...currWords.slice(overlap)].join(' ').trim();
      }
    }

    // If current text is a revised longer form of the tail
    if (curr.length >= prev.length) {
      return curr;
    }
    return prev;
  }

  const ICON_AND_UI_NOISE = new Set([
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
    if (ICON_AND_UI_NOISE.has(lower)) return true;
    // Filter Meet system toast notifications when scanning fallback aria-live nodes
    if (
      /^(you (muted|unmuted) your microphone|your microphone is muted|you turned (on|off) captions|captions (are )?(on|off)|.+ (joined|left) the meeting|.+ is presenting)/.test(
        lower
      )
    ) {
      return true;
    }
    return false;
  }

  function extractVisibleTextExcludingControls(root) {
    if (!root) return '';
    const clone = root.cloneNode(true);
    const junk = clone.querySelectorAll(
      'button, [role="button"], svg, i, img, [aria-hidden="true"]'
    );
    junk.forEach((el) => el.remove());
    return cleanText(clone.textContent || '');
  }

  // =========================================================================
  // Modular Caption Adapters
  // =========================================================================

  const GoogleMeetCaptionAdapter = {
    id: 'google_meet',

    findCaptionRegion() {
      // Strategy 1: Semantic ARIA region for Captions (primary in modern Google Meet)
      const regions = Array.from(document.querySelectorAll('[role="region"][aria-label]'));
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
      const ariaLabeled = document.querySelector(
        '[aria-label="Captions"], [aria-label*="Caption" i][aria-live], [aria-label*="Subtitle" i]'
      );
      if (ariaLabeled) return ariaLabeled;

      // Strategy 3: Fallback legacy Meet containers
      const legacy = document.querySelector('[jsname="dsyhDe"], [jsname="tgaKEf"]');
      if (legacy) return legacy;

      return null;
    },

    isCaptionsDisabledInUi() {
      const buttons = Array.from(
        document.querySelectorAll('button[aria-pressed], [role="button"][aria-pressed]')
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

    extractTurnFromBlock(blockEl) {
      if (!blockEl || !(blockEl instanceof Element)) return null;

      // Collect clean text nodes/segments by inspecting structural children while skipping buttons/icons
      // Typical Meet turn block has:
      // - Speaker header (avatar img + speaker name span/div)
      // - Caption body container (div/span with spoken text)
      const candidateTextEls = [];
      const children = Array.from(blockEl.children);

      // Look for speaker name explicitly near an avatar image or known semantic/structural header
      let speaker = '';
      const headerImg = blockEl.querySelector('img');
      if (headerImg && headerImg.parentElement) {
        const headerContainer =
          headerImg.closest('div') || headerImg.parentElement;
        const headerText = extractVisibleTextExcludingControls(headerContainer);
        if (headerText && headerText.length <= 60 && !isUiNoise(headerText)) {
          speaker = headerText;
        }
        // Check sibling of avatar wrapper if speaker name sits next to avatar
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

      // Inspect direct child columns/rows inside blockEl
      for (const child of children) {
        if (child.matches('button, [role="button"], svg, i, img')) continue;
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
        const rawBlock = cleanText(blockEl.innerText || '');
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
        // Fallback: parse block innerText lines directly
        const rawBlock = (blockEl.innerText || '').trim();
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

      return {
        node: blockEl,
        speaker: cleanText(speaker).slice(0, 60) || 'Participant',
        text: captionText,
      };
    },

    extractBlocks() {
      const region = this.findCaptionRegion();
      if (!region) {
        // Fallback: check aria-live regions inside main meeting stage (excluding system toasts)
        const liveNodes = Array.from(
          document.querySelectorAll('[aria-live="polite"], [aria-live="assertive"]')
        );
        const fallbackResults = [];
        for (const node of liveNodes) {
          const extracted = this.extractTurnFromBlock(node);
          if (extracted) fallbackResults.push(extracted);
        }
        return {
          hasCaptionContainer: fallbackResults.length > 0,
          blocks: fallbackResults,
        };
      }

      // Find speaker turn blocks inside the Captions region.
      // Modern Google Meet renders each turn as a direct/nested row containing an <img> avatar or multi-part text.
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
        // Structural fallback when avatar images aren't present (e.g., simplified/compact Meet layout)
        candidateBlocks = Array.from(region.children).filter(
          (el) => !el.matches('button, [role="button"], svg, i')
        );
        if (candidateBlocks.length === 1 && candidateBlocks[0].children.length > 1) {
          const nested = Array.from(candidateBlocks[0].children).filter(
            (el) => !el.matches('button, [role="button"], svg, i')
          );
          if (nested.length > 0) candidateBlocks = nested;
        }
      }

      const results = [];
      for (const block of candidateBlocks) {
        const parsed = this.extractTurnFromBlock(block);
        if (parsed) {
          results.push(parsed);
        }
      }

      // Final fallback if region itself holds direct caption text without nested turn blocks
      if (results.length === 0) {
        const direct = this.extractTurnFromBlock(region);
        if (direct) results.push(direct);
      }

      return {
        hasCaptionContainer: true,
        blocks: results,
      };
    },
  };

  const ZoomCaptionAdapter = {
    id: 'zoom',
    isCaptionsDisabledInUi() {
      return false;
    },
    extractBlocks() {
      const nodes = Array.from(
        document.querySelectorAll(
          '[class*="live-transcription"], [class*="caption"], [aria-live="polite"]'
        )
      );
      const results = [];
      for (const node of nodes) {
        const text = cleanText(node.innerText || '');
        if (!text || text.length < 3 || text.length > 800 || isUiNoise(text)) {
          continue;
        }
        const colonIdx = text.indexOf(':');
        if (colonIdx > 0 && colonIdx < 45) {
          results.push({
            node,
            speaker: cleanText(text.slice(0, colonIdx)) || 'Participant',
            text: cleanText(text.slice(colonIdx + 1)),
          });
        } else {
          results.push({ node, speaker: 'Participant', text });
        }
      }
      return {
        hasCaptionContainer: nodes.length > 0,
        blocks: results,
      };
    },
  };

  const TeamsCaptionAdapter = {
    id: 'microsoft_teams',
    isCaptionsDisabledInUi() {
      return false;
    },
    extractBlocks() {
      const items = Array.from(
        document.querySelectorAll(
          '[data-tid="closed-captions-renderer"] [data-tid="closed-caption-text"], [data-tid*="caption"], [aria-live="polite"]'
        )
      );
      const results = [];
      for (const node of items) {
        const text = cleanText(node.innerText || '');
        if (!text || text.length < 3 || text.length > 800 || isUiNoise(text)) {
          continue;
        }
        const authorEl =
          node.parentElement &&
          node.parentElement.querySelector('[data-tid*="author"]');
        const speaker = authorEl
          ? cleanText(authorEl.textContent || '') || 'Participant'
          : 'Participant';
        results.push({ node, speaker, text });
      }
      return {
        hasCaptionContainer: items.length > 0,
        blocks: results,
      };
    },
  };

  function getAdapter(platform) {
    if (platform === 'google_meet') return GoogleMeetCaptionAdapter;
    if (platform === 'zoom') return ZoomCaptionAdapter;
    if (platform === 'microsoft_teams') return TeamsCaptionAdapter;
    return GoogleMeetCaptionAdapter;
  }

  // =========================================================================
  // Turn Tracking, Deduplication, and Real-Time Messaging
  // =========================================================================

  function sendRuntimeMessage(message) {
    try {
      chrome.runtime.sendMessage(message).catch(() => {
        // Service worker / side panel may be closed temporarily
      });
    } catch {
      // Extension context invalidated on reload
    }
  }

  function getOrAssignTurnId(block) {
    const existingId = nodeTurnMap.get(block.node);
    if (existingId && activeTurns.has(existingId)) {
      return existingId;
    }

    // Check if the most recent non-finalized turn matches same speaker and overlapping text
    // (protects against Google Meet replacing the turn DOM node during an utterance)
    const entries = Array.from(activeTurns.values());
    const lastTurn = entries[entries.length - 1];
    if (
      lastTurn &&
      !lastTurn.finalized &&
      lastTurn.speaker === block.speaker &&
      Date.now() - lastTurn.updatedAt < STABILIZE_MS + 800
    ) {
      const merged = mergeStreamingText(lastTurn.text, block.text);
      if (merged !== lastTurn.text || lastTurn.text === block.text) {
        nodeTurnMap.set(block.node, lastTurn.turnId);
        return lastTurn.turnId;
      }
    }

    turnCounter += 1;
    const newId = `turn-${Date.now()}-${turnCounter}`;
    nodeTurnMap.set(block.node, newId);
    return newId;
  }

  function emitTurnUpdate(platform, turn, isFinal) {
    if (!turn.text || turn.text.length < 2) return;

    const signature = `${turn.speaker}::${turn.text}`.toLowerCase();
    if (isFinal) {
      if (finalizedSignatures.has(signature)) return;
      finalizedSignatures.add(signature);
      if (finalizedSignatures.size > 500) {
        const oldest = finalizedSignatures.values().next().value;
        if (oldest) finalizedSignatures.delete(oldest);
      }
    }

    if (!isFinal && turn.lastSentText === turn.text) {
      return;
    }
    if (isFinal && turn.finalizedSent) {
      return;
    }

    turn.lastSentText = turn.text;
    if (isFinal) {
      turn.finalizedSent = true;
    }

    console.log('[BriefReady] Caption extracted');
    sendRuntimeMessage({
      type: 'CAPTION_UPDATE',
      payload: {
        turnId: turn.turnId,
        platform,
        speaker: turn.speaker,
        text: turn.text,
        timestamp: turn.timestamp,
        isFinal,
      },
    });
  }

  function processCaptions(platform) {
    if (!isCapturing) return;

    const adapter = getAdapter(platform);
    const { hasCaptionContainer, blocks } = adapter.extractBlocks();
    const now = Date.now();

    if (hasCaptionContainer && !detectedElementLogged) {
      detectedElementLogged = true;
      console.log('[BriefReady] Caption element detected');
      missingCaptionWarned = false;
    }

    if (!hasCaptionContainer) {
      if (adapter.isCaptionsDisabledInUi()) {
        if (now - lastDisabledNoticeAt > 6000) {
          lastDisabledNoticeAt = now;
          sendRuntimeMessage({
            type: 'CAPTURE_DIAGNOSTIC',
            payload: {
              platform,
              code: 'CAPTIONS_DISABLED',
              message:
                'Google Meet Closed Captions (CC) are turned off. Click the CC button in Google Meet to enable automatic capture.',
            },
          });
        }
      } else if (
        !missingCaptionWarned &&
        now - captureStartedAt >= MISSING_CAPTION_WARN_MS
      ) {
        missingCaptionWarned = true;
        sendRuntimeMessage({
          type: 'CAPTURE_DIAGNOSTIC',
          payload: {
            platform,
            code: 'NO_CAPTION_ELEMENTS',
            message:
              'Waiting for captions: make sure Closed Captions (CC) are enabled and someone is speaking.',
          },
        });
      }
    }

    const seenTurnIds = new Set();

    for (const block of blocks) {
      const turnId = getOrAssignTurnId(block);
      seenTurnIds.add(turnId);

      const existing = activeTurns.get(turnId);
      if (!existing) {
        const newTurn = {
          turnId,
          speaker: block.speaker,
          text: block.text,
          timestamp: formatTimestamp(),
          updatedAt: now,
          finalized: false,
          finalizedSent: false,
          lastSentText: '',
        };
        activeTurns.set(turnId, newTurn);
        emitTurnUpdate(platform, newTurn, false);
      } else {
        const merged = mergeStreamingText(existing.text, block.text);
        if (merged !== existing.text || block.speaker !== existing.speaker) {
          existing.speaker = block.speaker || existing.speaker;
          existing.text = merged;
          existing.updatedAt = now;
          existing.finalized = false;
          existing.finalizedSent = false;
          emitTurnUpdate(platform, existing, false);
        }
      }
    }

    // Finalize turns that have disappeared from the DOM or stabilized past STABILIZE_MS
    for (const [turnId, turn] of activeTurns.entries()) {
      if (turn.finalized) continue;
      const disappeared = !seenTurnIds.has(turnId);
      const settled = now - turn.updatedAt >= STABILIZE_MS;
      if (disappeared || settled) {
        turn.finalized = true;
        emitTurnUpdate(platform, turn, true);
      }
    }

    // Keep map bounded
    if (activeTurns.size > 150) {
      const oldestKey = activeTurns.keys().next().value;
      if (oldestKey) activeTurns.delete(oldestKey);
    }
  }

  function scheduleScan(platform) {
    if (!isCapturing) return;
    if (scanDebounceTimer) return;
    scanDebounceTimer = window.setTimeout(() => {
      scanDebounceTimer = null;
      processCaptions(platform);
    }, MUTATION_DEBOUNCE_MS);
  }

  function startCapture() {
    if (isCapturing) return;
    isCapturing = true;
    captureStartedAt = Date.now();
    missingCaptionWarned = false;
    lastDisabledNoticeAt = 0;
    detectedElementLogged = false;

    const platform = detectPlatform();
    console.log('[BriefReady] Caption observer started');

    observer = new MutationObserver(() => {
      scheduleScan(platform);
    });

    observer.observe(document.body, {
      childList: true,
      subtree: true,
      characterData: true,
    });

    pollTimer = window.setInterval(() => processCaptions(platform), SAFETY_POLL_MS);
    processCaptions(platform);
  }

  function stopCapture() {
    if (!isCapturing) return;
    const platform = detectPlatform();

    // Flush any pending unfinalized turns cleanly before disconnecting
    for (const turn of activeTurns.values()) {
      if (!turn.finalized) {
        turn.finalized = true;
        emitTurnUpdate(platform, turn, true);
      }
    }

    isCapturing = false;
    if (observer) {
      observer.disconnect();
      observer = null;
    }
    if (scanDebounceTimer) {
      window.clearTimeout(scanDebounceTimer);
      scanDebounceTimer = null;
    }
    if (pollTimer) {
      window.clearInterval(pollTimer);
      pollTimer = null;
    }
    activeTurns.clear();
    nodeTurnMap = new WeakMap();
  }

  chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
    if (!message || typeof message.type !== 'string') return false;

    const platform = detectPlatform();

    if (message.type === 'GET_TAB_STATUS') {
      const adapter = getAdapter(platform);
      sendResponse({
        ok: true,
        platform,
        isCapturing,
        captionsDisabled: adapter.isCaptionsDisabledInUi(),
        title: document.title || 'Live Client Meeting',
      });
      return false;
    }

    if (message.type === 'START_CAPTURE') {
      if (message.consentConfirmed !== true) {
        sendResponse({
          ok: false,
          error:
            'Explicit participant consent is required before starting caption capture.',
        });
        return false;
      }
      startCapture();
      const adapter = getAdapter(platform);
      sendResponse({
        ok: true,
        platform,
        isCapturing: true,
        captionsDisabled: adapter.isCaptionsDisabledInUi(),
      });
      return false;
    }

    if (message.type === 'STOP_CAPTURE') {
      stopCapture();
      sendResponse({ ok: true, platform, isCapturing: false });
      return false;
    }

    return false;
  });
})();
