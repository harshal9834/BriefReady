// BriefReady Meeting Companion — Caption Normalization, Merging & Deduplication (Phase 2)

((root) => {
  const ns = (root.BriefReadyExt = root.BriefReadyExt || {});
  const { cleanText } = ns.constants;

  // Deterministic 32-bit FNV-1a + secondary mix hex hash (zero external crypto deps)
  function deterministicHash(input) {
    const str = String(input || '');
    let h1 = 0x811c9dc5;
    let h2 = 0x9e3779b9;
    for (let i = 0; i < str.length; i++) {
      const ch = str.charCodeAt(i);
      h1 ^= ch;
      h1 = Math.imul(h1, 0x01000193);
      h2 ^= ch + i;
      h2 = Math.imul(h2, 0x85ebca6b);
    }
    return (h1 >>> 0).toString(16).padStart(8, '0') + (h2 >>> 0).toString(16).padStart(8, '0');
  }

  function normalizeForComparison(text) {
    return cleanText(text)
      .toLowerCase()
      .replace(/[“”]/g, '"')
      .replace(/[‘’]/g, "'")
      .replace(/\s+/g, ' ')
      .trim();
  }

  /**
   * Merge streaming / scrolling caption updates without losing scrolled-off prefixes.
   * Never merges across different speakers (caller enforces speaker match).
   */
  function mergeStreamingText(previousText, currentVisibleText) {
    const prev = cleanText(previousText);
    const curr = cleanText(currentVisibleText);
    if (!prev) return curr;
    if (!curr) return prev;
    if (curr === prev) return prev;
    if (curr.startsWith(prev)) return curr;
    if (prev.endsWith(curr)) return prev;

    const prevNorm = normalizeForComparison(prev);
    const currNorm = normalizeForComparison(curr);
    if (currNorm === prevNorm) return curr.length >= prev.length ? curr : prev;

    // Minor ASR punctuation/capitalization revision in the same utterance
    const prefixLen = Math.min(12, Math.floor(prevNorm.length * 0.6));
    if (
      prefixLen >= 6 &&
      currNorm.length >= prevNorm.length * 0.72 &&
      currNorm.startsWith(prevNorm.slice(0, prefixLen))
    ) {
      return curr;
    }

    // Sliding-window word overlap merge (when platform scrolls older words off the top)
    const prevWords = prev.split(' ');
    const currWords = curr.split(' ');
    const maxOverlap = Math.min(prevWords.length, currWords.length);
    for (let overlap = maxOverlap; overlap >= 2; overlap--) {
      const prevTail = prevWords
        .slice(prevWords.length - overlap)
        .join(' ')
        .toLowerCase();
      const currHead = currWords.slice(0, overlap).join(' ').toLowerCase();
      if (prevTail === currHead) {
        return [...prevWords, ...currWords.slice(overlap)].join(' ').trim();
      }
    }

    // If current text is an expanded revision containing most of prev
    if (curr.length > prev.length && currNorm.includes(prevNorm.slice(0, Math.min(24, prevNorm.length)))) {
      return curr;
    }

    // If current text is strictly longer than previous without matching prefix,
    // treat as revised caption for the same active DOM turn node.
    if (curr.length >= prev.length) {
      return curr;
    }

    return prev;
  }

  /**
   * Check whether `candidateText` is an overlapping continuation or revision of `existingTurn`.
   * Rejects cross-speaker merges and unrelated sentences.
   */
  function isContinuationOfTurn(existingTurn, candidateSpeakerKey, candidateText, now, windowMs) {
    if (!existingTurn || existingTurn.finalized) return false;
    if (existingTurn.speakerKey !== candidateSpeakerKey) return false;
    if (now - existingTurn.updatedAt > windowMs) return false;

    const prev = cleanText(existingTurn.text);
    const curr = cleanText(candidateText);
    if (!prev || !curr) return false;

    const prevNorm = normalizeForComparison(prev);
    const currNorm = normalizeForComparison(curr);
    if (currNorm === prevNorm) return true;
    if (currNorm.startsWith(prevNorm) || prevNorm.endsWith(currNorm)) return true;

    const prefixLen = Math.min(12, Math.floor(prevNorm.length * 0.6));
    if (
      prefixLen >= 6 &&
      currNorm.length >= prevNorm.length * 0.72 &&
      currNorm.startsWith(prevNorm.slice(0, prefixLen))
    ) {
      return true;
    }

    // Word overlap >= 2 words at boundary
    const prevWords = prevNorm.split(' ');
    const currWords = currNorm.split(' ');
    const maxOverlap = Math.min(prevWords.length, currWords.length);
    for (let overlap = maxOverlap; overlap >= 2; overlap--) {
      if (
        prevWords.slice(prevWords.length - overlap).join(' ') ===
        currWords.slice(0, overlap).join(' ')
      ) {
        return true;
      }
    }

    return false;
  }

  /**
   * Builds a stable captionId. Prefers platform-provided ID when present;
   * otherwise uses session-scoped sequence + turn anchor.
   */
  function buildCaptionId(meetingSessionId, sequenceNumber, platformCaptionId, turnId) {
    if (platformCaptionId && cleanText(platformCaptionId)) {
      return `${meetingSessionId}:${cleanText(platformCaptionId).slice(0, 80)}`;
    }
    const anchor = turnId ? cleanText(turnId) : `seq-${sequenceNumber}`;
    return `${meetingSessionId}:${anchor}`;
  }

  function buildFallbackDedupKey(speakerKey, text, sequenceBucket) {
    const normSpeaker = normalizeForComparison(speakerKey || 'unknown');
    const normText = normalizeForComparison(text);
    return `cap:${deterministicHash(`${normSpeaker}::${normText}::${sequenceBucket}`)}`;
  }

  /**
   * Tracks recently finalized captions within a short DOM re-render window
   * so platform DOM re-renders don't create duplicate segments, while still
   * allowing genuinely repeated sentences spoken later in the meeting (> 25s or after other turns).
   */
  function createRecentFinalizedGuard(windowMs = 25000, maxSize = 300) {
    const recent = new Map(); // signature -> { at: number, turnCountAtEmit: number }
    let emitCounter = 0;

    return {
      shouldSkipDuplicate(speakerKey, text, now = Date.now()) {
        const sig = `${normalizeForComparison(speakerKey)}::${normalizeForComparison(text)}`;
        const entry = recent.get(sig);
        if (entry) {
          const withinTime = now - entry.at < windowMs;
          const withinImmediateTurns = emitCounter - entry.turnCountAtEmit <= 2;
          if (withinTime && withinImmediateTurns) {
            return true;
          }
        }
        return false;
      },
      recordFinalized(speakerKey, text, now = Date.now()) {
        emitCounter += 1;
        const sig = `${normalizeForComparison(speakerKey)}::${normalizeForComparison(text)}`;
        recent.set(sig, { at: now, turnCountAtEmit: emitCounter });
        if (recent.size > maxSize) {
          const oldest = recent.keys().next().value;
          if (oldest !== undefined) recent.delete(oldest);
        }
      },
      reset() {
        recent.clear();
        emitCounter = 0;
      },
    };
  }

  ns.deduplication = {
    deterministicHash,
    normalizeForComparison,
    mergeStreamingText,
    isContinuationOfTurn,
    buildCaptionId,
    buildFallbackDedupKey,
    createRecentFinalizedGuard,
  };
})(typeof globalThis !== 'undefined' ? globalThis : self);
