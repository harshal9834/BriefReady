// BriefReady Meeting Companion — Real-Time Caption Manager (Phase 2)
// Manages scoped MutationObserver lifecycle, turn stabilization, incremental sequence numbers,
// pause/resume, and safe meeting-end flushing.

((root) => {
  const ns = (root.BriefReadyExt = root.BriefReadyExt || {});
  const { CAPTURE_STATUSES, formatTimestamp } = ns.constants;
  const {
    mergeStreamingText,
    isContinuationOfTurn,
    buildCaptionId,
    createRecentFinalizedGuard,
  } = ns.deduplication;
  const { createSpeakerTracker } = ns.speakerTracker;

  const STABILIZE_MS = 2200;
  const MUTATION_DEBOUNCE_MS = 140;
  const SAFETY_POLL_MS = 700;
  const MISSING_CAPTION_WARN_MS = 6000;

  function createCaptionManager(options) {
    const doc = options.doc || document;
    const win = options.win || window;
    const onCaption = options.onCaption || (() => {});
    const onDiagnostic = options.onDiagnostic || (() => {});
    const onMeetingEnded = options.onMeetingEnded || (() => {});

    let isCapturing = false;
    let isPaused = false;
    let activeAdapter = null;
    let sessionId = null;
    let observedRegion = null;
    let regionObserver = null;
    let mountObserver = null;
    let scanDebounceTimer = null;
    let pollTimer = null;
    let captureStartedAt = 0;
    let missingCaptionWarned = false;
    let lastDisabledNoticeAt = 0;
    let detectedRegionLogged = false;
    let sequenceCounter = 0;
    let turnCounter = 0;

    let nodeTurnMap = new WeakMap();
    const activeTurns = new Map();
    const speakerTracker = createSpeakerTracker();
    const finalizedGuard = createRecentFinalizedGuard();

    function disconnectObservers() {
      if (regionObserver) {
        regionObserver.disconnect();
        regionObserver = null;
      }
      if (mountObserver) {
        mountObserver.disconnect();
        mountObserver = null;
      }
      observedRegion = null;
    }

    function attachScopedObserver(region) {
      if (!isCapturing || isPaused) return;
      if (region && observedRegion === region && regionObserver) {
        return; // Already observing this exact caption container
      }

      disconnectObservers();

      if (region) {
        observedRegion = region;
        regionObserver = new win.MutationObserver(() => {
          scheduleScan();
        });
        regionObserver.observe(region, {
          childList: true,
          subtree: true,
          characterData: true,
        });
      } else if (doc.body) {
        // Lightweight mount watcher ONLY until the platform's caption container mounts.
        // Avoids characterData observation across the entire document body.
        mountObserver = new win.MutationObserver(() => {
          if (!activeAdapter) return;
          const found = activeAdapter.findCaptionRegion?.(doc);
          if (found) {
            attachScopedObserver(found);
            scheduleScan();
          }
        });
        mountObserver.observe(doc.body, {
          childList: true,
          subtree: true,
        });
      }
    }

    function getOrAssignTurn(block, speakerInfo, now) {
      const existingTurnId = nodeTurnMap.get(block.node);
      if (existingTurnId && activeTurns.has(existingTurnId)) {
        const existingTurn = activeTurns.get(existingTurnId);
        // Never merge two different speakers onto the same turn if node was reused
        if (existingTurn.speakerKey === speakerInfo.speakerKey) {
          return existingTurnId;
        }
      }

      // Check most recent unfinalized turn if platform replaced DOM node mid-utterance
      const entries = Array.from(activeTurns.values());
      const lastTurn = entries[entries.length - 1];
      if (
        lastTurn &&
        isContinuationOfTurn(
          lastTurn,
          speakerInfo.speakerKey,
          block.text,
          now,
          STABILIZE_MS + 800
        )
      ) {
        nodeTurnMap.set(block.node, lastTurn.turnId);
        return lastTurn.turnId;
      }

      turnCounter += 1;
      sequenceCounter += 1;
      const turnId = `turn-${sessionId}-${sequenceCounter}-${turnCounter}`;
      const captionId = buildCaptionId(
        sessionId,
        sequenceCounter,
        block.platformCaptionId,
        `seq-${sequenceCounter}`
      );
      nodeTurnMap.set(block.node, turnId);
      return { turnId, captionId, sequenceNumber: sequenceCounter };
    }

    function emitTurn(turn, isFinal) {
      if (!turn.text || turn.text.length < 2) return;

      const now = Date.now();
      if (isFinal) {
        if (turn.finalizedSent) return;
        if (finalizedGuard.shouldSkipDuplicate(turn.speakerKey, turn.text, now)) {
          turn.finalizedSent = true;
          return;
        }
        finalizedGuard.recordFinalized(turn.speakerKey, turn.text, now);
        turn.finalizedSent = true;
      } else {
        if (turn.lastSentText === turn.text) return;
      }

      turn.lastSentText = turn.text;

      onCaption({
        captionId: turn.captionId,
        turnId: turn.turnId,
        clientSessionId: sessionId,
        platform: activeAdapter?.id || 'chrome_extension',
        speakerId: turn.speakerId,
        speakerName: turn.speakerName,
        speaker: turn.speakerName, // backward compatibility for UI
        text: turn.text,
        timestamp: turn.timestamp,
        capturedAt: turn.capturedAt,
        sequenceNumber: turn.sequenceNumber,
        captureStatus: isFinal ? 'final' : 'interim',
        isFinal,
        sourceMetadata: turn.sourceMetadata || {},
      });
    }

    function flushActiveTurns() {
      for (const turn of activeTurns.values()) {
        if (!turn.finalized) {
          turn.finalized = true;
          emitTurn(turn, true);
        }
      }
    }

    function processCaptions() {
      if (!isCapturing || isPaused || !activeAdapter) return;

      const now = Date.now();
      const meetingState = activeAdapter.detectMeetingState(doc, win.location.href);
      if (meetingState.ended) {
        flushActiveTurns();
        const endedPlatform = activeAdapter.id;
        stop();
        onMeetingEnded({
          platform: endedPlatform,
          clientSessionId: sessionId,
          reason: meetingState.reason,
        });
        return;
      }

      const extraction = activeAdapter.extractBlocks(doc);
      if (extraction.region && extraction.region !== observedRegion) {
        attachScopedObserver(extraction.region);
      } else if (!extraction.region && observedRegion && !doc.contains(observedRegion)) {
        // Observed caption container was removed from DOM; re-watch for mount
        attachScopedObserver(null);
      }

      if (extraction.hasCaptionContainer && !detectedRegionLogged) {
        detectedRegionLogged = true;
        missingCaptionWarned = false;
        onDiagnostic({
          platform: activeAdapter.id,
          code: 'CAPTIONS_DETECTED',
          captureStatus: CAPTURE_STATUSES.CAPTURING,
          message: `Live caption container detected on ${activeAdapter.label}.`,
        });
      }

      if (!extraction.hasCaptionContainer) {
        if (activeAdapter.isCaptionsDisabledInUi(doc)) {
          if (now - lastDisabledNoticeAt > 6000) {
            lastDisabledNoticeAt = now;
            onDiagnostic({
              platform: activeAdapter.id,
              code: 'CAPTIONS_DISABLED',
              captureStatus: CAPTURE_STATUSES.UNAVAILABLE,
              message: `${activeAdapter.label} Closed Captions (CC) appear to be off. Enable CC in your meeting controls to capture captions.`,
            });
          }
        } else if (
          !missingCaptionWarned &&
          now - captureStartedAt >= MISSING_CAPTION_WARN_MS
        ) {
          missingCaptionWarned = true;
          onDiagnostic({
            platform: activeAdapter.id,
            code: 'NO_CAPTION_ELEMENTS',
            captureStatus: CAPTURE_STATUSES.WAITING_FOR_CAPTIONS,
            message: `Waiting for captions on ${activeAdapter.label}: ensure CC is enabled and someone is speaking, or use manual notes.`,
          });
        }
      }

      const seenTurnIds = new Set();

      for (const block of extraction.blocks) {
        const speakerInfo = speakerTracker.resolveSpeaker({
          speakerId: block.speakerId,
          speakerName: block.speakerName,
          slotKey: block.slotKey,
          sourceMetadata: block.sourceMetadata,
        });

        const assigned = getOrAssignTurn(block, speakerInfo, now);
        const isNew = typeof assigned === 'object';
        const turnId = isNew ? assigned.turnId : assigned;
        seenTurnIds.add(turnId);

        if (isNew) {
          const newTurn = {
            turnId,
            captionId: assigned.captionId,
            sequenceNumber: assigned.sequenceNumber,
            speakerId: speakerInfo.speakerId,
            speakerName: speakerInfo.speakerName,
            speakerKey: speakerInfo.speakerKey,
            text: block.text,
            timestamp: formatTimestamp(now),
            capturedAt: new Date(now).toISOString(),
            updatedAt: now,
            finalized: false,
            finalizedSent: false,
            lastSentText: '',
            sourceMetadata: speakerInfo.sourceMetadata,
          };
          activeTurns.set(turnId, newTurn);
          emitTurn(newTurn, false);
        } else {
          const existing = activeTurns.get(turnId);
          if (existing) {
            const merged = mergeStreamingText(existing.text, block.text);
            if (merged !== existing.text) {
              existing.text = merged;
              existing.updatedAt = now;
              existing.finalized = false;
              existing.finalizedSent = false;
              emitTurn(existing, false);
            }
          }
        }
      }

      // Finalize turns that vanished from DOM or settled past STABILIZE_MS
      for (const turn of activeTurns.values()) {
        if (turn.finalized) continue;
        const disappeared = !seenTurnIds.has(turn.turnId);
        const settled = now - turn.updatedAt >= STABILIZE_MS;
        if (disappeared || settled) {
          turn.finalized = true;
          emitTurn(turn, true);
        }
      }

      // Keep activeTurns bounded in memory during 2+ hour meetings
      while (activeTurns.size > 120) {
        const oldestKey = activeTurns.keys().next().value;
        if (!oldestKey) break;
        const oldestTurn = activeTurns.get(oldestKey);
        if (oldestTurn && !oldestTurn.finalized) {
          oldestTurn.finalized = true;
          emitTurn(oldestTurn, true);
        }
        activeTurns.delete(oldestKey);
      }
    }

    function scheduleScan() {
      if (!isCapturing || isPaused) return;
      if (scanDebounceTimer) return;
      scanDebounceTimer = win.setTimeout(() => {
        scanDebounceTimer = null;
        processCaptions();
      }, MUTATION_DEBOUNCE_MS);
    }

    function start(adapter, nextSessionId) {
      if (!adapter) return false;
      if (isCapturing) {
        if (sessionId === nextSessionId && activeAdapter?.id === adapter.id) {
          if (isPaused) resume();
          return true;
        }
        stop();
      }

      activeAdapter = adapter;
      sessionId = nextSessionId || `sess-${Date.now()}`;
      isCapturing = true;
      isPaused = false;
      captureStartedAt = Date.now();
      missingCaptionWarned = false;
      lastDisabledNoticeAt = 0;
      detectedRegionLogged = false;
      sequenceCounter = 0;
      turnCounter = 0;
      speakerTracker.reset();
      finalizedGuard.reset();
      activeTurns.clear();
      nodeTurnMap = new WeakMap();

      const initialRegion = activeAdapter.findCaptionRegion?.(doc) || null;
      attachScopedObserver(initialRegion);
      pollTimer = win.setInterval(() => processCaptions(), SAFETY_POLL_MS);
      processCaptions();
      return true;
    }

    function pause() {
      if (!isCapturing || isPaused) return;
      flushActiveTurns();
      isPaused = true;
      disconnectObservers();
      if (scanDebounceTimer) {
        win.clearTimeout(scanDebounceTimer);
        scanDebounceTimer = null;
      }
      if (pollTimer) {
        win.clearInterval(pollTimer);
        pollTimer = null;
      }
    }

    function resume() {
      if (!isCapturing || !isPaused || !activeAdapter) return;
      isPaused = false;
      const region = activeAdapter.findCaptionRegion?.(doc) || null;
      attachScopedObserver(region);
      pollTimer = win.setInterval(() => processCaptions(), SAFETY_POLL_MS);
      processCaptions();
    }

    function stop() {
      if (!isCapturing) return;
      flushActiveTurns();
      isCapturing = false;
      isPaused = false;
      disconnectObservers();
      if (scanDebounceTimer) {
        win.clearTimeout(scanDebounceTimer);
        scanDebounceTimer = null;
      }
      if (pollTimer) {
        win.clearInterval(pollTimer);
        pollTimer = null;
      }
      activeTurns.clear();
      nodeTurnMap = new WeakMap();
    }

    function getState() {
      return {
        isCapturing,
        isPaused,
        sessionId,
        platform: activeAdapter?.id || null,
        sequenceCounter,
        hasObservedRegion: Boolean(observedRegion),
      };
    }

    return {
      start,
      pause,
      resume,
      stop,
      processCaptions,
      getState,
    };
  }

  ns.captionManager = {
    createCaptionManager,
  };
})(typeof globalThis !== 'undefined' ? globalThis : self);
