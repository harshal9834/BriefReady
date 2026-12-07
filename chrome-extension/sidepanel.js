// BriefReady Meeting Companion — Side Panel Controller
// Security guarantees:
// - Never stores GROQ_API_KEY in the extension.
// - Session Bearer token is held in chrome.storage.session (memory-only, cleared on browser exit).
// - All dynamic UI elements are built with createElement + textContent (zero innerHTML).

(() => {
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
  const clearTranscriptBtn = document.getElementById('clear-transcript-btn');
  const captureStatus = document.getElementById('capture-status');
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
  let detectedPlatform = 'chrome_extension';

  function setStatus(el, text, tone) {
    el.textContent = text;
    el.className = 'status-text' + (tone ? ` ${tone}` : '');
  }

  function normalizeBaseUrl(raw) {
    const trimmed = (raw || '').trim().replace(/\/+$/, '');
    if (!trimmed) return null;
    try {
      const parsed = new URL(trimmed);
      if (parsed.protocol !== 'https:' && parsed.hostname !== 'localhost') {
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

  async function apiFetch(path, options = {}) {
    const baseUrl = normalizeBaseUrl(serverUrlInput.value);
    const token = (sessionTokenInput.value || '').trim();
    if (!baseUrl) {
      throw new Error('Enter a valid HTTPS BriefReady Server URL (or http://localhost:3000).');
    }
    if (!token) {
      throw new Error('Paste your BriefReady Session Bearer Token first.');
    }

    const res = await fetch(`${baseUrl}${path}`, {
      ...options,
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: 'application/json',
        ...(options.body ? { 'Content-Type': 'application/json' } : {}),
        ...(options.headers || {}),
      },
    });

    let data = null;
    try {
      data = await res.json();
    } catch {
      // ignore
    }

    if (!res.ok) {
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

    connectBtn.disabled = true;
    setStatus(connectStatus, 'Connecting to BriefReady...');

    try {
      await chrome.storage.local.set({ briefreadyServerUrl: baseUrl });
      if (chrome.storage.session) {
        await chrome.storage.session.set({ briefreadySessionToken: token });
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
    openDashboardLink.href = baseUrl;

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

  // Event listeners
  connectBtn.addEventListener('click', connectAndLoadProjects);

  disconnectBtn.addEventListener('click', async () => {
    sessionTokenInput.value = '';
    if (chrome.storage.session) {
      await chrome.storage.session.remove('briefreadySessionToken');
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
  });

  transcriptTextarea.addEventListener('input', updateWordCount);

  clearTranscriptBtn.addEventListener('click', () => {
    transcriptTextarea.value = '';
    updateWordCount();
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

      chrome.runtime.sendMessage(
        { type: 'START_CAPTURE', consentConfirmed: true },
        (reply) => {
          if (!reply || !reply.ok) {
            setStatus(
              captureStatus,
              (reply && reply.error) ||
                'Could not attach to captions on this tab. You can still type or paste notes below.',
              'error'
            );
            return;
          }
          isCapturing = true;
          if (reply.platform) {
            detectedPlatform = reply.platform;
            platformLabel.textContent = formatPlatformName(detectedPlatform);
          }
          toggleCaptureBtn.textContent = 'Stop Live Captions';
          toggleCaptureBtn.classList.add('capturing');
          setStatus(
            captureStatus,
            `Capturing consented captions on ${formatPlatformName(detectedPlatform)} (keep Closed Captions turned on).`,
            'success'
          );
        }
      );
    } else {
      chrome.runtime.sendMessage({ type: 'STOP_CAPTURE' }, () => {
        isCapturing = false;
        toggleCaptureBtn.textContent = 'Start Live Captions';
        toggleCaptureBtn.classList.remove('capturing');
        setStatus(captureStatus, 'Live caption capture paused.');
      });
    }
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
    setStatus(sendStatus, 'Sending to BriefReady & running Groq analysis...');

    try {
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
        setStatus(
          sendStatus,
          'Transcript saved and analyzed in BriefReady.',
          'success'
        );
      } else if (data.analysisError) {
        setStatus(
          sendStatus,
          `Transcript saved in BriefReady (${data.analysisError})`,
          'error'
        );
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

  // Listen for live caption lines pushed by content.js
  chrome.runtime.onMessage.addListener((message) => {
    if (!message || message.type !== 'CAPTION_LINE' || !message.payload) return;
    const { speaker, timestamp, text } = message.payload;
    if (!text) return;
    const line = `[${timestamp || '00:00:00'}] ${speaker || 'Participant'}: ${text}`;
    transcriptTextarea.value = transcriptTextarea.value
      ? `${transcriptTextarea.value}\n${line}`
      : line;
    transcriptTextarea.scrollTop = transcriptTextarea.scrollHeight;
    updateWordCount();
  });

  // Hydrate saved Server URL, session token, and active tab platform on load
  async function init() {
    try {
      const stored = await chrome.storage.local.get(['briefreadyServerUrl']);
      if (stored.briefreadyServerUrl) {
        serverUrlInput.value = stored.briefreadyServerUrl;
      }
      if (chrome.storage.session) {
        const sess = await chrome.storage.session.get(['briefreadySessionToken']);
        if (sess.briefreadySessionToken) {
          sessionTokenInput.value = sess.briefreadySessionToken;
          disconnectBtn.classList.remove('hidden');
          connectAndLoadProjects();
        }
      }
    } catch {
      // ignore storage errors
    }

    chrome.runtime.sendMessage({ type: 'GET_TAB_STATUS' }, (reply) => {
      if (reply && reply.ok && reply.platform) {
        detectedPlatform = reply.platform;
        platformLabel.textContent = formatPlatformName(detectedPlatform);
        if (!meetingTitleInput.value && reply.title) {
          meetingTitleInput.value = String(reply.title).slice(0, 120);
        }
      } else {
        platformLabel.textContent = 'Manual Notes Mode';
      }
    });
  }

  init();
})();
