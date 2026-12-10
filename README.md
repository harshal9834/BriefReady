# BriefReady

**Turn Unclear Client Requests & Meetings into Clear, Build-Ready Project Briefs.**

BriefReady is a full-stack AI-powered project requirement intelligence platform built with React, Express, PostgreSQL (Drizzle ORM), JWT Authentication, and the Groq LLM API.

## Core Modules

1. **AI Requirement Analysis** — Separates raw client requests into **Confirmed**, **Unclear**, and **Missing** requirements with programmatic verbatim quote verification, dependency detection, and qualitative development readiness checks.
2. **Editable Project Brief** — Generates and persists a nine-section project brief in PostgreSQL with explicit `Confirmed`, `To Be Confirmed`, and `AI Suggestion` labels, clipboard export, and multi-page PDF download (`jsPDF`).
3. **Client Clarification Hub** — Prioritizes questions (`Critical`, `Important`, `Optional`) with resolution tracking, client answers, and manual requirement updates.
4. **BriefReady Meeting Intelligence** — Upload post-meeting transcripts in **TXT**, **DOCX**, or **PDF** format (up to 5 MB with participant consent) to extract:
   - **Confirmed Requirements** (strictly backed by verbatim transcript quotes, with speaker & timestamp when present)
   - **Discussed but Not Finalized** items
   - **Missing Requirements** (explicitly marked as AI suggestions, never fabricated quotes)
   - **Unclear Requirements** & **Conflicting Requirements** (flagging contradictions within the meeting or against the linked project brief)
   - **Action Items** (task, owner, deadline, and supporting quote)
   - **Requirement Gap Detection** comparing the meeting semantically against an existing BriefReady project brief
   - **Human-Approved Brief Updates** — Users explicitly review and select which confirmed scope items, unresolved decisions, or clarification questions to merge into an existing brief without ever overwriting existing entries or original client requests, recorded in `brief_update_history`.

## Meeting Integrations (Google Meet/Drive OAuth & Chrome Extension)

1. **Google Meet & Google Drive OAuth Sync**: Authorizes read-only Google Workspace scopes (`meetings.space.readonly` and `drive.readonly`) entirely client-side with tokens kept strictly in browser memory. Users can browse recent Google Meet conference records or search Google Drive for meeting transcript Docs, TXT, DOCX, or PDF files and import them directly into Meeting Intelligence.
2. **BriefReady Chrome Extension (`/chrome-extension`, Manifest V3)**: Ready to load unpacked via `chrome://extensions` (Developer Mode → Load unpacked). Opens a Side Panel beside Google Meet (`meet.google.com`), Zoom Web (`app.zoom.us`), or Microsoft Teams Web (`teams.microsoft.com` / `teams.live.com`) displaying open BriefReady project requirements, providing consent-gated live caption capture + manual notes fallback, and submitting transcripts to `POST /api/meetings/ingest`. See `chrome-extension/README.md` for step-by-step setup.

## Environment Configuration

Copy the environment templates and populate your local values (neither `.env` nor `.env.local` is tracked by Git):

1. **Backend (`.env`, copied from `.env.example`)** — Server-only secrets and runtime settings (never expose to the frontend):
   - `GROQ_API_KEY`, `GROQ_MODEL` (required for Groq AI analysis)
   - `JWT_SECRET`, `JWT_EXPIRES_IN` (required for signed HS256 JWT user sessions)
   - `DATABASE_URL` or `SQL_HOST`, `SQL_USER`, `SQL_PASSWORD`, `SQL_DB_NAME` (`SQL_ADMIN_USER`, `SQL_ADMIN_PASSWORD` for `drizzle-kit`)
2. **Frontend (`.env.local`, copied from `.env.local.example`)** — Optional public `VITE_GOOGLE_CLIENT_ID` for Google Meet & Drive OAuth sync. Never put `JWT_SECRET`, `GROQ_API_KEY`, or database credentials in `VITE_` variables.

For production hosting (Cloud Run, Docker, or CI/CD), configure these variables in your platform's Secret Manager / environment settings rather than committing config files.

### Docker Deployment

Build and run the container with runtime secrets supplied via `--env-file` or platform environment variables (never baked into the image):

```bash
docker build -t briefready .
docker run --rm -p 3000:3000 --env-file .env -e NODE_ENV=production briefready
```

## Local Development & Test Commands

```bash
npm install
npm run dev                                        # Starts Express API + Vite dev server on port 3000
npm run lint                                       # Runs TypeScript type-checking (tsc --noEmit)
npx tsx --test src/tests/meetingIntelligence.test.ts  # Runs Meeting Intelligence unit tests
npm run build                                      # Builds production frontend assets
npm run start                                      # Runs production server
```

## REST API Reference

### Requirement Analysis & Project Briefs
- `POST /api/analyze` — Analyzes a client request via Groq (SSE streaming or JSON) and persists project, requirements, clarifications, and brief.
- `GET /api/projects`, `POST /api/projects`, `GET /api/projects/:projectId`, `PUT /api/projects/:projectId`, `DELETE /api/projects/:projectId`
- `GET /api/projects/:projectId/brief`, `PUT /api/projects/:projectId/brief`
- `POST /api/projects/:projectId/clarifications`

### Meeting Intelligence
- `GET /api/meetings/providers` — Lists active and planned transcript ingestion providers.
- `POST /api/meetings/upload` — Multipart upload (`.txt`, `.docx`, `.pdf`, max 5 MB) with magic-byte verification, consent validation, and text extraction.
- `POST /api/meetings/ingest` — Authenticated JSON transcript ingestion endpoint for the BriefReady Chrome Extension and Google Meet/Drive plain-text/Google Doc imports (enforces explicit participant consent, size limits, and optional `autoAnalyze`).
- `POST /api/meetings/:meetingId/analyze` — Runs Groq meeting analysis and brief gap detection (supports SSE progress streaming and JSON).
- `GET /api/meetings` — Lists the user's saved meetings (optional `?projectId=` filter).
- `GET /api/meetings/:meetingId` — Retrieves full meeting transcript, analysis, requirements, gaps, action items, questions, and update history.
- `DELETE /api/meetings/:meetingId` — Permanently deletes the confidential transcript and all associated analysis records.
- `GET /api/meetings/:meetingId/analysis` — Returns summary, requirements, action items, and dependencies.
- `GET /api/meetings/:meetingId/gaps` — Returns detected requirement gaps against the linked BriefReady project.
- `GET /api/meetings/:meetingId/questions` — Returns prioritized meeting clarification questions.
- `PUT /api/meetings/:meetingId/questions/:questionId` — Edits a question, priority, resolution status, or client answer.
- `DELETE /api/meetings/:meetingId/questions/:questionId` — Deletes a meeting clarification question.
- `POST /api/meetings/:meetingId/apply-updates` — Applies user-approved requirements, gaps, and questions to a linked BriefReady project brief and logs an entry in `brief_update_history`.
