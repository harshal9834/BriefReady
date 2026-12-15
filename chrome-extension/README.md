# BriefReady Meeting Companion (Chrome Extension — Manifest V3)

Connect your Google Meet, Zoom Web, or Microsoft Teams Web client calls directly to **BriefReady Meeting Intelligence** with consent-gated live caption capture, offline buffering, and incremental synchronization.

---

## 1. Installation & Loading Unpacked in Chrome

1. Open `chrome://extensions` in Google Chrome (or Chromium-based browsers supporting MV3 `sidePanel`).
2. Enable **Developer mode** (top-right toggle).
3. Click **Load unpacked** and select the `chrome-extension/` folder in this repository.
4. Pin **BriefReady Meeting Companion** to your Chrome toolbar.

---

## 2. Supported Meeting Platforms & Required Caption Settings

| Platform | URL Host | Required Settings | Support Status |
|---|---|---|---|
| **Google Meet** | `https://meet.google.com/*` | Turn on **Closed Captions (CC)** inside the active call (`[aria-label*="Caption"]` / `[role="region"]`). | DOM adapter implemented & verified against fixtures; requires live Meet UI verification on account. |
| **Zoom Web Client** | `https://*.zoom.us/*` | Host must enable **Automated Captions / Live Transcription** and user must click **Show Captions** in Zoom Web (`/wc/` or `/j/`). | DOM adapter implemented & verified against fixtures; unavailable if host disables captions or Zoom renders canvas-only. |
| **Microsoft Teams Web** | `https://teams.microsoft.com/*`, `https://teams.live.com/*` | Tenant policy must allow **Live Captions** and user must enable **Turn on live captions** inside an active call. | DOM adapter implemented & verified against fixtures; unavailable if disabled by tenant policy. |
| **Manual / Other Calls** | Any tab | No browser caption requirement—type or paste notes directly in the Side Panel, or upload `.txt`/`.docx`/`.pdf` in BriefReady. | Fully supported. |

> **Important Honesty Note:** Browser DOM caption capture depends on platform UI controls, host/tenant permissions, and user-enabled Closed Captions (CC). BriefReady **never** bypasses platform permissions, **never** records microphone/system audio silently, and **never** uses undocumented private endpoints.

---

## 3. Permissions Explained

- `sidePanel`: Renders the BriefReady companion UI beside your meeting tab.
- `activeTab` & `scripting`: Inspects the active meeting tab and injects the modular caption scripts if the tab was open before the extension loaded.
- `storage`: Stores `briefreadyServerUrl` and isolated per-meeting pending caption buffers in `chrome.storage.local`, and keeps the short-lived Bearer JWT in `chrome.storage.session` (cleared when the browser closes).
- `alarms`: Periodically flushes buffered captions and runs exponential-backoff retries when the MV3 service worker wakes up.
- `host_permissions`: Restricted strictly to `meet.google.com`, `*.zoom.us`, `teams.microsoft.com`, `teams.live.com`, and BriefReady backend origins (`*.run.app`, `*.onrender.com`, `localhost:3000`, `127.0.0.1:3000`).

---

## 4. Connecting & Authentication Behavior

1. Open BriefReady in Chrome and go to **Meeting Intelligence → Chrome Extension**.
2. Copy your **BriefReady Server URL** (`HTTPS` or `http://localhost:3000`) and click **Generate & Copy** to obtain a 1-hour Bearer JWT (`POST /api/auth/token`).
3. Paste both into the Side Panel and click **Connect & Load Projects**.
4. **Long-Meeting Reliability:** When `< 10` minutes remain on a valid token, the extension automatically calls `POST /api/auth/token` to refresh the token in `chrome.storage.session`.
5. **If a token expires** (e.g., laptop slept past 1 hour): synchronization pauses safely (`Waiting for authentication`), all captured captions remain preserved in `chrome.storage.local`, and syncing resumes automatically once you paste a fresh token and click **Connect & Load Projects**.

---

## 5. Starting, Pausing, Stopping & Syncing Capture

1. Join an active meeting (capture intentionally blocks pre-join lobbies and post-call ended screens).
2. Enable **Closed Captions (CC)** in the meeting platform.
3. Select an optional BriefReady project to view open clarification items.
4. Check the **Participant consent confirmed** box and click **Start Live Captions**.
5. Use **Pause** / **Resume** to temporarily suspend observation without losing prior captions, or **Stop Capture** to finalize active turns.
6. Finalized captions are buffered locally per `clientSessionId` and uploaded in batches (`POST /api/meetings/sessions` -> `POST /api/meetings/:meetingId/captions`). Buffered captions are removed **only** after explicit backend acknowledgement (`acceptedCaptionIds` / `alreadyExistingCaptionIds`).
7. Click **Complete & Analyze in BriefReady** when finished (`POST /api/meetings/:meetingId/complete`) to finalize the meeting and run Groq requirement/gap analysis.

---

## 6. Storage, Retention & Privacy

- `GROQ_API_KEY` and `JWT_SECRET` are **never** stored in the extension.
- Local caption queues are isolated by `clientSessionId` (`briefreadyCaptionBuffer:<sessionId>`), capped at 2,500 items per meeting, and automatically purged 24 hours after a completed meeting reaches `0` pending items.
- Clicking **Clear** in the Side Panel deletes the active session's local buffer.

---

## 7. Troubleshooting

- **"Caption capture unavailable / CC turned off"**: Enable Closed Captions (CC) in Meet/Zoom/Teams and confirm someone is speaking. If the host disabled captions, paste notes manually or upload a transcript file in BriefReady.
- **"Waiting for authentication"**: Generate a new Session Token in BriefReady → Chrome Extension and reconnect; buffered captions will resume syncing automatically.
- **"Network unavailable — retrying"**: Keep the browser open or reopen later; buffered captions stay in `chrome.storage.local` and retry with exponential backoff (2s to 60s, up to 8 attempts) or immediately when clicking **Retry Sync**.
- **Content script not responding**: Refresh the meeting tab once and reopen the Side Panel.

---

## 8. Running Tests

From the repository root:

```bash
npm test
npm run lint
npm run build
```

Extension unit, DOM-fixture, offline-buffer, auth-refresh, and 2-hour stress tests live in `src/tests/phase2Extension.test.ts`, and backend batch sync / deduplication / chunked AI tests live in `src/tests/phase2BackendAndSync.test.ts`.
