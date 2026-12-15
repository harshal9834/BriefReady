// BriefReady Meeting Companion — Side Panel Controller (Phase 2)
// Security guarantees:
// - Never stores GROQ_API_KEY or JWT_SECRET in the extension.
// - Short-lived session Bearer token is held in chrome.storage.session (memory-only, cleared on browser exit).
// - All dynamic UI elements are built with createElement + textContent (zero innerHTML).

(() => {
  const { STORAGE_KEYS } = window.BriefReadyExt.constants;
  const { isTokenExpired, shouldRefreshToken } = window.BriefReadyExt.syncManager;

  const serverUrlInput = document.getElementById('server-url');
  const sessionTokenInput = document.getElementById('session-token');
  const connectBtn = document.getElementById('connect-btn');
  const disconnectBtn = document.getElementById('disconnect-btn');
  const connectStatus = document.getElementById('connect-status');
  const platformLabel = document.getElementById('platform-label');

  const projectSelect = document.getElementById('project-select');
  const projectChecklist = document.getElementById('project-checklist');
  const checklistItems = document.getElementById('checklist-items');

  const projectNameInput = document.getElementById('project-name');
  const meetingTitleInput = document.getElementById('meeting-title');
  const consentCheckbox = document.getElementById('consent-checkbox');
  const toggleCaptureBtn = document.getElementById('toggle-capture-btn');
  const pauseCaptureBtn = document.getElementById('pause-capture-btn');
  const clearTranscriptBtn = document.getElementById('clear-transcript-btn');
  const captureStatus = document.getElementById('capture-status');
  const syncStateBadge = document.getElementById('sync-state-badge');
  const pendingCountLabel = document.getElementById('pending-count-label');
  const retrySyncBtn = document.getElementById('retry-sync-btn');
  const syncErrorText = document.getElementById('sync-error-text');
  const transcriptTextarea = document.getElementById('transcript-text');
  const wordCountEl = document.getElementById('word-count');
  const sendBtn = document.getElementById('send-btn');
  const sendStatus = document.getElementById('send-status');

  const resultSection = document.getElementById('result-section');
  const openDashboardLink = document.getElementById('open-dashboard-link');
  const resultMetrics = document.getElementById('result-metrics');
  const resultReadiness = document.getElementById('result-readiness');
  const resultQuestionsWrap = document.getElementById('result-questions-wrap');
  const resultQuestions = document.getElementById('result-questions');

  let projectsCache = [];
  let isCapturing = false;
  let isPaused = false;
  let detectedPlatform = 'chrome_extension';
  let activeClientSessionId = null;
  let activeMeetingKey = null;
  let hasReceivedCaption = false;
  let userEditedTranscriptManually = false;

  const turnEntries = new Map(); // captionId -> { captionId, timestamp, speakerName, text, isFinal }
  const archivedTurnIds = new Set();
  let manualPrefix = '';
  let lastRenderedAutoBlock = '';
  let renderScheduled = false;

  function setStatus(el, text, tone) {
    el.textContent = text;
    el.className = 'status-text' + (tone ? ` ${tone}` : '');
  }

  function normalizeBaseUrl(raw) {
    const trimmed = (raw || '').trim().replace(/\/+$/, '');
    if (!trimmed) return null;
    try {
      const parsed = new URL(trimmed);
      if (
        parsed.protocol !== 'https:' &&
        parsed.hostname !== 'localhost' &&
        parsed.hostname !== '127.0.0.1'
      ) {
        return null;
      }
      return parsed.origin;
    } catch {
      return null;
    }
  }

  function updateWordCount() {
    const text = transcriptTextarea.value.trim();
    const count = text ? text.split(/\s+/).filter(Boolean).length : 0;
    wordCountEl.textContent = `${count} words`;
  }

  function formatPlatformName(platform) {
    if (platform === 'google_meet') return 'Google Meet';
    if (platform === 'zoom') return 'Zoom Web';
    if (platform === 'microsoft_teams') return 'Teams Web';
    return 'Manual / Any Call';
  }

  function updateSyncBadge(
    syncState,
    pendingCount = 0,
    errorMsg = null,
    lastSyncedAt = null,
    syncedCount = null
  ) {
    pendingCountLabel.textContent =
      syncedCount !== null && syncedCount > 0
        ? `${syncedCount} synced · ${pendingCount} pending`
        : `${pendingCount} pending`;

    const stateLabels = {
      idle: { text: 'Idle', cls: 'sync-badge' },
      waiting_for_captions: { text: 'Waiting for captions', cls: 'sync-badge' },
      syncing: { text: 'Synchronizing...', cls: 'sync-badge badge-active' },
      synchronized: {
        text: lastSyncedAt
          ? `Synchronized (${new Date(lastSyncedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })})`
          : 'Transcript synchronized',
        cls: 'sync-badge badge-success',
      },
      sync_pending: { text: 'Sync pending', cls: 'sync-badge badge-warn' },
      retrying: { text: 'Network unavailable — retrying', cls: 'sync-badge badge-warn' },
      auth_required: { text: 'Waiting for authentication', cls: 'sync-badge badge-error' },
      failed: { text: 'Sync error', cls: 'sync-badge badge-error' },
      completed: { text: 'Meeting completed', cls: 'sync-badge badge-success' },
    };

    const meta = stateLabels[syncState] || stateLabels.idle;
    syncStateBadge.textContent = meta.text;
    syncStateBadge.className = meta.cls;

    if (pendingCount > 0 || syncState === 'failed' || syncState === 'retrying' || syncState === 'auth_required') {
      retrySyncBtn.classList.remove('hidden');
    } else {
      retrySyncBtn.classList.add('hidden');
    }

    if (errorMsg) {
      syncErrorText.textContent = errorMsg;
      syncErrorText.classList.remove('hidden');
    } else {
      syncErrorText.textContent = '';
      syncErrorText.classList.add('hidden');
    }
  }

  function syncManualPrefixFromUserEdit() {
    const currentVal = transcriptTextarea.value;
    if (currentVal === lastRenderedAutoBlock) return;
    userEditedTranscriptManually = true;

    if (lastRenderedAutoBlock && currentVal.endsWith(lastRenderedAutoBlock)) {
      manualPrefix = currentVal
        .slice(0, currentVal.length - lastRenderedAutoBlock.length)
        .trimEnd();
    } else {
      manualPrefix = currentVal.trimEnd();
      for (const existingKey of turnEntries.keys()) {
        archivedTurnIds.add(existingKey);
      }
      turnEntries.clear();
      lastRenderedAutoBlock = '';
    }
  }

  function renderCapturedTranscript() {
    renderScheduled = false;
    const lines = [];
    for (const entry of turnEntries.values()) {
      lines.push(
        `[${entry.timestamp || '00:00:00'}] ${entry.speakerName || 'Unknown Speaker 1'}: ${entry.text}`
      );
    }
    const autoBlock = lines.join('\n');
    lastRenderedAutoBlock = autoBlock;

    const combined = manualPrefix
      ? autoBlock
        ? `${manualPrefix}\n${autoBlock}`
        : manualPrefix
      : autoBlock;

    const nearBottom =
      transcriptTextarea.scrollHeight -
        transcriptTextarea.scrollTop -
        transcriptTextarea.clientHeight <
      36;

    transcriptTextarea.value = combined;
    if (nearBottom) {
      transcriptTextarea.scrollTop = transcriptTextarea.scrollHeight;
    }
    updateWordCount();
  }

  function scheduleTranscriptRender() {
    if (renderScheduled) return;
    renderScheduled = true;
    window.requestAnimationFrame(renderCapturedTranscript);
  }

  function setCapturingUi(active, paused, platform, captionsDisabled) {
    isCapturing = active;
    isPaused = Boolean(paused);
    if (platform) {
      detectedPlatform = platform;
      platformLabel.textContent = formatPlatformName(detectedPlatform);
    }

    if (active) {
      toggleCaptureBtn.textContent = 'Stop Capture';
      toggleCaptureBtn.classList.add('capturing');
      pauseCaptureBtn.classList.remove('hidden');
      pauseCaptureBtn.textContent = isPaused ? 'Resume' : 'Pause';

      if (isPaused) {
        setStatus(
          captureStatus,
          `Capture paused on ${formatPlatformName(detectedPlatform)}. Pending captions continue syncing.`
        );
      } else if (captionsDisabled) {
        setStatus(
          captureStatus,
          `Caption capture unavailable: turn on Closed Captions (CC) in ${formatPlatformName(detectedPlatform)}.`,
          'error'
        );
      } else if (hasReceivedCaption) {
        setStatus(
          captureStatus,
          `Capturing captions from ${formatPlatformName(detectedPlatform)}...`,
          'success'
        );
      } else {
        setStatus(
          captureStatus,
          `Waiting for captions on ${formatPlatformName(detectedPlatform)} (make sure CC is enabled)...`
        );
      }
    } else {
      toggleCaptureBtn.textContent = 'Start Live Captions';
      toggleCaptureBtn.classList.remove('capturing');
      pauseCaptureBtn.classList.add('hidden');
    }
  }

  async function apiFetch(path, options = {}) {
    const baseUrl = normalizeBaseUrl(serverUrlInput.value);
    const token = (sessionTokenInput.value || '').trim();
    if (!baseUrl) {
      throw new Error(
        'Enter a valid HTTPS BriefReady Server URL (or http://localhost:3000).'
      );
    }
    if (!token) {
      throw new Error('Paste your BriefReady Session Bearer Token first.');
    }

    let res;
    try {
      res = await fetch(`${baseUrl}${path}`, {
        ...options,
        headers: {
          Authorization: `Bearer ${token}`,
          Accept: 'application/json',
          ...(options.body ? { 'Content-Type': 'application/json' } : {}),
          ...(options.headers || {}),
        },
      });
    } catch {
      throw new Error(
        `Network unavailable: unable to reach BriefReady backend at ${baseUrl}.`
      );
    }

    let data = null;
    try {
      data = await res.json();
    } catch {
      // ignore non-JSON body
    }

    if (!res.ok) {
      if (res.status === 401 || res.status === 403) {
        throw new Error(
          (data && typeof data.error === 'string' && data.error) ||
            'Authentication failed or session token expired. Generate a fresh 1-hour token in BriefReady.'
        );
      }
      const msg =
        (data && typeof data.error === 'string' && data.error) ||
        `BriefReady API returned ${res.status}.`;
      throw new Error(msg);
    }

    return data;
  }

  function renderProjectOptions(projects) {
    projectSelect.textContent = '';
    const standaloneOpt = document.createElement('option');
    standaloneOpt.value = '';
    standaloneOpt.textContent = 'Standalone meeting (no project linked)';
    projectSelect.appendChild(standaloneOpt);

    for (const p of projects) {
      const opt = document.createElement('option');
      opt.value = String(p.id);
      opt.textContent = `${p.title} (${p.unclearCount} unclear · ${p.missingCount} missing)`;
      projectSelect.appendChild(opt);
    }
  }

  async function loadProjectChecklist(projectId) {
    checklistItems.textContent = '';
    if (!projectId) {
      projectChecklist.classList.add('hidden');
      return;
    }

    try {
      const data = await apiFetch(`/api/projects/${projectId}`);
      const project = data && data.project;
      if (!project) return;

      const items = [];
      for (const req of project.requirements || []) {
        if (req.status === 'unclear' || req.status === 'missing') {
          items.push(`[${req.status.toUpperCase()}] ${req.title}`);
        }
      }
      for (const q of project.clarifications || []) {
        if (!q.isResolved) {
          items.push(`[ASK · ${q.priority.toUpperCase()}] ${q.question}`);
        }
      }

      if (items.length === 0) {
        projectChecklist.classList.add('hidden');
        return;
      }

      for (const line of items.slice(0, 8)) {
        const li = document.createElement('li');
        li.textContent = line;
        checklistItems.appendChild(li);
      }
      projectChecklist.classList.remove('hidden');
    } catch {
      projectChecklist.classList.add('hidden');
    }
  }

  function buildCurrentSessionMeta() {
    const projectId = projectSelect.value ? Number(projectSelect.value) : null;
    return {
      clientSessionId: activeClientSessionId,
      meetingKey: activeMeetingKey,
      platform: detectedPlatform,
      projectId,
      projectName: projectNameInput.value.trim() || 'Client Project',
      meetingTitle: meetingTitleInput.value.trim() || 'Live Client Meeting',
      meetingDate: new Date().toISOString().slice(0, 10),
      consentConfirmed: Boolean(consentCheckbox.checked),
    };
  }

  async function connectAndLoadProjects() {
    const baseUrl = normalizeBaseUrl(serverUrlInput.value);
    const token = (sessionTokenInput.value || '').trim();
    if (!baseUrl) {
      setStatus(
        connectStatus,
        'Enter a valid HTTPS BriefReady Server URL (or http://localhost:3000).',
        'error'
      );
      return;
    }
    if (!token) {
      setStatus(connectStatus, 'Paste your BriefReady Session Token.', 'error');
      return;
    }
    if (isTokenExpired(token)) {
      setStatus(
        connectStatus,
        'This Session Token has already expired. Generate a fresh token in BriefReady.',
        'error'
      );
      return;
    }

    connectBtn.disabled = true;
    setStatus(connectStatus, 'Connecting to BriefReady...');

    try {
      await chrome.storage.local.set({ [STORAGE_KEYS.SERVER_URL]: baseUrl });
      if (chrome.storage.session) {
        await chrome.storage.session.set({ [STORAGE_KEYS.SESSION_TOKEN]: token });
      }

      let activeToken = token;
      if (shouldRefreshToken(token)) {
        try {
          const refreshed = await apiFetch('/api/auth/token', { method: 'POST' });
          if (refreshed?.token) {
            activeToken = refreshed.token;
            sessionTokenInput.value = activeToken;
            if (chrome.storage.session) {
              await chrome.storage.session.set({ [STORAGE_KEYS.SESSION_TOKEN]: activeToken });
            }
          }
        } catch {
          // Proceed with current still-valid token
        }
      }

      const data = await apiFetch('/api/projects');
      projectsCache = (data && data.projects) || [];
      renderProjectOptions(projectsCache);
      disconnectBtn.classList.remove('hidden');
      setStatus(
        connectStatus,
        `Connected. Loaded ${projectsCache.length} BriefReady project(s).`,
        'success'
      );

      // Resume any pending buffered sync after reconnection/reauthentication
      chrome.runtime.sendMessage(
        {
          type: 'RETRY_SYNC',
          clientSessionId: activeClientSessionId || undefined,
          finalizeRemaining: false,
        },
        () => {
          refreshSyncStatus();
        }
      );
    } catch (err) {
      setStatus(
        connectStatus,
        err instanceof Error ? err.message : 'Unable to connect to BriefReady.',
        'error'
      );
    } finally {
      connectBtn.disabled = false;
    }
  }

  function renderAnalysisSummary(meeting, baseUrl) {
    resultMetrics.textContent = '';
    resultQuestions.textContent = '';
    openDashboardLink.href = `${baseUrl}/workspace?view=meetings&meetingId=${meeting.id}`;

    const reqs = meeting.requirements || [];
    const confirmed = reqs.filter((r) => r.classification === 'confirmed').length;
    const conflicts = reqs.filter((r) => r.classification === 'conflicting').length;
    const gaps = (meeting.gaps || []).length;
    const pendingQ = (meeting.questions || []).filter(
      (q) => q.status === 'pending'
    ).length;

    const metricDefs = [
      { label: 'Confirmed', value: confirmed, cls: 'metric-green' },
      { label: 'Conflicts', value: conflicts, cls: 'metric-red' },
      { label: 'Gaps', value: gaps, cls: 'metric-purple' },
      { label: 'Questions', value: pendingQ, cls: 'metric-amber' },
    ];

    for (const m of metricDefs) {
      const cell = document.createElement('div');
      cell.className = 'metric-cell';
      const lbl = document.createElement('span');
      lbl.className = 'metric-label';
      lbl.textContent = m.label;
      const val = document.createElement('span');
      val.className = `metric-value ${m.cls}`;
      val.textContent = String(m.value);
      cell.appendChild(lbl);
      cell.appendChild(val);
      resultMetrics.appendChild(cell);
    }

    if (meeting.analysis) {
      const label =
        meeting.analysis.readinessStatus === 'ready_for_planning'
          ? 'Ready for planning'
          : meeting.analysis.readinessStatus === 'critical_decisions_pending'
            ? 'Critical decisions pending'
            : 'Needs clarification';
      resultReadiness.textContent = `${label}: ${meeting.analysis.readinessReason}`;
    } else {
      resultReadiness.textContent =
        'Transcript saved in BriefReady. Open the dashboard to run or review Groq analysis.';
    }

    const questions = (meeting.questions || []).slice(0, 5);
    if (questions.length > 0) {
      for (const q of questions) {
        const li = document.createElement('li');
        li.textContent = `[${String(q.priority || 'important').toUpperCase()}] ${q.question}`;
        resultQuestions.appendChild(li);
      }
      resultQuestionsWrap.classList.remove('hidden');
    } else {
      resultQuestionsWrap.classList.add('hidden');
    }

    resultSection.classList.remove('hidden');
  }

  function refreshSyncStatus() {
    chrome.runtime.sendMessage(
      { type: 'GET_SYNC_STATUS', clientSessionId: activeClientSessionId },
      (reply) => {
        if (chrome.runtime.lastError || !reply?.ok) return;
        if (reply.authPaused) {
          updateSyncBadge('auth_required', reply.session?.pendingCount || 0, reply.session?.lastError);
          return;
        }
        if (reply.session) {
          const s = reply.session;
          const badgeKey =
            s.lifecycleState === 'completed' && s.pendingCount === 0
              ? 'completed'
              : s.lifecycleState === 'failed'
                ? 'failed'
                : s.pendingCount > 0 && s.lastError
                  ? 'retrying'
                  : s.pendingCount > 0
                    ? 'sync_pending'
                    : s.lastSyncedAt
                      ? 'synchronized'
                      : 'idle';
          updateSyncBadge(
            badgeKey,
            s.pendingCount || 0,
            s.lastError || null,
            s.lastSyncedAt,
            s.syncedCount ?? 0
          );
        }
      }
    );
  }

  function refreshActiveTabStatus() {
    chrome.runtime.sendMessage({ type: 'GET_TAB_STATUS' }, (reply) => {
      if (chrome.runtime.lastError) {
        platformLabel.textContent = 'Extension Reconnecting';
        return;
      }
      if (reply && reply.ok && reply.platform && reply.supported !== false) {
        detectedPlatform = reply.platform;
        activeClientSessionId = reply.clientSessionId || activeClientSessionId;
        activeMeetingKey = reply.meetingKey || activeMeetingKey;
        platformLabel.textContent = reply.platformLabel || formatPlatformName(detectedPlatform);
        if (!meetingTitleInput.value && reply.title) {
          meetingTitleInput.value = String(reply.title).slice(0, 120);
        }
        setCapturingUi(
          Boolean(reply.isCapturing),
          Boolean(reply.isPaused),
          reply.platform,
          Boolean(reply.captionsDisabled)
        );
        if (!reply.isCapturing && reply.ended) {
          updateSyncBadge('completed', 0);
        }
      } else {
        platformLabel.textContent = 'Manual Notes Mode';
        if (isCapturing) {
          setCapturingUi(false, false);
          setStatus(
            captureStatus,
            'Switched tab. Background capture continues only if your meeting tab remains open.'
          );
        }
      }
      refreshSyncStatus();
    });
  }

  // Event listeners
  connectBtn.addEventListener('click', connectAndLoadProjects);

  disconnectBtn.addEventListener('click', async () => {
    sessionTokenInput.value = '';
    if (chrome.storage.session) {
      await chrome.storage.session.remove(STORAGE_KEYS.SESSION_TOKEN);
    }
    disconnectBtn.classList.add('hidden');
    setStatus(connectStatus, 'Session token cleared from memory.');
  });

  projectSelect.addEventListener('change', () => {
    const val = projectSelect.value;
    const found = projectsCache.find((p) => String(p.id) === val);
    if (found) {
      projectNameInput.value = found.title;
      loadProjectChecklist(found.id);
    } else {
      projectChecklist.classList.add('hidden');
    }
    if (activeClientSessionId) {
      chrome.runtime.sendMessage({
        type: 'UPDATE_SESSION_META',
        payload: buildCurrentSessionMeta(),
      });
    }
  });

  transcriptTextarea.addEventListener('input', () => {
    syncManualPrefixFromUserEdit();
    updateWordCount();
  });

  clearTranscriptBtn.addEventListener('click', () => {
    manualPrefix = '';
    lastRenderedAutoBlock = '';
    userEditedTranscriptManually = false;
    turnEntries.clear();
    archivedTurnIds.clear();
    hasReceivedCaption = false;
    transcriptTextarea.value = '';
    updateWordCount();
    if (activeClientSessionId) {
      chrome.runtime.sendMessage({
        type: 'DELETE_SESSION_BUFFER',
        clientSessionId: activeClientSessionId,
      });
    }
    updateSyncBadge('idle', 0);
  });

  toggleCaptureBtn.addEventListener('click', () => {
    if (!isCapturing) {
      if (!consentCheckbox.checked) {
        setStatus(
          captureStatus,
          'Check the participant consent box before starting live caption capture.',
          'error'
        );
        return;
      }

      hasReceivedCaption = false;
      userEditedTranscriptManually = false;
      manualPrefix = transcriptTextarea.value.trimEnd();
      turnEntries.clear();
      lastRenderedAutoBlock = '';

      chrome.runtime.sendMessage(
        {
          type: 'START_CAPTURE',
          consentConfirmed: true,
          clientSessionId: activeClientSessionId,
          sessionMeta: buildCurrentSessionMeta(),
        },
        (reply) => {
          if (chrome.runtime.lastError || !reply || !reply.ok) {
            setCapturingUi(false, false);
            setStatus(
              captureStatus,
              (reply && reply.error) ||
                'Could not connect to captions on this tab. Join the meeting or enter notes manually below.',
              'error'
            );
            return;
          }
          activeClientSessionId = reply.clientSessionId || activeClientSessionId;
          activeMeetingKey = reply.meetingKey || activeMeetingKey;
          setCapturingUi(true, false, reply.platform, Boolean(reply.captionsDisabled));
        }
      );
    } else {
      chrome.runtime.sendMessage({ type: 'STOP_CAPTURE' }, () => {
        setCapturingUi(false, false);
        setStatus(
          captureStatus,
          hasReceivedCaption
            ? 'Live caption capture stopped. Pending captions are syncing automatically.'
            : 'Live caption capture stopped (no captions were received).'
        );
        refreshSyncStatus();
      });
    }
  });

  pauseCaptureBtn.addEventListener('click', () => {
    if (!isCapturing) return;
    if (!isPaused) {
      chrome.runtime.sendMessage(
        { type: 'PAUSE_CAPTURE', clientSessionId: activeClientSessionId },
        (reply) => {
          if (reply?.ok) {
            setCapturingUi(true, true, reply.platform, false);
          }
        }
      );
    } else {
      chrome.runtime.sendMessage(
        { type: 'RESUME_CAPTURE', clientSessionId: activeClientSessionId },
        (reply) => {
          if (reply?.ok) {
            setCapturingUi(true, false, reply.platform, false);
          }
        }
      );
    }
  });

  retrySyncBtn.addEventListener('click', () => {
    updateSyncBadge('syncing');
    chrome.runtime.sendMessage(
      {
        type: 'RETRY_SYNC',
        clientSessionId: activeClientSessionId,
        finalizeRemaining: !isCapturing,
      },
      () => {
        refreshSyncStatus();
      }
    );
  });

  sendBtn.addEventListener('click', async () => {
    const baseUrl = normalizeBaseUrl(serverUrlInput.value);
    const projectName = projectNameInput.value.trim() || 'Client Project';
    const meetingTitle = meetingTitleInput.value.trim() || 'Live Client Meeting';
    const transcriptText = transcriptTextarea.value.trim();

    if (!consentCheckbox.checked) {
      setStatus(
        sendStatus,
        'Participant consent confirmation is required before sending.',
        'error'
      );
      return;
    }
    if (transcriptText.length < 30) {
      setStatus(
        sendStatus,
        'Capture or enter at least 30 characters of meeting notes before analyzing.',
        'error'
      );
      return;
    }

    sendBtn.disabled = true;
    setStatus(sendStatus, 'Synchronizing transcript & running Groq analysis...');

    try {
      // If we have an active live-capture session (and user didn't overwrite everything manually),
      // flush buffered captions + complete + analyze the existing live meeting record idempotently.
      if (activeClientSessionId && hasReceivedCaption && !userEditedTranscriptManually) {
        if (isCapturing) {
          await new Promise((resolve) =>
            chrome.runtime.sendMessage({ type: 'STOP_CAPTURE' }, resolve)
          );
          setCapturingUi(false, false);
        }

        const res = await new Promise((resolve) => {
          chrome.runtime.sendMessage(
            {
              type: 'COMPLETE_AND_ANALYZE',
              payload: {
                clientSessionId: activeClientSessionId,
                sessionMeta: buildCurrentSessionMeta(),
                autoAnalyze: true,
              },
            },
            resolve
          );
        });

        if (res && res.ok && res.meeting) {
          updateSyncBadge('completed', 0, null, new Date().toISOString());
          if (res.analyzed) {
            setStatus(sendStatus, 'Meeting transcript synchronized and analyzed in BriefReady.', 'success');
          } else if (res.analysisError) {
            setStatus(sendStatus, `Transcript saved in BriefReady (${res.analysisError})`, 'error');
          } else {
            setStatus(sendStatus, 'Transcript saved in BriefReady.', 'success');
          }
          if (baseUrl) {
            renderAnalysisSummary(res.meeting, baseUrl);
          }
          return;
        }
        if (res && res.error) {
          throw new Error(res.error);
        }
      }

      // Manual notes fallback / direct ingest
      const today = new Date().toISOString().slice(0, 10);
      const selectedProjectId = projectSelect.value
        ? Number(projectSelect.value)
        : null;

      const data = await apiFetch('/api/meetings/ingest', {
        method: 'POST',
        body: JSON.stringify({
          projectName,
          meetingTitle,
          meetingDate: today,
          projectId: selectedProjectId,
          sourceType:
            detectedPlatform === 'google_meet' ||
            detectedPlatform === 'zoom' ||
            detectedPlatform === 'microsoft_teams'
              ? detectedPlatform
              : 'chrome_extension',
          fileType: 'live_capture',
          transcriptText,
          consentConfirmed: true,
          autoAnalyze: true,
        }),
      });

      if (data.analyzed) {
        setStatus(sendStatus, 'Transcript saved and analyzed in BriefReady.', 'success');
      } else if (data.analysisError) {
        setStatus(sendStatus, `Transcript saved in BriefReady (${data.analysisError})`, 'error');
      } else {
        setStatus(sendStatus, 'Transcript saved in BriefReady.', 'success');
      }

      if (data.meeting && baseUrl) {
        renderAnalysisSummary(data.meeting, baseUrl);
      }
    } catch (err) {
      setStatus(
        sendStatus,
        err instanceof Error ? err.message : 'Unable to send transcript.',
        'error'
      );
    } finally {
      sendBtn.disabled = false;
    }
  });

  // Listen for relayed caption updates, diagnostics, sync updates, and tab switches
  chrome.runtime.onMessage.addListener((message) => {
    if (!message || typeof message.type !== 'string') return;

    if (message.type === 'CAPTION_UPDATE' && message.payload) {
      const { captionId, turnId, platform, speakerName, speaker, timestamp, text, isFinal } =
        message.payload;
      if (!text) return;

      hasReceivedCaption = true;
      if (platform) {
        detectedPlatform = platform;
        platformLabel.textContent = formatPlatformName(detectedPlatform);
      }

      const key = captionId || turnId || `fallback-${timestamp}-${speakerName || speaker}`;
      if (archivedTurnIds.has(key)) {
        return;
      }
      const existing = turnEntries.get(key);
      turnEntries.set(key, {
        captionId: key,
        timestamp: existing?.timestamp || timestamp || '00:00:00',
        speakerName: speakerName || speaker || existing?.speakerName || 'Unknown Speaker 1',
        text,
        isFinal: Boolean(isFinal),
      });

      scheduleTranscriptRender();
      if (isCapturing && !isPaused) {
        setStatus(
          captureStatus,
          `Capturing captions from ${formatPlatformName(detectedPlatform)}...`,
          'success'
        );
      }
      if (message.bufferStats) {
        updateSyncBadge('sync_pending', message.bufferStats.pendingFinalCount || 0);
      }
      return;
    }

    if (message.type === 'CAPTURE_DIAGNOSTIC' && message.payload) {
      if (isCapturing && !hasReceivedCaption && message.payload.message) {
        const tone = message.payload.code === 'CAPTIONS_DISABLED' ? 'error' : undefined;
        setStatus(captureStatus, message.payload.message, tone);
      }
      return;
    }

    if (message.type === 'SYNC_STATUS_UPDATE' && message.payload) {
      const p = message.payload;
      if (!activeClientSessionId || p.clientSessionId === activeClientSessionId) {
        updateSyncBadge(p.syncState, p.pendingCount ?? 0, p.error || null, p.lastSyncedAt || null);
      }
      return;
    }

    if (message.type === 'TOKEN_REFRESHED' && chrome.storage.session) {
      chrome.storage.session.get([STORAGE_KEYS.SESSION_TOKEN]).then((sess) => {
        if (sess?.[STORAGE_KEYS.SESSION_TOKEN]) {
          sessionTokenInput.value = sess[STORAGE_KEYS.SESSION_TOKEN];
          setStatus(connectStatus, 'Session token automatically refreshed.', 'success');
        }
      });
      return;
    }

    if (message.type === 'MEETING_ENDED') {
      setCapturingUi(false, false);
      setStatus(
        captureStatus,
        'Meeting ended. Buffered captions synchronized to BriefReady.',
        'success'
      );
      refreshSyncStatus();
      return;
    }

    if (message.type === 'PAGE_STATE_UPDATE' && message.payload) {
      if (message.payload.clientSessionId) {
        activeClientSessionId = message.payload.clientSessionId;
        activeMeetingKey = message.payload.meetingKey;
      }
      refreshActiveTabStatus();
      return;
    }

    if (message.type === 'TAB_CHANGED') {
      refreshActiveTabStatus();
    }
  });

  async function init() {
    try {
      const stored = await chrome.storage.local.get([STORAGE_KEYS.SERVER_URL]);
      if (stored[STORAGE_KEYS.SERVER_URL]) {
        serverUrlInput.value = stored[STORAGE_KEYS.SERVER_URL];
      }
      if (chrome.storage.session) {
        const sess = await chrome.storage.session.get([STORAGE_KEYS.SESSION_TOKEN]);
        if (sess[STORAGE_KEYS.SESSION_TOKEN]) {
          sessionTokenInput.value = sess[STORAGE_KEYS.SESSION_TOKEN];
          disconnectBtn.classList.remove('hidden');
          connectAndLoadProjects();
        }
      }
    } catch {
      // ignore storage errors
    }

    refreshActiveTabStatus();
  }

  init();
})();
