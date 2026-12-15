# BriefReady

**Turn Unclear Client Requests & Meetings into Clear, Build-Ready Project Briefs.**

BriefReady is a full-stack AI-powered project requirement clarification and meeting intelligence platform built with React 19, Express, TypeScript, PostgreSQL (Drizzle ORM), scrypt + HS256 JWT authentication, and the Groq LLM API.

---

## Core Modules

1. **AI Requirement Intelligence Engine (Phase 1 + Phase 3)** — Extracts requirements across 8 explicit statuses (`confirmed`, `approved`, `unclear`, `missing`, `conflicting`, `duplicate`, `proposed`, `rejected`) with source attribution (`sourceType`, `sourceAuthor`, `sourceLocation`, `confidenceScore`), programmatic verbatim quote verification (`findExactSourceQuote`), ambiguity detection, cross-source conflict detection (against meeting transcripts and brief items), semantic duplicate resolution, testable acceptance criteria (`isAiSuggestion: true`), dependency mapping, scope change impact analysis, immutable version history (`requirement_versions`), and human-in-the-loop approvals.
2. **Editable 9-Section Project Brief** — Generates and persists a structured project brief in PostgreSQL with explicit `Confirmed`, `To Be Confirmed`, and `AI Suggestion` labels, clipboard export, multi-page PDF download (`jsPDF`), and audit history.
3. **Client Clarification Hub** — Prioritizes questions (`Critical`, `Important`, `Optional`) with resolution tracking, client answers, manual requirement updates, and automatic brief synchronization.
4. **BriefReady Meeting Intelligence** — Upload post-meeting transcripts in **TXT**, **DOCX**, or **PDF** format (up to 5 MB with participant consent) or capture live captions via the **BriefReady Chrome Extension** to extract:
   - **Confirmed Requirements** (strictly backed by verbatim transcript quotes, with speaker & timestamp when present)
   - **Discussed but Not Finalized** items
   - **Missing Requirements** (explicitly marked as AI suggestions, never fabricated quotes)
   - **Unclear Requirements** & **Conflicting Requirements**
   - **Action Items** (task, owner, deadline, and supporting quote)
   - **Requirement Gap Detection** comparing the meeting semantically against a linked BriefReady project brief
   - **Human-Approved Brief Updates** — Users explicitly review and select which confirmed scope items, unresolved decisions, or clarification questions to merge into an existing brief without overwriting existing entries or original client requests, recorded in `brief_update_history`.
5. **Centralized Project Knowledge System (Phase 4)** — Unifies every project's client request, extracted requirements, linked meeting transcripts, clarification Q&As, approved briefs, decisions, scope changes, action items/deadlines, and timeline history into one PostgreSQL-backed searchable knowledge hub (`to_tsvector` + GIN index + Groq grounded answer synthesis with verified quotes & timestamps).

---

## Local Development Setup

