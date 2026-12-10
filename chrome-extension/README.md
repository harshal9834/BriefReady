# BriefReady Meeting Companion (Chrome Extension — Manifest V3)

Connect your Google Meet, Zoom Web, or Microsoft Teams Web client calls directly to **BriefReady Meeting Intelligence**.

## Features

- **Live Project Brief Checklist**: Displays open unclear/missing requirements and unresolved client clarification questions from your selected BriefReady project right beside your call.
- **Consent-Gated Live Caption Capture**: Captures visible Closed Captions (CC) on `meet.google.com`, `app.zoom.us`, `teams.microsoft.com`, and `teams.live.com` **only** after you check the explicit participant consent confirmation box.
- **Manual Notes Fallback**: Paste or edit notes directly in the Side Panel for any call platform (phone, WhatsApp, Discord, Slack Huddles, etc.).
- **One-Click Analysis**: Sends the consented transcript to `POST /api/meetings/ingest` with Bearer authentication, runs Groq gap detection on the server, and displays Confirmed items, Conflicts, Gaps, and Priority Questions inside the Side Panel.

## Load Unpacked in Chrome

1. Open `chrome://extensions` in Google Chrome.
2. Enable **Developer mode** (top-right toggle).
3. Click **Load unpacked** and select this `chrome-extension/` folder.
4. Pin **BriefReady Meeting Companion** to your Chrome toolbar.

## Connect to Your BriefReady Workspace

1. Open BriefReady in Chrome, navigate to **Meeting Intelligence → Chrome Extension**.
2. Copy your **BriefReady Server URL** and generate a short-lived **Session Bearer Token**.
3. Open a meeting tab, turn on **Closed Captions (CC)**, click the BriefReady toolbar icon to open the Side Panel, and paste both values.
4. Click **Connect & Load Projects**, select your BriefReady project, confirm participant consent, and click **Start Live Captions** (or type notes).
5. Click **Send to BriefReady & Analyze** to save the transcript to PostgreSQL and generate your requirement gap report.

## Security & Privacy Notes

- `GROQ_API_KEY` is never stored in or sent to the Chrome extension; all AI calls execute strictly on the BriefReady backend.
- Your signed JWT session Bearer token is stored in `chrome.storage.session` (cleared when Chrome exits or when you click **Clear Token**).
- Backend CORS restricts cross-origin API access exclusively to verified `chrome-extension://<32-char-id>` origins using Bearer tokens (no wildcard `*`, no cookies).
