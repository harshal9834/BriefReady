// BriefReady Meeting Companion — Persistent Per-Meeting Local Buffer (Phase 2)
// Stores unsynchronized captions in chrome.storage.local (isolated per clientSessionId)
// and removes records ONLY after confirmed backend acknowledgement.

((root) => {
  const ns = (root.BriefReadyExt = root.BriefReadyExt || {});
  const { STORAGE_KEYS, SYNC_CONFIG, MEETING_STATES } = ns.constants;

  function bufferKey(clientSessionId) {
    return `${STORAGE_KEYS.BUFFER_PREFIX}${clientSessionId}`;
  }

  function createTranscriptBuffer(storageAdapter) {
    // storageAdapter must provide async get(keys) and set(obj) and remove(keys)
    const storage = storageAdapter || (typeof chrome !== 'undefined' ? chrome.storage.local : null);

    // Serialize mutations per session to prevent race conditions across concurrent events
    let opQueue = Promise.resolve();
    function serialized(fn) {
      const next = opQueue.then(fn, fn);
      opQueue = next.catch(() => {});
      return next;
    }

    async function readSessionsMap() {
      const data = await storage.get([STORAGE_KEYS.MEETING_SESSIONS]);
      const raw = data?.[STORAGE_KEYS.MEETING_SESSIONS];
      return raw && typeof raw === 'object' ? { ...raw } : {};
    }

    async function writeSessionsMap(map) {
      await storage.set({ [STORAGE_KEYS.MEETING_SESSIONS]: map });
    }

    async function readQueue(clientSessionId) {
      const key = bufferKey(clientSessionId);
      const data = await storage.get([key]);
      const list = data?.[key];
      return Array.isArray(list) ? list : [];
    }

    async function writeQueue(clientSessionId, items) {
      const key = bufferKey(clientSessionId);
      if (items.length === 0) {
        await storage.remove([key]);
      } else {
        await storage.set({ [key]: items });
      }
    }

    async function upsertSession(meta) {
      return serialized(async () => {
        const sessions = await readSessionsMap();
        const existing = sessions[meta.clientSessionId] || {};
        const nowIso = new Date().toISOString();
        const merged = {
          clientSessionId: meta.clientSessionId,
          meetingKey: meta.meetingKey ?? existing.meetingKey ?? null,
          platform: meta.platform ?? existing.platform ?? 'chrome_extension',
          projectId: meta.projectId !== undefined ? meta.projectId : (existing.projectId ?? null),
          projectName: meta.projectName ?? existing.projectName ?? 'Client Project',
          meetingTitle: meta.meetingTitle ?? existing.meetingTitle ?? 'Live Client Meeting',
          meetingDate: meta.meetingDate ?? existing.meetingDate ?? nowIso.slice(0, 10),
          consentConfirmed: Boolean(meta.consentConfirmed ?? existing.consentConfirmed),
          backendMeetingId: meta.backendMeetingId ?? existing.backendMeetingId ?? null,
          lifecycleState: meta.lifecycleState ?? existing.lifecycleState ?? MEETING_STATES.DETECTED,
          captureStatus: meta.captureStatus ?? existing.captureStatus ?? 'idle',
          pendingCount: existing.pendingCount ?? 0,
          syncedCount: meta.syncedCount ?? existing.syncedCount ?? 0,
          retryCount: meta.retryCount ?? existing.retryCount ?? 0,
          nextRetryAt: meta.nextRetryAt !== undefined ? meta.nextRetryAt : (existing.nextRetryAt ?? 0),
          lastSyncedAt: meta.lastSyncedAt ?? existing.lastSyncedAt ?? null,
          lastError: meta.lastError !== undefined ? meta.lastError : (existing.lastError ?? null),
          createdAt: existing.createdAt ?? nowIso,
          updatedAt: nowIso,
        };
        sessions[meta.clientSessionId] = merged;
        await writeSessionsMap(sessions);
        return merged;
      });
    }

    async function getSession(clientSessionId) {
      const sessions = await readSessionsMap();
      return sessions[clientSessionId] || null;
    }

    async function listSessions() {
      const sessions = await readSessionsMap();
      return Object.values(sessions).sort(
        (a, b) => new Date(b.updatedAt || 0).getTime() - new Date(a.updatedAt || 0).getTime()
      );
    }

    async function enqueueCaption(caption) {
      if (!caption || !caption.clientSessionId || !caption.captionId) return null;
      return serialized(async () => {
        const queue = await readQueue(caption.clientSessionId);
        const idx = queue.findIndex((item) => item.captionId === caption.captionId);
        const record = {
          captionId: caption.captionId,
          clientSessionId: caption.clientSessionId,
          platform: caption.platform,
          speakerId: caption.speakerId ?? null,
          speakerName: caption.speakerName ?? null,
          text: caption.text,
          timestamp: caption.timestamp ?? null,
          capturedAt: caption.capturedAt ?? new Date().toISOString(),
          sequenceNumber: Number(caption.sequenceNumber || 1),
          captureStatus: caption.captureStatus === 'interim' ? 'interim' : 'final',
          sourceMetadata: caption.sourceMetadata || {},
          updatedAt: Date.now(),
        };

        if (idx >= 0) {
          queue[idx] = record;
        } else {
          queue.push(record);
        }

        // Enforce bounded storage per meeting
        while (queue.length > SYNC_CONFIG.MAX_BUFFER_ITEMS_PER_MEETING) {
          queue.shift();
        }

        await writeQueue(caption.clientSessionId, queue);

        const sessions = await readSessionsMap();
        if (sessions[caption.clientSessionId]) {
          sessions[caption.clientSessionId].pendingCount = queue.filter(
            (q) => q.captureStatus === 'final'
          ).length;
          sessions[caption.clientSessionId].updatedAt = new Date().toISOString();
          await writeSessionsMap(sessions);
        }

        return {
          queueLength: queue.length,
          pendingFinalCount: queue.filter((q) => q.captureStatus === 'final').length,
        };
      });
    }

    async function getPendingBatch(clientSessionId, limit = SYNC_CONFIG.BATCH_SIZE, includeInterim = false) {
      const queue = await readQueue(clientSessionId);
      const eligible = includeInterim
        ? queue
        : queue.filter((item) => item.captureStatus === 'final');
      eligible.sort((a, b) => a.sequenceNumber - b.sequenceNumber);
      return eligible.slice(0, limit);
    }

    async function getAllPendingCount(clientSessionId) {
      const queue = await readQueue(clientSessionId);
      return queue.length;
    }

    /**
     * Remove ONLY captions explicitly acknowledged by the backend (accepted or alreadyExisting).
     * Never drops captions that failed or were unacknowledged.
     */
    async function acknowledgeCaptions(clientSessionId, ackedIds, rejectedIds = []) {
      const ackSet = new Set(ackedIds || []);
      const rejectSet = new Set(rejectedIds || []);
      return serialized(async () => {
        const queue = await readQueue(clientSessionId);
        const remaining = queue.filter(
          (item) => !ackSet.has(item.captionId) && !rejectSet.has(item.captionId)
        );
        const removedAckCount = queue.filter((item) => ackSet.has(item.captionId)).length;
        await writeQueue(clientSessionId, remaining);

        const sessions = await readSessionsMap();
        if (sessions[clientSessionId]) {
          sessions[clientSessionId].pendingCount = remaining.length;
          sessions[clientSessionId].syncedCount =
            (sessions[clientSessionId].syncedCount || 0) + removedAckCount;
          sessions[clientSessionId].updatedAt = new Date().toISOString();
          await writeSessionsMap(sessions);
        }

        return {
          removedAckCount,
          remainingCount: remaining.length,
        };
      });
    }

    /**
     * Promote any remaining interim items in the queue to 'final' (used on stop/end/unload)
     * so they can be flushed reliably.
     */
    async function finalizeBufferedItems(clientSessionId) {
      return serialized(async () => {
        const queue = await readQueue(clientSessionId);
        let changed = false;
        for (const item of queue) {
          if (item.captureStatus !== 'final') {
            item.captureStatus = 'final';
            changed = true;
          }
        }
        if (changed) {
          await writeQueue(clientSessionId, queue);
        }
        const sessions = await readSessionsMap();
        if (sessions[clientSessionId]) {
          sessions[clientSessionId].pendingCount = queue.length;
          await writeSessionsMap(sessions);
        }
        return queue.length;
      });
    }

    async function deleteSessionBuffer(clientSessionId) {
      return serialized(async () => {
        await storage.remove([bufferKey(clientSessionId)]);
        const sessions = await readSessionsMap();
        delete sessions[clientSessionId];
        await writeSessionsMap(sessions);
      });
    }

    async function cleanupExpiredSessions(now = Date.now()) {
      return serialized(async () => {
        const sessions = await readSessionsMap();
        const entries = Object.values(sessions);
        const toDelete = [];

        for (const sess of entries) {
          const updatedMs = new Date(sess.updatedAt || sess.createdAt || 0).getTime();
          const isFinished =
            sess.lifecycleState === MEETING_STATES.COMPLETED ||
            sess.lifecycleState === MEETING_STATES.FAILED;
          if (
            isFinished &&
            (sess.pendingCount || 0) === 0 &&
            now - updatedMs > SYNC_CONFIG.COMPLETED_RETENTION_MS
          ) {
            toDelete.push(sess.clientSessionId);
          }
        }

        // Enforce MAX_TOTAL_SESSIONS on oldest fully-synced entries
        const remainingEntries = entries
          .filter((s) => !toDelete.includes(s.clientSessionId))
          .sort(
            (a, b) =>
              new Date(b.updatedAt || 0).getTime() -
              new Date(a.updatedAt || 0).getTime()
          );

        while (remainingEntries.length > SYNC_CONFIG.MAX_TOTAL_SESSIONS) {
          const oldest = remainingEntries.pop();
          if (oldest && (oldest.pendingCount || 0) === 0) {
            toDelete.push(oldest.clientSessionId);
          } else {
            break;
          }
        }

        if (toDelete.length > 0) {
          for (const sid of toDelete) {
            delete sessions[sid];
            await storage.remove([bufferKey(sid)]);
          }
          await writeSessionsMap(sessions);
        }

        return toDelete.length;
      });
    }

    return {
      upsertSession,
      getSession,
      listSessions,
      enqueueCaption,
      getPendingBatch,
      getAllPendingCount,
      acknowledgeCaptions,
      finalizeBufferedItems,
      deleteSessionBuffer,
      cleanupExpiredSessions,
    };
  }

  ns.transcriptBuffer = {
    createTranscriptBuffer,
  };
})(typeof globalThis !== 'undefined' ? globalThis : self);
