// BriefReady Meeting Companion — Consent-Gated Live Caption Content Script
// Captures visible closed-caption text ONLY after explicit participant consent is confirmed in the Side Panel.

(() => {
  let isCapturing = false;
  let observer = null;
  let flushTimer = null;
  const pendingByKey = new Map();
  const emittedSignatures = new Set();

  function detectPlatform() {
    const host = window.location.hostname.toLowerCase();
    if (host.includes('meet.google.com')) return 'google_meet';
    if (host.includes('zoom.us')) return 'zoom';
    if (host.includes('teams.microsoft.com') || host.includes('teams.live.com')) {
      return 'microsoft_teams';
    }
    return 'chrome_extension';
  }

  function formatTimestamp() {
    const now = new Date();
    const hh = String(now.getHours()).padStart(2, '0');
    const mm = String(now.getMinutes()).padStart(2, '0');
    const ss = String(now.getSeconds()).padStart(2, '0');
    return `${hh}:${mm}:${ss}`;
  }

  function extractCaptionBlocks(platform) {
    const results = [];

    if (platform === 'google_meet') {
      // Google Meet renders live captions inside regions with aria-live or caption containers
      const regions = document.querySelectorAll(
        '[aria-live="polite"], [aria-live="assertive"], [jsname="dsyhDe"], [jsname="tgaKEf"]'
      );
      regions.forEach((region) => {
        const raw = (region.innerText || '').trim();
        if (!raw || raw.length < 3 || raw.length > 600) return;
        const lines = raw
          .split('\n')
          .map((l) => l.trim())
          .filter(Boolean);
        if (lines.length >= 2) {
          results.push({
            speaker: lines[0].slice(0, 60),
            text: lines.slice(1).join(' ').trim(),
          });
        } else if (lines.length === 1) {
          results.push({
            speaker: 'Participant',
            text: lines[0],
          });
        }
      });
    } else if (platform === 'zoom') {
      const nodes = document.querySelectorAll(
        '[class*="live-transcription"], [class*="caption"], [aria-live="polite"]'
      );
      nodes.forEach((node) => {
        const text = (node.innerText || '').trim();
        if (!text || text.length < 3 || text.length > 600) return;
        const colonIdx = text.indexOf(':');
        if (colonIdx > 0 && colonIdx < 45) {
          results.push({
            speaker: text.slice(0, colonIdx).trim(),
            text: text.slice(colonIdx + 1).trim(),
          });
        } else {
          results.push({ speaker: 'Participant', text });
        }
      });
    } else if (platform === 'microsoft_teams') {
      const items = document.querySelectorAll(
        '[data-tid="closed-captions-renderer"] [data-tid="closed-caption-text"], [data-tid*="caption"], [aria-live="polite"]'
      );
      items.forEach((node) => {
        const text = (node.innerText || '').trim();
        if (!text || text.length < 3 || text.length > 600) return;
        const authorEl =
          node.parentElement &&
          node.parentElement.querySelector('[data-tid*="author"]');
        const speaker = authorEl
          ? (authorEl.textContent || 'Participant').trim()
          : 'Participant';
        results.push({ speaker, text });
      });
    }

    return results;
  }

  function flushPendingLines(platform) {
    const now = Date.now();
    for (const [key, entry] of pendingByKey.entries()) {
      // Wait ~1.8s of stability before emitting so incremental word-by-word captions settle
      if (now - entry.updatedAt >= 1800) {
        pendingByKey.delete(key);
        const signature = `${entry.speaker}::${entry.text}`.toLowerCase();
        if (emittedSignatures.has(signature)) continue;
        emittedSignatures.add(signature);
        if (emittedSignatures.size > 400) {
          const oldest = emittedSignatures.values().next().value;
          if (oldest) emittedSignatures.delete(oldest);
        }

        chrome.runtime
          .sendMessage({
            type: 'CAPTION_LINE',
            payload: {
              platform,
              speaker: entry.speaker,
              text: entry.text,
              timestamp: entry.timestamp,
            },
          })
          .catch(() => {
            // Side Panel may have closed temporarily
          });
      }
    }
  }

  function startCapture() {
    if (isCapturing) return;
    isCapturing = true;
    const platform = detectPlatform();

    const scan = () => {
      if (!isCapturing) return;
      const blocks = extractCaptionBlocks(platform);
      const now = Date.now();
      for (const block of blocks) {
        if (!block.text || block.text.length < 4) continue;
        const key = `${block.speaker}::${block.text.slice(0, 24).toLowerCase()}`;
        const existing = pendingByKey.get(key);
        if (!existing || block.text.length >= existing.text.length) {
          pendingByKey.set(key, {
            speaker: block.speaker,
            text: block.text,
            timestamp: existing ? existing.timestamp : formatTimestamp(),
            updatedAt: now,
          });
        }
      }
    };

    observer = new MutationObserver(() => {
      scan();
    });

    observer.observe(document.body, {
      childList: true,
      subtree: true,
      characterData: true,
    });

    flushTimer = window.setInterval(() => flushPendingLines(platform), 1000);
    scan();
  }

  function stopCapture() {
    isCapturing = false;
    if (observer) {
      observer.disconnect();
      observer = null;
    }
    if (flushTimer) {
      window.clearInterval(flushTimer);
      flushTimer = null;
    }
    pendingByKey.clear();
  }

  chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
    if (!message || typeof message.type !== 'string') return false;

    const platform = detectPlatform();

    if (message.type === 'GET_TAB_STATUS') {
      sendResponse({
        ok: true,
        platform,
        isCapturing,
        title: document.title || 'Live Client Meeting',
      });
      return false;
    }

    if (message.type === 'START_CAPTURE') {
      if (message.consentConfirmed !== true) {
        sendResponse({
          ok: false,
          error: 'Explicit participant consent is required before starting caption capture.',
        });
        return false;
      }
      startCapture();
      sendResponse({ ok: true, platform, isCapturing: true });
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