### Prerequisites
- **Node.js 22+** and **npm**
- **PostgreSQL 14+** (local PostgreSQL or managed PostgreSQL / Supabase)
- **Groq API Key** from [Groq Console](https://console.groq.com/keys) (required only for live AI analysis endpoints)

### 1. Install Dependencies
```bash
npm install --legacy-peer-deps
```
*(Note: `--legacy-peer-deps` resolves Vite 8 optional peer dependency ranges, matching `Dockerfile`.)*

### 2. Configure Environment Variables
Copy the safe templates and populate your local values (neither `.env` nor `.env.local` is tracked by Git):

```bash
cp .env.example .env
cp .env.local.example .env.local
```

Generate a strong `JWT_SECRET` (at least 32 characters):
```bash
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

### 3. Database Setup & Migrations
- For a **fresh PostgreSQL / Supabase database**, apply the versioned Drizzle migrations in `drizzle/`:
  ```bash
  npm run db:migrate
  ```
- When changing `src/db/schema.ts`, generate a new versioned migration:
  ```bash
  npm run db:generate
  ```
- For an **existing pre-migration database**, inspect and apply `drizzle/manual_phase0_existing_db_upgrade.sql` (Phase 0 columns/indexes), `drizzle/manual_phase2_upgrade.sql` (Phase 2 live session columns and `meeting_captions`), `drizzle/manual_phase3_upgrade.sql` (Phase 3 requirement intelligence tables, columns, and indexes), and `drizzle/manual_phase4_upgrade.sql` (Phase 4 knowledge items, graph links, decisions + decision history, timeline events, project metadata, and GIN full-text index) inside a maintenance transaction.

### 4. Start Frontend & Backend
In development, a single command starts the Express API server and attaches Vite dev middleware on `PORT` (default `3000`):
```bash
npm run dev
```

For production builds and server startup:
```bash
npm run build   # Builds frontend assets into dist/
npm run start   # Serves dist/ and /api on port 3000
```

---

## Complete Environment Variable Reference

### Backend Variables (`.env` — Server-Only, Never Expose to Frontend)

| Variable | Required | Default | Service / Usage | Notes |
|---|---|---|---|---|
| `PORT` | No | `3000` | Express HTTP server (`server.ts`) | Valid integer `1..65535`. |
| `NODE_ENV` | No | `development` | `server.ts`, `logger.ts`, `env.ts` | Set `production` to serve `dist/` and emit JSON logs. |
| `APP_URL` | No | `undefined` | `vite.config.ts`, `env.ts` | Public base URL; hostname added to Vite `allowedHosts`. |
| `GROQ_API_KEY` | For AI | `undefined` | `groqService.ts`, `meetingAnalysisService.ts` | Server starts without it, but AI routes return `503`. |
| `GROQ_MODEL` | No | `llama-3.3-70b-versatile` | `groqService.ts` | Supported Groq chat completion model ID. |
| `JWT_SECRET` | **Yes** | — | `jwt.ts`, `auth.ts` | Must be `>= 32` characters; server exits if missing/weak. |
| `JWT_EXPIRES_IN` | No | `7d` | `jwt.ts`, `env.ts` | Seconds (e.g. `3600`) or `<n><s|m|h|d>`. |
| `DATABASE_URL` | **Yes*** | — | `src/db/index.ts`, `drizzle.config.ts` | Standard PostgreSQL / Supabase URI. (*Required if `SQL_*` not set.) |
| `SQL_HOST` | **Yes*** | — | `src/db/index.ts`, `drizzle.config.ts` | PostgreSQL hostname (*required if `DATABASE_URL` omitted). |
| `SQL_PORT` | No | `5432` | `src/db/index.ts`, `drizzle.config.ts` | PostgreSQL port. |
| `SQL_USER` | **Yes*** | — | `src/db/index.ts` | Application DB role (*required if `DATABASE_URL` omitted). |
| `SQL_PASSWORD` | **Yes*** | — | `src/db/index.ts` | Application DB password (never logged). |
| `SQL_DB_NAME` | **Yes*** | — | `src/db/index.ts`, `drizzle.config.ts` | Target database name (e.g. `briefready` or `postgres`). |
| `SQL_SSL` | No | `false` | `src/db/index.ts`, `drizzle.config.ts` | Set `true` (strict cert verification) or `no-verify` for managed TLS (e.g. Supabase). |
| `SQL_ADMIN_USER` | No | `SQL_USER` | `drizzle.config.ts` | Optional elevated DB user for schema migrations (`drizzle-kit`). Not a Supabase built-in variable. |
| `SQL_ADMIN_PASSWORD` | No | `SQL_PASSWORD` | `drizzle.config.ts` | Optional elevated DB password for `drizzle-kit`. |

### Platform / Tooling Variables
- `RENDER` / `RENDER_EXTERNAL_HOSTNAME` — Auto-populated by Render hosting; enables production bundle serving and Vite host allowlisting.
- `DISABLE_HMR` — Set `true` to disable Vite HMR file watching in headless/studio environments.

---

## Firebase & Secret Management Status

- **Firebase is NOT used in the runtime.** Unused starter dependencies (`firebase`, `firebase-admin`, and `@google/genai`) were removed from `package.json` in Phase 1. Authentication uses PostgreSQL + `scrypt` password hashes + HS256 JWTs (`src/lib/jwt.ts`, `src/routes/auth.ts`).
- **Git History Security Advisory:** Earlier commit `49286d4` included `firebase-applet-config.json`, `src/lib/firebase.ts`, and `src/lib/firebase-admin.ts` (later deleted in commit `7bab106`). If commit `49286d4` was ever pushed to a remote repository, rotate or revoke any Firebase project keys from that file and consider rewriting Git history (`git filter-repo`).
- `.env*` secret files and service account JSON patterns are excluded via `.gitignore` and `.dockerignore`.

---

## Docker Deployment

Build and run the multi-stage container (`node:22-slim`, non-root `node` user) with runtime secrets supplied via `--env-file` or platform Secret Manager (never baked into the image):

```bash
docker build -t briefready .
docker run --rm -p 3000:3000 --env-file .env -e NODE_ENV=production briefready
```

---

## Test Execution & Verification

```bash
npm run lint     # TypeScript type-checking (tsc --noEmit)
npm test         # Runs all unit & HTTP middleware tests in src/tests/*.test.ts
npm run build    # Verifies production Vite bundle compilation
```

Note: Live PostgreSQL repository queries and live Groq API calls require network access and valid `.env` credentials; unit and HTTP validation suites mock external Groq/DB boundaries so they run offline deterministically.

---

## Meeting Integrations (Manual Upload & Chrome Extension)

1. **Manual Transcript Upload (`POST /api/meetings/upload`)**: Upload post-meeting `.txt`, `.docx`, or `.pdf` transcripts (max 5 MB) with participant consent confirmation for Groq requirement extraction and gap detection.
2. **BriefReady Chrome Extension (`chrome-extension/`, Manifest V3)**: Load unpacked via `chrome://extensions` (Developer Mode → Load unpacked). Opens a Side Panel beside Google Meet (`meet.google.com`), Zoom Web (`*.zoom.us`), or Microsoft Teams Web (`teams.microsoft.com` / `teams.live.com`). See [chrome-extension/README.md](chrome-extension/README.md).

---

## REST API Inventory

### Health & Authentication
- `GET /api/health` *(public)* — Returns `{ status: 'ok', groqConfigured: boolean }`.
- `POST /api/auth/register` *(public, rate-limited)* — Creates user account with scrypt password hash; returns `{ token, user }`.
- `POST /api/auth/login` *(public, rate-limited)* — Verifies credentials; returns `{ token, user }`.
- `GET /api/auth/me` *(Bearer JWT)* — Returns authenticated user profile.
- `POST /api/auth/token` *(Bearer JWT)* — Issues a 1-hour Bearer JWT for Chrome Extension use.

### Requirement Analysis, Projects & Briefs *(Bearer JWT, user-scoped)*
- `POST /api/analyze` *(rate-limited, idempotent by normalized request hash)* — Analyzes client request via Groq (SSE or JSON) and persists project, requirements, clarifications, and 9-section brief.
- `GET /api/projects`, `POST /api/projects`, `GET /api/projects/:projectId`, `PUT /api/projects/:projectId`, `DELETE /api/projects/:projectId`
- `GET /api/projects/:projectId/requirements` *(optional `?status=...` supporting all 8 classifications)*, `POST /api/projects/:projectId/requirements` *(duplicate guarded -> `409`, creates `requirement_versions` v1)*
- `GET /api/projects/:projectId/requirements/:requirementId`, `PATCH /api/projects/:projectId/requirements/:requirementId` *(records immutable diff version in `requirement_versions`)*, `DELETE /api/projects/:projectId/requirements/:requirementId`
- `GET /api/projects/:projectId/gaps` — Lists all requirement gaps detected across meetings linked to the project.
- `GET /api/projects/:projectId/brief`, `PUT /api/projects/:projectId/brief`
- `POST /api/projects/:projectId/clarifications` — Updates clarification answer/resolution, optionally updates linked requirement, recalculates readiness, and syncs `briefs.client_clarification_questions`.

### Phase 3 Requirement Intelligence *(Bearer JWT, user-scoped)*
- `GET /api/projects/:projectId/intelligence` — Returns live project intelligence snapshot (requirements, acceptance criteria, conflicts, duplicates, dependency edges, scope change reports, and dashboard summary counts).
- `POST /api/projects/:projectId/intelligence/analyze` *(rate-limited, cached via `projects.intelligence_hash` unless `{ force: true }`)* — Runs Groq deep intelligence scan across the original request, requirements, brief, resolved clarifications, and linked meeting transcripts to detect ambiguities, cross-source conflicts, duplicates, and dependency edges.
- `POST /api/projects/:projectId/requirements/:requirementId/acceptance-criteria` *(rate-limited, cached unless `{ force: true }`)* — Generates testable acceptance criteria tagged as `ai_suggested`.
- `PATCH /api/projects/:projectId/acceptance-criteria/:criterionId` — Edits text or sets human approval status (`ai_suggested` | `approved` | `rejected`).
- `POST /api/projects/:projectId/requirements/:requirementId/decision` — Human-in-the-loop workflow (`approve` | `reject` | `propose` | `reset_review`) with reason and immutable `requirement_versions` logging.
- `GET /api/projects/:projectId/requirements/:requirementId/history` — Returns chronological version history with field-level `diff_summary`.
- `PATCH /api/projects/:projectId/conflicts/:conflictId` — Resolves cross-source conflicts (`resolved_keep_a` | `resolved_keep_b` | `resolved_merged` | `dismissed`) without silently erasing quotes.
- `PATCH /api/projects/:projectId/duplicates/:duplicateId` — Merges semantic duplicate candidates while preserving both quotes in history, retains them separate, or rejects the suggestion.
- `PATCH /api/projects/:projectId/dependencies/:dependencyId` — Approves or rejects AI-suggested dependency edges.
- `POST /api/projects/:projectId/scope-changes` *(rate-limited, deduplicated per request hash)* — Evaluates a new client request against approved scope, returning affected requirements, new dependencies, technical/timeline/cost impacts (without fabricating estimates), risks, and clarification questions.
- `PATCH /api/projects/:projectId/scope-changes/:reportId` — Human approval/rejection of a scope change report; only adds a requirement to approved project scope when explicitly approved.

### Meeting Intelligence *(Bearer JWT, user-scoped)*
- `GET /api/meetings/providers` — Lists active transcript ingestion providers (Manual Transcript Upload and BriefReady Chrome Extension).
- `POST /api/meetings/upload` *(rate-limited, idempotent by scoped transcript hash)* — Multipart upload (`.txt`, `.docx`, `.pdf`, max 5 MB) with magic-byte verification and consent validation.
- `POST /api/meetings/ingest` *(rate-limited, 512 KB JSON limit, idempotent)* — JSON transcript ingestion for Chrome Extension manual-notes fallback.
- `POST /api/meetings/sessions` *(rate-limited, idempotent by `(userId, clientSessionId)`)* — Creates or resumes a live meeting capture session.
- `POST /api/meetings/:meetingId/captions` *(batch up to 100 captions, idempotent by `(meetingId, captionId)`)* — Synchronizes incremental captions, preserves sequence order and speaker attribution, updates `meeting_transcripts`, and returns accepted/existing/rejected IDs.
- `GET /api/meetings/:meetingId/captions` *(paginated `?afterSeq=0&limit=500`)* — Fetches chronological caption segments for long meetings.
- `POST /api/meetings/:meetingId/complete` — Finalizes a live meeting (`completed` or `interrupted`) and optionally triggers Groq analysis (reusing existing analysis unless `forceReanalyze: true`).
- `POST /api/meetings/:meetingId/analyze` *(rate-limited)* — Runs Groq meeting analysis (with chunked processing for transcripts `> 30,000` chars) and brief gap detection (SSE or JSON), preserving prior question answers on re-analysis.
- `GET /api/meetings`, `GET /api/meetings/:meetingId`, `DELETE /api/meetings/:meetingId`
- `GET /api/meetings/:meetingId/analysis`, `GET /api/meetings/:meetingId/gaps`, `PATCH /api/meetings/:meetingId/gaps/:gapId` *(updates status: `open` | `applied` | `dismissed`)*
- `GET /api/meetings/:meetingId/questions`, `PUT /api/meetings/:meetingId/questions/:questionId`, `DELETE /api/meetings/:meetingId/questions/:questionId`
- `POST /api/meetings/:meetingId/apply-updates` — Applies user-approved requirements, gaps, and questions to a linked BriefReady project brief and logs an entry in `brief_update_history`.

### Phase 4 Centralized Project Knowledge *(Bearer JWT, user-scoped)*
- `GET /api/projects/:projectId/knowledge` *(optional `?sourceType=...`)* — Synchronizes and returns overview metrics, filterable knowledge items, knowledge graph links, decision history, action items, timeline events, and project context (`clientName`, `targetTimeline`, `budgetInfo`).
- `POST /api/projects/:projectId/knowledge/sync` — Idempotently synchronizes linked meetings, requirements, scope changes, decisions, clarifications, and action items into the project knowledge base without overwriting human approvals.
- `PATCH /api/projects/:projectId/knowledge/meta` — Updates authorized project context (`clientName`, `targetTimeline`, `budgetInfo`).
- `POST /api/projects/:projectId/knowledge/items` — Adds a document or client message to the knowledge base, optionally running Groq extraction into `proposed` requirements, `pending` decisions, action items, and clarifications.
- `POST /api/projects/:projectId/knowledge/search` — Runs project-scoped PostgreSQL Full-Text Search + hybrid ranking + Groq grounded Q&A synthesis with verbatim citations and timestamps (`grounded: false` when unsupported).
- `POST /api/projects/:projectId/knowledge/links` — Creates relational Project Knowledge Graph links between requirements, meetings, clarifications, decisions, action items, and scope changes.
- `POST /api/projects/:projectId/decisions`, `PATCH /api/projects/:projectId/decisions/:decisionId` (`approve` | `reject` | `supersede` | `reset_pending` | `edit`), `GET /api/projects/:projectId/decisions/:decisionId/history` — Manages decisions with immutable version history (`project_decision_history`).
- `POST /api/projects/:projectId/action-items`, `PATCH /api/projects/:projectId/action-items/:actionItemId` — Tracks owners, deadlines (`YYYY-MM-DD` relative date resolution or `"Clarify exact due date"`), priorities, and completion statuses (`pending` | `in_progress` | `completed` | `blocked`).

---

## Frontend Modularization & URL State (Phase 1 & Phase 2)

- **URL State Synchronization (`src/lib/urlState.ts`, `src/hooks/useUrlState.ts`)**: Uses the browser History API (`pushState` / `replaceState` / `popstate`) and `URLSearchParams` to persist workspace mode (`/workspace`), active view (`analysis`, `brief`, `clarifications`, `meetings`), selected `projectId` / `meetingId`, and view-specific filters (`reqStatus`, `reqCategory`, `cPriority`, `cState`, `mTab`, `mGapStatus`) across refreshes, direct deep links, and Back/Forward navigation, while stripping view-irrelevant query params and handling invalid/missing IDs safely.
- **Meeting Intelligence Feature Module (`src/features/meeting-intelligence/`)**:
  - `pages/MeetingIntelligencePage.tsx` — Composes the workspace view and refreshes active live sessions cleanly.
  - `components/` — `MeetingHeader.tsx`, `MeetingStatus.tsx` (lifecycle badges, sync telemetry, error display), `MeetingList.tsx`, `TranscriptViewer.tsx` (chronological speaker-grouped windowed viewer), `MeetingAnalysis.tsx`, `ActionItems.tsx`, `MeetingGapsSection.tsx`, `MeetingQuestionsSection.tsx`, `BriefApprovalBar.tsx`.
  - `hooks/` — `useMeetings.ts` (API mutations, silent live refresh, and meeting lifecycle state) and `useMeetingAnalysis.ts` (filters, drawer/quote selection, approval checkboxes).
  - `services/meetingService.ts` — Feature-scoped re-exports and wrappers over `src/lib/meetingsApi.ts`.
  - `types/meeting.types.ts` and `utils/meetingFormatters.ts` — Shared types, status metadata, speaker turn grouping, and CSV helpers.

- **Requirement Intelligence Feature Module (`src/features/requirement-intelligence/`)**:
  - `RequirementIntelligenceDashboard.tsx` — Summary metrics, Deep Intelligence scan trigger, cache status, and quick panel switching.
  - `RequirementIntelExtras.tsx` — Per-requirement metadata badges, human Approve/Reject decisions, inline Acceptance Criteria editor/approvals, and Version History diff viewer.
  - `ConflictsAndDuplicatesPanel.tsx` — Side-by-side cross-source conflict resolution and semantic duplicate merging with quote preservation.
  - `DependencyGraphPanel.tsx` — Grouped parent-to-dependent visual map with AI suggestion badges and confirmation controls.
  - `ScopeChangePanel.tsx` — Scope change submission form, structured impact analysis breakdown, and human approval workflow.

- **Project Knowledge Feature Module (`src/features/project-knowledge/`)**:
  - `ProjectKnowledgePage.tsx` — Knowledge Overview metrics, Client/Timeline/Budget editor, Sync button, and workspace tabs.
  - `KnowledgeSearchPanel.tsx` — Project-scoped AI search with verified source quotes, timestamps, and explicit ungrounded fallback.
  - `KnowledgeExplorerPanel.tsx` — Source-type filter explorer, document/client message ingestion, and relational Knowledge Graph explorer.
  - `DecisionsPanel.tsx` — Decision creation, Approve/Reject/Supersede actions, and immutable version history viewer.
  - `ActionItemsPanel.tsx` — Deadline resolution (`YYYY-MM-DD` / ambiguous clarification indicator) and live status tracking.
  - `ProjectTimelinePanel.tsx` — Unified chronological audit timeline linking back to workspace records.

---

## Known Limitations (Post-Phase 4)

- Live browser platform verification on live Google Meet, Zoom Web, and Teams Web accounts requires manual interactive browser sessions with authorized meeting accounts; automated tests verify DOM adapters using representative DOM fixtures.
- Project Knowledge search combines PostgreSQL native full-text search (`to_tsvector` + GIN index), deterministic hybrid token ranking, and Groq structured synthesis rather than dense pgvector cosine embeddings (Groq exposes chat/reasoning models without a separate embedding endpoint; pgvector `0.8.2` is available on Supabase if a dedicated embedding service is added later).
- `metadata.json` still retains an AI Studio capability metadata tag (`MAJOR_CAPABILITY_SERVER_SIDE_GEMINI_API`), although `@google/genai` has been uninstalled from `package.json`.
- Client-facing read-only external share portals remain out of scope for Phase 4.
