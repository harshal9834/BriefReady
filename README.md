<p align="center">
  <img src="public/assets/briefready-logo.png" alt="BriefReady — Turn Conversations into Clear Project Briefs" width="380" />
</p>

<h1 align="center">BriefReady</h1>

<p align="center">
  <strong>Turn Conversations into Clear Project Briefs.</strong><br />
  An AI-powered requirement intelligence, meeting analysis, and centralized project knowledge platform for freelancers, developers, clients, and small teams.
</p>

---

## Table of Contents

- [1. Project Overview](#1-project-overview)
- [2. Problem Statement](#2-problem-statement)
- [3. Solution](#3-solution)
- [4. Core Features](#4-core-features)
- [5. Technology Stack](#5-technology-stack)
- [6. System Architecture](#6-system-architecture)
- [7. Project Workflow](#7-project-workflow)
- [8. Installation and Local Setup](#8-installation-and-local-setup)
- [9. Environment Variables](#9-environment-variables)
- [10. Chrome Extension Setup](#10-chrome-extension-setup)
- [11. API Documentation](#11-api-documentation)
- [12. Database Architecture](#12-database-architecture)
- [13. Security and Privacy](#13-security-and-privacy)
- [14. Testing](#14-testing)
- [15. Screenshots](#15-screenshots)
- [16. Project Roadmap](#16-project-roadmap)
- [17. Contribution Guidelines](#17-contribution-guidelines)
- [18. License and Acknowledgements](#18-license-and-acknowledgements)

---

## 1. Project Overview

**BriefReady** helps freelancers and development teams transform unstructured client messages, discovery calls, meeting transcripts, and project documents into structured, evidence-backed, build-ready project briefs.

Rather than relying on manual note-taking or unverified AI summaries, BriefReady verifies extracted requirements against exact source quotes, highlights unclear or missing specifications, flags cross-source contradictions and scope expansion requests, generates testable acceptance criteria as suggestions for human review, and unifies project decisions, action items, and history into a searchable **Project Knowledge** workspace.

---

## 2. Problem Statement

Freelancers and small engineering teams frequently run into preventable delivery issues before and during implementation:

- **Incomplete or vague requests:** Clients often share high-level goals (*"build a modern, fast e-commerce website"*) without technical specifics, constraints, or acceptance boundaries.
- **Missed requirements before kickoff:** Identifying missing integrations, edge cases, and unstated assumptions manually takes hours of back-and-forth.
- **Decisions lost in meetings:** Critical scope agreements, deadlines, and owners discussed on calls rarely make it cleanly into structured documentation.
- **Silent scope creep:** New client requests introduced mid-project create confusion around what was originally approved versus what requires re-estimation.
- **Fragmented project context:** Initial requests, clarification answers, meeting notes, and approved decisions end up scattered across emails, chats, PDFs, and spreadsheets.
- **Manual documentation overhead:** Developers spend significant non-billable time reviewing transcripts and rewriting briefs.

---

## 3. Solution

BriefReady addresses these problems through an integrated full-stack workflow built around **human-in-the-loop verification** and **evidence preservation**:

- **AI-Powered Requirement Extraction:** Structures raw requests across explicit classification statuses backed by programmatic verbatim quote matching (`findExactSourceQuote`) so ungrounded AI claims cannot pose as confirmed client statements.
- **Deep Requirement Intelligence:** Surfaces vague wording, cross-source conflicts, semantic duplicates, dependency edges, and testable acceptance criteria tagged as `AI Suggestion` until reviewed and approved by an authorized user.
- **Scope Change & Impact Analysis:** Compares new client requests against approved project scope without silently modifying approved requirements or inventing cost/timeline numbers.
- **Meeting Intelligence:** Processes uploaded `.txt`, `.docx`, and `.pdf` transcripts (plus incremental captions synced from the Chrome Extension) to extract confirmed agreements, unresolved discussions, gaps against existing briefs, and action items.
- **Centralized Project Knowledge:** Connects client requests, requirements, meeting transcripts, clarifications, decisions, scope changes, action items, and chronological timeline events into a PostgreSQL-backed searchable repository with citation-grounded AI answers.

### Current Implementation & Verification Transparency

| Capability Area | Current Status | Notes |
|---|---|---|
| Core Auth, Projects, Briefs & Clarifications | **Implemented & Tested** | PostgreSQL + Drizzle ORM + React workspace + unit/HTTP tests. |
| AI Requirement Intelligence & Scope Analyzer | **Implemented & Tested** | Unit/HTTP suites + live Groq & browser walkthrough verified. |
| Meeting Transcript Upload (`.txt`, `.docx`, `.pdf`) & AI Analysis | **Implemented & Tested** | Magic-byte validation, chunked Groq analysis (>30k chars), human-approved brief merge. |
| Chrome Extension (Manifest V3) Sync, Buffer & DOM Adapters | **Implemented & Fixture-Tested; Pending Live Meeting Browser Verification** | Tested against DOM fixtures, 2,000-caption stress tests, and backend sync endpoints; live calls on interactive Google Meet, Zoom Web, and Teams Web accounts still require manual browser verification. |
| Centralized Project Knowledge & Batched SQL Sync | **Implemented & Tested** | `to_tsvector` + GIN search, grounded Groq synthesis, batched PostgreSQL upserts, decision/timeline tracking. |

---

## 4. Core Features

### A. AI Requirement Analysis
- Parses raw client messages, emails, and project descriptions via Groq (`POST /api/analyze` with SSE stage streaming).
- Classifies requirements across `confirmed`, `unclear`, `missing`, `conflicting`, `duplicate`, `proposed`, `rejected`, and `approved`.
- Verifies verbatim `sourceQuote` spans programmatically against the input text; downgrades ungrounded confirmed claims instead of hallucinating quotes.
- Tracks source attribution (`sourceType`, `sourceAuthor`, `sourceLocation`, `confidenceScore`).
- Generates prioritized clarification questions (`critical`, `important`, `optional`) and builds a **9-section editable Project Brief** with **Confirmed**, **To Be Confirmed**, and **AI Suggestion** badges plus multi-page PDF export (`jsPDF`).

### B. Advanced AI Requirement Intelligence
- **Deep Intelligence Scan (`POST /api/projects/:projectId/intelligence/analyze`):** Evaluates the original request, saved requirements, brief sections, resolved clarifications, and linked meetings (cached by `projects.intelligence_hash`).
- **Ambiguity Detection:** Flags vague terms and missing quantitative targets with clarification prompts.
- **Cross-Source Conflict Detection:** Compares new statements against existing requirements, briefs, and meeting transcripts while preserving both quotes for human resolution (`resolved_keep_a`, `resolved_keep_b`, `resolved_merged`, `dismissed`).
- **Semantic Duplicate Detection:** Surfaces overlapping requirements and supports merging or retaining independently without deleting source history.
- **Acceptance Criteria Generation:** Creates specific, testable criteria tagged `ai_suggested` with inline edit, approve, and reject actions.
- **Dependency Mapping:** Identifies `depends_on`, `blocks`, and `related_to` links with visual dependency grouping.
- **Scope Change Analyzer:** Evaluates new requests against approved scope, listing affected requirements, new dependencies, technical/timeline/cost impact notes (avoiding fabricated estimates), risks, and clarification questions.
- **Immutable Version History:** Logs edits and approval decisions with field-level `diffSummary` in `requirement_versions`.

### C. Meeting Intelligence
- **Manual Transcript Upload (`POST /api/meetings/upload`):** Supports `.txt`, `.docx`, and `.pdf` transcripts up to 5 MB with explicit participant consent confirmation and magic-byte validation.
- **BriefReady Chrome Extension (`chrome-extension/`, Manifest V3):**
  - Platform adapters for Google Meet (`meet.google.com`), Zoom Web (`*.zoom.us`), and Microsoft Teams Web (`teams.microsoft.com`, `teams.live.com`), plus a manual notes fallback for any call. *(See [Section 10](#10-chrome-extension-setup) for exact live-browser verification limits.)*
  - Incremental batch caption sync (`POST /api/meetings/:meetingId/captions`), speaker tracking (`Unknown Speaker N` fallback when speaker metadata is absent), interim revision deduplication, offline `chrome.storage.local` buffering, and exponential backoff retry (`chrome.alarms`).
- **AI Meeting Analysis (`POST /api/meetings/:meetingId/analyze`):** Extracts confirmed agreements, items discussed but not finalized, missing/unclear/conflicting requirements, and action items; supports chunked analysis for long transcripts (>30,000 characters).
- **Requirement Gap Detection & Human-Approved Brief Updates:** Compares meeting findings against a linked BriefReady project and applies only user-selected items into the brief (`brief_update_history`).

### D. Centralized Project Knowledge
- **Unified Knowledge Repository (`project_knowledge_items`):** Synchronizes project scope, requirements, linked meeting transcripts, clarifications, scope changes, decisions, and action items with batched PostgreSQL `INSERT ... ON CONFLICT DO UPDATE` upserts.
- **Project Knowledge Graph (`project_knowledge_links`):** Links requirements, meetings, decisions, clarifications, action items, and scope changes.
- **Decision History (`project_decisions` & `project_decision_history`):** Tracks `pending`, `approved`, `rejected`, and `superseded` decisions with audit versions and source evidence.
- **Action Items & Deadline Tracking (`meeting_action_items`):** Extracts tasks, owners, priorities, statuses (`pending`, `in_progress`, `completed`, `blocked`), and resolves explicit relative dates against meeting dates (`dueDateIso`) or flags ambiguous dates (`"Clarify exact due date"`).
- **Project Activity Timeline (`project_activity_events`):** Records chronological project lifecycle events linking back to source views.
- **Evidence-Backed AI Search (`POST /api/projects/:projectId/knowledge/search`):** Uses PostgreSQL full-text search (`to_tsvector` + GIN index) plus hybrid token scoring and Groq synthesis to answer natural-language project questions with verbatim citations—or reports `grounded: false` when project knowledge lacks evidence.

### E. Project Management & Workspace Experience
- Sidebar navigation across **Requirement Analysis**, **Project Brief**, **Clarifications**, **Meeting Intelligence**, and **Project Knowledge**.
- Saved Projects drawer with readiness status indicators (`ready_for_planning`, `needs_clarification`, `critical_decisions_pending`) and project deletion confirmation.
- Deep-linkable workspace URL synchronization (`src/hooks/useUrlState.ts`, `src/lib/urlState.ts`) preserving `view`, `projectId`, `meetingId`, and active filters across refreshes and browser Back/Forward navigation.

---

## 5. Technology Stack

All technologies listed below are verified directly from [package.json](package.json), [server.ts](server.ts), [src/db/](src/db/), and [chrome-extension/](chrome-extension/):

| Layer | Technologies Used |
|---|---|
| **Frontend** | React 19 (`react`, `react-dom`), Vite 8 (`vite`, `@vitejs/plugin-react`), TypeScript (`typescript`), Tailwind CSS v4 (`tailwindcss`, `@tailwindcss/vite`), Motion (`motion`), Lucide React (`lucide-react`), `jspdf` (PDF brief export) |
| **Backend** | Node.js 22+, Express 4 (`express`), TypeScript (`tsx` runtime), Zod 4 (`zod`), `dotenv`, custom `scrypt` password hashing & HS256 JWT auth (`node:crypto`), rate limiting & security headers (`src/middleware/security.ts`) |
| **Document Parsing** | `multer` (multipart uploads up to 5 MB), `mammoth` (DOCX text extraction), `unpdf` (PDF text extraction) |
| **AI / LLM** | Groq SDK (`groq-sdk`) — default model `llama-3.3-70b-versatile` (configurable via `GROQ_MODEL`) |
| **Database & Migrations** | PostgreSQL (`pg` pool) + Drizzle ORM (`drizzle-orm`, `drizzle-kit`), PostgreSQL GIN full-text search (`to_tsvector`), compatible with standard PostgreSQL or Supabase Postgres |
| **Browser Extension** | Chrome Extension Manifest V3 (`sidePanel`, `activeTab`, `storage`, `scripting`, `alarms`), plain modular JS (`chrome-extension/`) |
| **Testing & Tooling** | Node built-in test runner (`tsx --test`), `tsc --noEmit`, multi-stage `Dockerfile` (`node:22-slim`) |

> **Architecture Note:** Firebase (`firebase`, `firebase-admin`) and `@google/genai` are **not** used at runtime (removed in Phase 1). Authentication is handled directly via PostgreSQL + `scrypt` + HS256 JWTs.

---

## 6. System Architecture

BriefReady runs as a unified Express + Vite (dev) / Express static `dist/` (production) Node.js application connected to PostgreSQL, Groq LLM APIs, and the optional Chrome Extension Side Panel.

```mermaid
flowchart TB
  User["User / Freelancer Browser"]
  Ext["Chrome Extension (MV3)<br/>Adapters: Meet / Zoom / Teams + Offline Buffer"]

  subgraph Frontend["React 19 + Vite Frontend"]
    UI["Workspace Shell & URL State<br/>Analysis · Brief · Clarifications · Meetings · Knowledge"]
  end

  subgraph Backend["Express 4 API Server (server.ts)"]
    MW["Auth Middleware (HS256 JWT)<br/>Rate Limiters · Security Headers · Zod Validation"]
    Routes["REST Routes<br/>/auth · /analyze · /projects · /intelligence · /meetings · /knowledge"]
    Services["Domain & AI Services<br/>GroqClient · RequirementIntel · MeetingAnalysis · CaptionSync · Knowledge"]
    Repos["Drizzle ORM Repositories<br/>projectsRepo · intelligenceRepo · meetingsRepo · knowledgeRepo"]
  end

  Groq["Groq API<br/>llama-3.3-70b-versatile"]
  DB["PostgreSQL Database<br/>25 Tables + GIN Full-Text Index"]

  User -->|"HTTPS / Localhost"| UI
  User -->|"Active Call + Consent"| Ext
  UI -->|"REST + SSE + Bearer JWT"| MW
  Ext -->|"Scoped CORS + 1h Bearer JWT<br/>Sessions & Caption Batches"| MW
  MW --> Routes
  Routes --> Services
  Routes --> Repos
  Services -->|"Structured JSON Prompts"| Groq
  Services -->|"Verified Quotes & Normalized Payloads"| Repos
  Repos -->|"Pooled SQL + Transactions + Batched Upserts"| DB
```

---

## 7. Project Workflow

1. **Create Account or Sign In:** Register or log in via email and password (`POST /api/auth/register` or `POST /api/auth/login`).
2. **Submit Client Request:** Paste a client message, email, or specification in **Requirement Analysis** (`POST /api/analyze` with SSE stage feedback).
3. **Review Classified Requirements:** Inspect `confirmed`, `unclear`, `missing`, `conflicting`, `duplicate`, `proposed`, `rejected`, and `approved` items along with exact source quotes.
4. **Run Deep Intelligence:** Trigger cross-source ambiguity, conflict, semantic duplicate, and dependency scans across requirements, briefs, clarifications, and linked meetings.
5. **Resolve Clarifications:** Review prioritized questions in **Clarifications**, record client answers, mark items resolved, and update project readiness (`POST /api/projects/:projectId/clarifications`).
6. **Edit & Export Project Brief:** Review the generated **9-section Project Brief**, edit confirmed scope or deliverables (`PUT /api/projects/:projectId/brief`), and export to Markdown/clipboard or multi-page PDF.
7. **Upload or Capture Meeting Transcripts:**
   - Upload a `.txt`, `.docx`, or `.pdf` transcript with participant consent in **Meeting Intelligence** (`POST /api/meetings/upload`), **or**
   - Connect the **BriefReady Chrome Extension** Side Panel to capture live captions on supported meeting pages (where enabled) or take manual call notes (`POST /api/meetings/sessions`, `POST /api/meetings/:meetingId/captions`).
8. **Review Meeting Analysis & Gaps:** Inspect extracted requirements, action items, unresolved decisions, and **Requirement Gap Detection** results against a linked project, then apply only human-selected updates to the brief (`POST /api/meetings/:meetingId/apply-updates`).
9. **Generate & Approve Acceptance Criteria:** Generate testable acceptance criteria per requirement (`ai_suggested`), edit criteria inline if needed, and approve or reject them.
10. **Analyze Scope Changes:** Submit new client requests in the **Scope Change Analyzer** (`POST /api/projects/:projectId/scope-changes`) to inspect affected requirements, new dependencies, risks, and clarification questions before approving any scope change.
11. **Track Decisions, Action Items & Timeline:** Open **Project Knowledge** to manage decision approvals/history, action item deadlines, knowledge graph links, and chronological timeline events.
12. **Search Project Knowledge:** Ask natural-language questions in **AI Project Search** (`POST /api/projects/:projectId/knowledge/search`) to get grounded answers with source quotes and timestamps.

---

## 8. Installation and Local Setup

### Prerequisites
- **Node.js 22+** and **npm**
- **PostgreSQL 14+** (local PostgreSQL instance or managed PostgreSQL / Supabase)
- **Groq API key** from [Groq Console](https://console.groq.com/keys) *(optional to boot the server; required for AI analysis, deep intelligence, meeting analysis, and knowledge search endpoints)*

### 1. Clone the Repository

```bash
git clone https://github.com/harshal9834/BriefReady.git
cd BriefReady
```

### 2. Install Dependencies

```bash
npm install --legacy-peer-deps
```

> `--legacy-peer-deps` aligns Vite 8 optional peer dependency ranges, matching [Dockerfile](Dockerfile).

### 3. Configure Environment Variables

Copy the example templates (both `.env` and `.env.local` are excluded from Git via `.gitignore`):

```bash
cp .env.example .env
cp .env.local.example .env.local
```

Generate a cryptographically random `JWT_SECRET` (minimum 32 characters):

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

Edit `.env` with your `JWT_SECRET`, PostgreSQL credentials (`DATABASE_URL` or `SQL_*`), and `GROQ_API_KEY`.

### 4. Set Up PostgreSQL & Apply Migrations

For a **new database**, run Drizzle's versioned migrations from [drizzle/](drizzle/):

```bash
npm run db:migrate
```

For an **existing pre-migration database**, review and apply the idempotent manual SQL upgrade scripts inside a transaction rather than re-running from scratch:
- [drizzle/manual_phase0_existing_db_upgrade.sql](drizzle/manual_phase0_existing_db_upgrade.sql)
- [drizzle/manual_phase2_upgrade.sql](drizzle/manual_phase2_upgrade.sql)
- [drizzle/manual_phase3_upgrade.sql](drizzle/manual_phase3_upgrade.sql)
- [drizzle/manual_phase4_upgrade.sql](drizzle/manual_phase4_upgrade.sql)

When modifying [src/db/schema.ts](src/db/schema.ts), generate a new migration with:

```bash
npm run db:generate
```

### 5. Start the Development Server

A single command starts the Express API server and attaches Vite HMR middleware (default `http://localhost:3000`):

```bash
npm run dev
```

### 6. Run Type Checks & Automated Tests

```bash
npm run lint   # Runs tsc --noEmit
npm test       # Runs all 10 unit & HTTP validation suites in src/tests/*.test.ts
```

### 7. Build & Run for Production

```bash
npm run build  # Compiles Vite production bundle into dist/
npm run start  # Serves dist/ and /api via Express on PORT (default 3000)
```

### Optional: Run with Docker

```bash
docker build -t briefready .
docker run --rm -p 3000:3000 --env-file .env -e NODE_ENV=production briefready
```

---

## 9. Environment Variables

All environment variables below are read by [src/config/env.ts](src/config/env.ts), [server.ts](server.ts), [src/lib/logger.ts](src/lib/logger.ts), and [vite.config.ts](vite.config.ts). Reference templates live in [.env.example](.env.example) and [.env.local.example](.env.local.example).

### Application Variables (`.env` — Server-Only)

| Variable | Purpose | Required | Default | Notes |
|---|---|---|---|---|
| `PORT` | HTTP port Express listens on | No | `3000` | Integer `1..65535`. |
| `NODE_ENV` | Runtime mode (`development` \| `production`) | No | `development` | `production` serves `dist/` and emits JSON logs. |
| `APP_URL` | Public deployment URL | No | `undefined` | Parsed hostname is added to Vite `allowedHosts`. |
| `GROQ_API_KEY` | Groq LLM API key | For AI routes | `undefined` | Server boots without it; AI routes return HTTP `503`. |
| `GROQ_MODEL` | Groq chat completion model ID | No | `llama-3.3-70b-versatile` | Overrides default Groq model. |
| `JWT_SECRET` | HS256 token signing & verification secret | **Yes** | — | Must be `>= 32` characters and non-placeholder; startup fails if invalid. |
| `JWT_EXPIRES_IN` | Session JWT lifetime | No | `7d` | Seconds (`3600`) or `<number><s\|m\|h\|d>`. |
| `DATABASE_URL` | PostgreSQL / Supabase URI | **Yes\*** | — | \*Required unless `SQL_HOST`, `SQL_USER`, `SQL_PASSWORD`, and `SQL_DB_NAME` are provided. |
| `SQL_HOST` | PostgreSQL hostname | **Yes\*** | — | \*Required if `DATABASE_URL` is omitted. |
| `SQL_PORT` | PostgreSQL TCP port | No | `5432` | Used with `SQL_*` fields. |
| `SQL_USER` | PostgreSQL runtime role | **Yes\*** | — | \*Required if `DATABASE_URL` is omitted. |
| `SQL_PASSWORD` | PostgreSQL runtime password | **Yes\*** | — | Never logged. |
| `SQL_DB_NAME` | Target PostgreSQL database name | **Yes\*** | — | \*Required if `DATABASE_URL` is omitted. |
| `SQL_SSL` | PostgreSQL TLS mode | No | `false` | `true` \| `1` \| `require` (verified cert) or `no-verify` (managed TLS without CA bundle). |
| `SQL_ADMIN_USER` | Optional elevated role for `drizzle-kit` | No | `SQL_USER` | Used only by `src/db/drizzle.config.ts`. |
| `SQL_ADMIN_PASSWORD` | Optional elevated password for `drizzle-kit` | No | `SQL_PASSWORD` | Used only by `src/db/drizzle.config.ts`. |

### Platform & Tooling Variables

| Variable | Purpose | Notes |
|---|---|---|
| `RENDER` | Set `true` on Render deployments | Triggers static `dist/` serving when `dist/index.html` exists. |
| `RENDER_EXTERNAL_HOSTNAME` | Render public hostname | Added to Vite `allowedHosts`. |
| `DISABLE_HMR` | Set `true` to disable Vite HMR / watchers | Useful in headless or CI environments. |

> **Security Warning:** Never place `JWT_SECRET`, `GROQ_API_KEY`, or database credentials in any `VITE_*` variable in `.env.local`, as `VITE_*` variables are bundled into client-side JavaScript.

---

## 10. Chrome Extension Setup

The **BriefReady Meeting Companion** (`chrome-extension/`, Manifest V3 v1.2.0) connects supported browser meeting tabs to the BriefReady backend via Chrome's Side Panel API. Full extension documentation is in [chrome-extension/README.md](chrome-extension/README.md).

### Install Unpacked Locally
1. Open `chrome://extensions` in Google Chrome (or a Chromium browser supporting MV3 `sidePanel`).
2. Enable **Developer mode** in the top-right corner.
3. Click **Load unpacked** and select the [chrome-extension/](chrome-extension/) directory.
4. Pin **BriefReady Meeting Companion** to your Chrome toolbar.

### Permissions Requested (`chrome-extension/manifest.json`)
- `sidePanel` — Renders the companion panel beside your active meeting tab.
- `activeTab` & `scripting` — Detects the meeting tab and injects caption observers safely without duplicate listeners.
- `storage` — Stores `briefreadyServerUrl` and isolated per-session caption queues (`chrome.storage.local`), and holds the 1-hour JWT in `chrome.storage.session` (cleared on browser exit).
- `alarms` — Triggers periodic queue flushes and exponential-backoff retries (2s to 60s, max 8 retries) if the MV3 service worker suspends.
- `host_permissions` — Limited to `https://meet.google.com/*`, `https://*.zoom.us/*`, `https://teams.microsoft.com/*`, `https://teams.live.com/*`, `https://*.run.app/*`, `https://*.onrender.com/*`, `http://localhost:3000/*`, and `http://127.0.0.1:3000/*`.

### Connect & Test Capture
1. Open BriefReady in Chrome and navigate to **Meeting Intelligence -> Chrome Extension**.
2. Copy your **BriefReady Server URL** (remote `HTTPS` or `http://localhost:3000`) and click **Generate & Copy** to issue a 1-hour Bearer JWT (`POST /api/auth/token`).
3. Open the Extension Side Panel, paste the Server URL and token, and click **Connect & Load Projects**.
4. Join an active call, turn on platform **Closed Captions (CC)**, confirm **Participant consent confirmed**, and click **Start Live Captions**.
5. For unsupported calls or disabled captions, switch to the Side Panel's manual notes fallback (`POST /api/meetings/ingest`) or upload a file in BriefReady.

### Supported Platforms & Verification Status

| Platform | URL Pattern | Platform Requirement | Verification Status |
|---|---|---|---|
| **Google Meet** | `https://meet.google.com/*` | Live Closed Captions (CC) enabled by user in an active call | DOM adapter & deduplication verified on fixtures; live Google Meet interactive test pending. |
| **Zoom Web** | `https://*.zoom.us/*` | Host allows Automated Captions / Live Transcription and user enables **Show Captions** | DOM adapter verified on fixtures; unavailable if host disables captions or canvas-only rendering is used; live Zoom Web interactive test pending. |
| **Microsoft Teams Web** | `https://teams.microsoft.com/*`, `https://teams.live.com/*` | Tenant policy permits Live Captions and user turns them on in call | DOM adapter verified on fixtures; unavailable if blocked by tenant policy; live Teams Web interactive test pending. |
| **Manual Notes Fallback** | Any tab | No caption dependency | Fully supported via `/api/meetings/ingest`. |

### Privacy & User-Consent Guarantees
- **Consent-gated capture:** Capture cannot start until the participant consent checkbox is explicitly checked.
- **No hidden audio/video recording:** Never captures microphone, webcam, or system audio streams.
- **No platform bypasses:** Never circumvents host/tenant caption locks or uses private undocumented platform APIs.
- **Bounded local storage:** Per-session buffers are capped at 2,500 items, cleared only after server acknowledgement (`acceptedCaptionIds` / `alreadyExistingCaptionIds`), and auto-purged 24 hours after completion with `0` pending items.

---

## 11. API Documentation

All API routes are mounted under `/api` ([src/routes/api.ts](src/routes/api.ts)). Unless marked `Public`, endpoints require `Authorization: Bearer <jwt>` and scope queries strictly to `req.dbUser.id`.

### Health & Authentication

| Method | Endpoint | Auth | Purpose |
|---|---|---|---|
| `GET` | `/api/health` | Public | Returns `{ status: 'ok', groqConfigured: boolean }`. |
| `POST` | `/api/auth/register` | Public *(rate-limited)* | Registers account with `scrypt` password hash; returns `{ token, user }`. |
| `POST` | `/api/auth/login` | Public *(rate-limited)* | Verifies credentials; returns `{ token, user }`. |
| `GET` | `/api/auth/me` | Bearer JWT | Returns current `{ user }`. |
| `POST` | `/api/auth/token` | Bearer JWT | Issues a 1-hour Bearer JWT (`expiresIn: 3600`) for the Chrome Extension. |

### Core Projects, Requirements, Clarifications & Briefs

| Method | Endpoint | Auth | Purpose |
|---|---|---|---|
| `POST` | `/api/analyze` | Bearer JWT *(rate-limited)* | Runs Groq requirement extraction (JSON or SSE), deduplicates by `requestHash`, saves project/brief/clarifications. |
| `GET` / `POST` | `/api/projects` | Bearer JWT | Lists user projects or manually creates a blank project. |
| `GET` / `PUT` / `DELETE` | `/api/projects/:projectId` | Bearer JWT | Fetches, updates metadata, or cascade-deletes a project. |
| `GET` / `POST` | `/api/projects/:projectId/requirements` | Bearer JWT | Lists requirements (`?status=...`) or creates a requirement (returns `409` on duplicate). |
| `GET` / `PATCH` / `DELETE` | `/api/projects/:projectId/requirements/:requirementId` | Bearer JWT | Fetches, edits (logging `requirement_versions`), or deletes a requirement. |
| `GET` | `/api/projects/:projectId/gaps` | Bearer JWT | Lists requirement gaps detected across meetings linked to the project. |
| `GET` / `PUT` | `/api/projects/:projectId/brief` | Bearer JWT | Loads or saves edits to the 9-section project brief. |
| `POST` | `/api/projects/:projectId/clarifications` | Bearer JWT | Updates clarification answer/resolution, syncs brief questions, and recalculates readiness. |

### Requirement Intelligence (Phase 3)

| Method | Endpoint | Auth | Purpose |
|---|---|---|---|
| `GET` | `/api/projects/:projectId/intelligence` | Bearer JWT | Returns dashboard counts, requirements, acceptance criteria, conflicts, duplicates, dependencies, and scope change reports. |
| `POST` | `/api/projects/:projectId/intelligence/analyze` | Bearer JWT *(rate-limited)* | Runs deep intelligence scan across project sources (cached via `intelligenceHash` unless `{ force: true }`). |
| `POST` | `/api/projects/:projectId/requirements/:requirementId/acceptance-criteria` | Bearer JWT *(rate-limited)* | Generates testable `ai_suggested` acceptance criteria for a requirement. |
| `PATCH` | `/api/projects/:projectId/acceptance-criteria/:criterionId` | Bearer JWT | Edits criterion text or sets `approvalStatus` (`ai_suggested` \| `approved` \| `rejected`). |
| `POST` | `/api/projects/:projectId/requirements/:requirementId/decision` | Bearer JWT | Applies human decision (`approve` \| `reject` \| `propose` \| `reset_review`) with reason and version log. |
| `GET` | `/api/projects/:projectId/requirements/:requirementId/history` | Bearer JWT | Returns immutable `requirement_versions` entries with `diffSummary`. |
| `PATCH` | `/api/projects/:projectId/conflicts/:conflictId` | Bearer JWT | Resolves a conflict (`resolved_keep_a` \| `resolved_keep_b` \| `resolved_merged` \| `dismissed`). |
| `PATCH` | `/api/projects/:projectId/duplicates/:duplicateId` | Bearer JWT | Merges duplicates (`merged`), keeps both (`retained_separate`), or rejects (`rejected`). |
| `PATCH` | `/api/projects/:projectId/dependencies/:dependencyId` | Bearer JWT | Approves or rejects an AI-suggested dependency edge. |
| `POST` | `/api/projects/:projectId/scope-changes` | Bearer JWT *(rate-limited)* | Evaluates a new client request against approved scope; returns affected requirements & impact report. |
| `PATCH` | `/api/projects/:projectId/scope-changes/:reportId` | Bearer JWT | Approves or rejects a scope change proposal (only adds to approved scope when approved). |

### Meeting Intelligence & Live Caption Sync (Phase 2)

| Method | Endpoint | Auth | Purpose |
|---|---|---|---|
| `GET` | `/api/meetings/providers` | Bearer JWT | Lists active transcript providers (`transcript_upload`, `chrome_extension`). |
| `POST` | `/api/meetings/upload` | Bearer JWT *(rate-limited)* | Multipart `.txt`/`.docx`/`.pdf` upload (max 5 MB), magic-byte verified, consent validated. |
| `POST` | `/api/meetings/ingest` | Bearer JWT *(rate-limited)* | JSON transcript ingestion (`512kb` limit) for Chrome Extension manual notes fallback. |
| `POST` | `/api/meetings/sessions` | Bearer JWT *(rate-limited)* | Creates or resumes an idempotent live capture session by `(userId, clientSessionId)`. |
| `POST` / `GET` | `/api/meetings/:meetingId/captions` | Bearer JWT | Pushes up to 100 captions per batch (`POST`) or fetches paginated segments (`?afterSeq=0&limit=500`). |
| `POST` | `/api/meetings/:meetingId/complete` | Bearer JWT | Finalizes a live session (`completed` \| `interrupted`) and triggers optional Groq analysis. |
| `POST` | `/api/meetings/:meetingId/analyze` | Bearer JWT *(rate-limited)* | Runs Groq meeting analysis (chunked for `>30,000` chars) and brief gap detection. |
| `GET` / `DELETE` | `/api/meetings` · `/api/meetings/:meetingId` | Bearer JWT | Lists user/project meetings, gets meeting detail, or deletes a meeting. |
| `GET` | `/api/meetings/:meetingId/analysis` | Bearer JWT | Fetches stored meeting summary, extracted requirements, action items, gaps, and questions. |
| `GET` / `PATCH` | `/api/meetings/:meetingId/gaps` · `/gaps/:gapId` | Bearer JWT | Lists gaps or updates status (`open` \| `applied` \| `dismissed`). |
| `GET` / `PUT` / `DELETE` | `/api/meetings/:meetingId/questions` · `/:questionId` | Bearer JWT | Manages meeting clarification questions and recorded answers. |
| `POST` | `/api/meetings/:meetingId/apply-updates` | Bearer JWT | Merges user-selected meeting updates into a linked brief and records `brief_update_history`. |

### Centralized Project Knowledge (Phase 4)

| Method | Endpoint | Auth | Purpose |
|---|---|---|---|
| `GET` | `/api/projects/:projectId/knowledge` | Bearer JWT | Syncs project knowledge (batched SQL upserts) and returns metrics, items (`?sourceType=...`), links, decisions, action items, and timeline. |
| `POST` | `/api/projects/:projectId/knowledge/sync` | Bearer JWT | Explicitly re-synchronizes linked project artifacts without overwriting human decisions. |
| `PATCH` | `/api/projects/:projectId/knowledge/meta` | Bearer JWT | Updates `clientName`, `targetTimeline`, and `budgetInfo`. |
| `POST` | `/api/projects/:projectId/knowledge/items` | Bearer JWT *(rate-limited)* | Adds a document or client message, optionally extracting `proposed` requirements, decisions, and action items. |
| `POST` | `/api/projects/:projectId/knowledge/search` | Bearer JWT *(rate-limited)* | Runs project-scoped PostgreSQL FTS + hybrid ranking + Groq grounded Q&A synthesis. |
| `POST` | `/api/projects/:projectId/knowledge/links` | Bearer JWT | Creates a relational Project Knowledge Graph edge between two artifacts. |
| `POST` / `PATCH` | `/api/projects/:projectId/decisions` · `/:decisionId` | Bearer JWT | Creates or transitions decisions (`approve` \| `reject` \| `supersede` \| `reset_pending` \| `edit`) with history logging. |
| `GET` | `/api/projects/:projectId/decisions/:decisionId/history` | Bearer JWT | Returns immutable `project_decision_history` entries. |
| `POST` / `PATCH` | `/api/projects/:projectId/action-items` · `/:actionItemId` | Bearer JWT | Creates or updates action items (owner, deadline, `dueDateIso`, priority, status). |

#### Example Request & Response: Scope Change Analysis

```bash
curl -X POST http://localhost:3000/api/projects/1/scope-changes \
  -H "Authorization: Bearer <YOUR_JWT>" \
  -H "Content-Type: application/json" \
  -d '{
    "requestText": "Add a multi-vendor seller dashboard with seller approval, separate order management, and automated commission payouts."
  }'
```

```json
{
  "report": {
    "id": 12,
    "projectId": 1,
    "newFeatureTitle": "Multi-Vendor Marketplace & Commission Distribution",
    "originalScopeRefs": ["Customer registration and login", "Product listing", "Order management", "Online payment"],
    "affectedRequirements": [
      {
        "title": "Authentication & Role-Based Access",
        "impactType": "modified",
        "reason": "Requires distinct seller, customer, and admin permission boundaries."
      }
    ],
    "newDependencies": ["Vendor onboarding approval workflow", "Payment gateway split/settlement support"],
    "technicalImpact": "Requires multi-tenant product ownership, seller role separation, and ledger/payout tracking.",
    "timelineImpact": "Requires further developer assessment based on payout gateway integration scope.",
    "costImpact": "Requires further assessment; cannot be estimated without confirming settlement rules.",
    "approvalStatus": "awaiting_review"
  }
}
```

#### Example Request & Response: Grounded Project Knowledge Search

```bash
curl -X POST http://localhost:3000/api/projects/1/knowledge/search \
  -H "Authorization: Bearer <YOUR_JWT>" \
  -H "Content-Type: application/json" \
  -d '{ "query": "What payment gateway did the client discuss?" }'
```

```json
{
  "result": {
    "query": "What payment gateway did the client discuss?",
    "answer": "The client mentioned Stripe and Razorpay internally for UPI and card payments, noting that their finance lead still needs to sign off.",
    "grounded": true,
    "citations": [
      {
        "knowledgeItemId": 42,
        "sourceType": "meeting",
        "title": "Discovery Call Transcript",
        "quote": "We talked internally about Stripe and Razorpay, especially for UPI and cards, but our finance lead hasn't signed off on the gateway provider yet.",
        "location": "00:03:29 · Priya (Client)"
      }
    ],
    "matchedItems": []
  }
}
```

---

## 12. Database Architecture

BriefReady uses **PostgreSQL** managed via **Drizzle ORM** ([src/db/schema.ts](src/db/schema.ts), [src/db/index.ts](src/db/index.ts)) with connection pooling (`pg.Pool`), transactional mutations, deterministic `dedup_key` / hash uniqueness indexes, and a GIN full-text search index (`project_knowledge_items` via [drizzle/manual_phase4_upgrade.sql](drizzle/manual_phase4_upgrade.sql)).

### Schema Overview (25 Tables)
- **Identity & Core Projects:** `users`, `projects`, `requirements`, `clarification_questions`, `briefs`, `brief_update_history`
- **Phase 2 Meeting Intelligence:** `meetings`, `meeting_captions`, `meeting_transcripts`, `meeting_analyses`, `meeting_requirements`, `requirement_gaps`, `meeting_action_items`, `meeting_clarification_questions`
- **Phase 3 Requirement Intelligence:** `requirement_versions`, `requirement_acceptance_criteria`, `requirement_conflicts`, `requirement_duplicates`, `requirement_dependencies`, `scope_change_reports`
- **Phase 4 Project Knowledge:** `project_knowledge_items`, `project_knowledge_links`, `project_decisions`, `project_decision_history`, `project_activity_events`

```mermaid
erDiagram
  users ||--o{ projects : "owns"
  users ||--o{ meetings : "owns"
  users ||--o{ brief_update_history : "applies"

  projects ||--|| briefs : "has_brief"
  projects ||--o{ requirements : "contains"
  projects ||--o{ clarification_questions : "tracks"
  projects ||--o{ meetings : "linked_to"
  projects ||--o{ brief_update_history : "logs"
  projects ||--o{ scope_change_reports : "evaluates"
  projects ||--o{ project_knowledge_items : "indexes"
  projects ||--o{ project_knowledge_links : "connects"
  projects ||--o{ project_decisions : "records"
  projects ||--o{ project_activity_events : "audits"

  requirements ||--o{ requirement_versions : "versioned_by"
  requirements ||--o{ requirement_acceptance_criteria : "verified_by"
  requirements ||--o{ clarification_questions : "clarified_by"
  requirements ||--o{ requirement_conflicts : "conflicts_in"
  requirements ||--o{ requirement_duplicates : "duplicated_in"
  requirements ||--o{ requirement_dependencies : "depends_on"
  requirements ||--o{ meeting_action_items : "tracks"

  meetings ||--o| meeting_transcripts : "stores_text"
  meetings ||--o{ meeting_captions : "captures"
  meetings ||--o| meeting_analyses : "summarizes"
  meetings ||--o{ meeting_requirements : "extracts"
  meetings ||--o{ requirement_gaps : "detects"
  meetings ||--o{ meeting_action_items : "assigns"
  meetings ||--o{ meeting_clarification_questions : "raises"

  project_decisions ||--o{ project_decision_history : "audited_by"
```

---

## 13. Security and Privacy

Implemented security controls in [server.ts](server.ts), [src/middleware/auth.ts](src/middleware/auth.ts), [src/middleware/security.ts](src/middleware/security.ts), [src/lib/jwt.ts](src/lib/jwt.ts), and [src/lib/logger.ts](src/lib/logger.ts):

- **Authentication:** Passwords hashed with Node `crypto.scryptSync` using 16-byte random salts and verified with `crypto.timingSafeEqual`. Sessions use HS256 JWTs signed with `JWT_SECRET` (`>= 32` characters enforced at startup).
- **Project & Meeting Ownership:** Every protected query filters explicitly by `userId` (`req.dbUser.id`), preventing cross-user access to projects, briefs, meetings, transcripts, or project knowledge.
- **Security Headers & Payload Caps:** Sets `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: strict-origin-when-cross-origin`, and `Permissions-Policy: camera=(), microphone=(), geolocation=()`, disables `x-powered-by`, and limits JSON request bodies (`256kb` default, `512kb` for `/api/meetings/ingest`).
- **Scoped CORS:** Only `chrome-extension://<32-char-id>` origins receive CORS headers with explicit Bearer `Authorization` (no wildcard `*`, no cookie credentials).
- **Rate Limiting:** In-memory sliding/fixed-window rate limiters protect `/api/auth/*`, `/api/analyze`, `/api/projects/:projectId/intelligence/*`, `/api/meetings/upload`, `/api/meetings/ingest`, `/api/meetings/sessions`, `/api/meetings/:meetingId/analyze`, and knowledge AI endpoints.
- **Log Redaction (`sanitizeLogMeta`):** Redacts keys matching `password`, `token`, `secret`, `apiKey`, `authorization`, `transcript`, `extractedText`, `captions`, and `originalRequest` before logging.
- **Upload & Transcript Hygiene:** Enforces explicit participant consent (`consentConfirmed: true`), file size limit (5 MB), and file signature magic bytes (`%PDF-` for PDF, ZIP `PK` header for DOCX, UTF-8 checks for TXT).
- **Human-in-the-Loop Guardrails:** AI-generated acceptance criteria, dependencies, scope change proposals, extracted knowledge items, and meeting brief updates are stored separately and never overwrite approved requirements or briefs without explicit user action.
- **Deletion & Local Buffer Cleanup:** Deleting a project or meeting cascades cleanly in PostgreSQL (`ON DELETE CASCADE`), and the Chrome Extension deletes local session buffers on explicit acknowledgement or user click (**Clear**).

---

## 14. Testing

BriefReady includes **10 automated test files (57 tests)** executed via `tsx --test`:

| Test File | Focus & Verification Scope | Execution Mode |
|---|---|---|
| [src/tests/envConfig.test.ts](src/tests/envConfig.test.ts) | `env.ts` validation, JWT secret strength, scrypt password hashing, DB config validation | Offline unit tests |
| [src/tests/apiSecurityAndValidation.test.ts](src/tests/apiSecurityAndValidation.test.ts) | Log redaction, security headers, rate limiting, JWT 401 rejection, Zod payload checks | Offline unit & Express HTTP middleware tests |
| [src/tests/groqReliability.test.ts](src/tests/groqReliability.test.ts) | Malformed JSON retry-once recovery, timeout/429/401 error mapping | Offline unit tests with mocked Groq SDK |
| [src/tests/requirementAndBrief.test.ts](src/tests/requirementAndBrief.test.ts) | Exact/case-insensitive quote matching, hallucination downgrading, readiness transitions, dedup helpers | Offline unit tests |
| [src/tests/meetingIntelligence.test.ts](src/tests/meetingIntelligence.test.ts) | TXT/DOCX/PDF magic bytes & 5 MB cap, consent validation, quote verification, MV3 manifest validation | Offline unit tests |
| [src/tests/phase2Extension.test.ts](src/tests/phase2Extension.test.ts) | Platform registry, SPA navigation hooks, Meet/Zoom/Teams DOM fixture extraction, speaker fallback, offline buffer, backoff sync, 2,000-caption stress simulation, HTTPS check | Offline extension simulation & DOM fixtures |
| [src/tests/phase2BackendAndSync.test.ts](src/tests/phase2BackendAndSync.test.ts) | Caption batch reconciliation, chronological transcript assembly, chunked >30k AI analysis, auth rejection | Offline unit & HTTP route tests |
| [src/tests/phase3Intelligence.test.ts](src/tests/phase3Intelligence.test.ts) | Classification, ambiguity & duplicate checks, multi-vendor scope impact, acceptance criteria dedup, 401 route guards | Offline unit & HTTP route tests |
| [src/tests/phase4Knowledge.test.ts](src/tests/phase4Knowledge.test.ts) | Relative deadline resolution, citation-grounded knowledge search, SQL batch chunking, document extraction, `/knowledge` URL routing | Offline unit & HTTP route tests |
| [src/tests/urlState.test.ts](src/tests/urlState.test.ts) | URL route parsing, view filters, invalid ID safety, query parameter cleanup | Offline unit tests |

### Automated vs Live Verification Boundaries
- **Automated Offline Suites (`npm test`):** All 57 tests mock external Groq HTTP calls and repository boundaries where needed so CI and local environments can run them deterministically without external credentials.
- **Live Integration & Browser Walkthrough:** Live PostgreSQL persistence (Supabase), live Groq `llama-3.3-70b-versatile` calls (Deep Intelligence, multi-vendor scope change analysis, meeting analysis, and knowledge search), and workspace UI walkthroughs have been tested in local development against `.env`.
- **Live Meeting Platform Capture:** Chrome Extension caption capture has been verified against representative DOM fixtures and simulated 2-hour streams; live interactive calls on Google Meet, Zoom Web, and Microsoft Teams Web remain dependent on manual testing with active meeting accounts and host caption permissions.

---

## 15. Screenshots

> No UI screenshots are currently committed inside the repository (official branding assets live in [public/assets/](public/assets/)). Once captured from the running app (`http://localhost:3000/workspace`), place `.png` files under `docs/screenshots/` to activate the links below:

| View | Expected Asset Path | Description |
|---|---|---|
| **Workspace & Dashboard** | `docs/screenshots/dashboard.png` | Saved Projects sidebar, readiness indicators, and workspace navigation shell |
| **Requirement Analysis** | `docs/screenshots/requirement-analysis.png` | Confirmed, unclear, missing, conflicting, and duplicate requirements with source quotes |
| **Project Brief** | `docs/screenshots/project-brief.png` | Editable 9-section project brief with Confirmed / To Be Confirmed badges & PDF export |
| **Clarifications Hub** | `docs/screenshots/clarifications.png` | Prioritized client clarification questions with response recording and resolution tracking |
| **Meeting Intelligence** | `docs/screenshots/meeting-intelligence.png` | Transcript upload, speaker-grouped transcript viewer, gap detection & brief approval bar |
| **Scope Change Analyzer** | `docs/screenshots/scope-change-analyzer.png` | New client request comparison against approved scope and structured impact breakdown |
| **Project Knowledge** | `docs/screenshots/project-knowledge.png` | Knowledge Overview, AI citation-grounded search, Decisions, Action Items, and Timeline |

---

## 16. Project Roadmap

| Phase | Milestone | Status | Summary |
|---|---|---|---|
| **Phase 0** | **Foundation Stabilization** | **Completed** | Security headers, rate limiting, `scrypt` + HS256 JWT hardening, deduplication fields (`request_hash`, `transcript_hash`, `dedup_key`), log redaction. |
| **Phase 1** | **API & Frontend Integration** | **Completed** | Full PostgreSQL persistence via Drizzle ORM, URL state synchronization, project/brief/clarification CRUD, removal of unused legacy Firebase runtime dependencies. |
| **Phase 2** | **Meeting Intelligence & Live Capture** | **Implemented; Live Meeting UI Pending Manual Call Verification** | TXT/DOCX/PDF transcript analysis, chunked >30k processing, gap detection, Chrome Extension MV3 Side Panel, offline buffer, Meet/Zoom/Teams DOM adapters (Google Meet/Drive OAuth sync retired per simplification). |
| **Phase 3** | **Advanced AI Requirement Intelligence** | **Completed & Verified** | 8 requirement statuses, Deep Intelligence scan, ambiguity/conflict/duplicate/dependency analysis, acceptance criteria workflow, immutable `requirement_versions`, Scope Change Analyzer. |
| **Phase 4** | **Centralized Project Knowledge System** | **Completed & Verified** | Unified project knowledge repository with batched SQL upserts, Knowledge Graph links, Decision History, Action Items & deadlines, chronological Timeline, and PostgreSQL FTS + Groq grounded search. |

---

## 17. Contribution Guidelines

1. Fork the repository and create a feature branch from `main` (`git checkout -b feat/your-feature`).
2. Inspect [src/db/schema.ts](src/db/schema.ts) and [src/config/env.ts](src/config/env.ts) before adding database columns or configuration keys; generate versioned Drizzle migrations with `npm run db:generate` when changing schema definitions.
3. Follow existing TypeScript strictness, Zod input validation, user-ownership scoping, and `sanitizeLogMeta` logging conventions.
4. Add or update unit/HTTP tests under `src/tests/` and run:
   ```bash
   npm run lint
   npm test
   npm run build
   ```
5. **Never commit secrets:** Keep `.env`, `.env.local`, API keys, passwords, and credential JSON files untracked.
6. Open a pull request summarizing the problem, implementation details, migrations (if any), and tests run.

---

## 18. License and Acknowledgements

- **License:** No `LICENSE` file is currently present in this repository. All rights remain reserved by the repository owner until an explicit open-source or commercial license is added.
- **Acknowledgements:** Built with [React](https://react.dev/), [Vite](https://vite.dev/), [Tailwind CSS](https://tailwindcss.com/), [Express](https://expressjs.com/), [Drizzle ORM](https://orm.drizzle.team/), [PostgreSQL](https://www.postgresql.org/), [Zod](https://zod.dev/), [Groq SDK](https://console.groq.com/), [Lucide Icons](https://lucide.dev/), [Motion](https://motion.dev/), [Mammoth](https://github.com/mwilliamson/mammoth.js), [unpdf](https://github.com/unjs/unpdf), and [jsPDF](https://github.com/parallax/jsPDF).
