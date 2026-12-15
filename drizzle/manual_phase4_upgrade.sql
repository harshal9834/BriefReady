-- Phase 4 Centralized Project Knowledge System Migration (Idempotent, Non-Destructive)
BEGIN;

-- 1. Extend projects with optional project knowledge metadata
ALTER TABLE projects ADD COLUMN IF NOT EXISTS client_name text;
ALTER TABLE projects ADD COLUMN IF NOT EXISTS target_timeline text;
ALTER TABLE projects ADD COLUMN IF NOT EXISTS budget_info text;

-- 2. Extend meeting_action_items for project linking, deadlines, priorities, and statuses
ALTER TABLE meeting_action_items ALTER COLUMN meeting_id DROP NOT NULL;
ALTER TABLE meeting_action_items ADD COLUMN IF NOT EXISTS project_id integer;
ALTER TABLE meeting_action_items ADD COLUMN IF NOT EXISTS requirement_id integer;
ALTER TABLE meeting_action_items ADD COLUMN IF NOT EXISTS due_date_iso text;
ALTER TABLE meeting_action_items ADD COLUMN IF NOT EXISTS needs_deadline_clarification boolean DEFAULT false NOT NULL;
ALTER TABLE meeting_action_items ADD COLUMN IF NOT EXISTS priority text DEFAULT 'medium' NOT NULL;
ALTER TABLE meeting_action_items ADD COLUMN IF NOT EXISTS status text DEFAULT 'pending' NOT NULL;
ALTER TABLE meeting_action_items ADD COLUMN IF NOT EXISTS is_ai_suggestion boolean DEFAULT true NOT NULL;
ALTER TABLE meeting_action_items ADD COLUMN IF NOT EXISTS updated_at timestamp DEFAULT now() NOT NULL;

DO $$ BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'meeting_action_items_project_id_projects_id_fk'
  ) THEN
    ALTER TABLE meeting_action_items
      ADD CONSTRAINT meeting_action_items_project_id_projects_id_fk
      FOREIGN KEY (project_id) REFERENCES public.projects(id) ON DELETE CASCADE;
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'meeting_action_items_requirement_id_requirements_id_fk'
  ) THEN
    ALTER TABLE meeting_action_items
      ADD CONSTRAINT meeting_action_items_requirement_id_requirements_id_fk
      FOREIGN KEY (requirement_id) REFERENCES public.requirements(id) ON DELETE SET NULL;
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS meeting_action_items_project_id_idx ON meeting_action_items (project_id);

-- Backfill project_id for any existing linked meeting action items
UPDATE meeting_action_items mai
SET project_id = m.project_id
FROM meetings m
WHERE mai.meeting_id = m.id
  AND mai.project_id IS NULL
  AND m.project_id IS NOT NULL;

-- 3. Phase 4 Tables
CREATE TABLE IF NOT EXISTS project_knowledge_items (
  id serial PRIMARY KEY NOT NULL,
  project_id integer NOT NULL REFERENCES public.projects(id) ON DELETE CASCADE,
  source_type text NOT NULL,
  source_record_id integer,
  title text NOT NULL,
  content text NOT NULL,
  source_quote text,
  source_author text,
  source_location text,
  approval_status text DEFAULT 'awaiting_review' NOT NULL,
  is_ai_suggestion boolean DEFAULT false NOT NULL,
  confidence_score integer DEFAULT 80 NOT NULL,
  metadata_json jsonb DEFAULT '{}'::jsonb NOT NULL,
  dedup_key text NOT NULL,
  created_at timestamp DEFAULT now() NOT NULL,
  updated_at timestamp DEFAULT now() NOT NULL
);

CREATE INDEX IF NOT EXISTS pki_project_source_idx ON project_knowledge_items (project_id, source_type);
CREATE UNIQUE INDEX IF NOT EXISTS pki_project_dedup_uidx ON project_knowledge_items (project_id, dedup_key);
CREATE INDEX IF NOT EXISTS pki_fts_idx ON project_knowledge_items USING gin (
  to_tsvector('english', coalesce(title, '') || ' ' || coalesce(content, '') || ' ' || coalesce(source_quote, ''))
);

CREATE TABLE IF NOT EXISTS project_knowledge_links (
  id serial PRIMARY KEY NOT NULL,
  project_id integer NOT NULL REFERENCES public.projects(id) ON DELETE CASCADE,
  source_kind text NOT NULL,
  source_id integer,
  source_label text NOT NULL,
  relation_type text NOT NULL,
  target_kind text NOT NULL,
  target_id integer,
  target_label text NOT NULL,
  is_ai_suggestion boolean DEFAULT true NOT NULL,
  approval_status text DEFAULT 'ai_suggested' NOT NULL,
  dedup_key text NOT NULL,
  created_at timestamp DEFAULT now() NOT NULL
);

CREATE INDEX IF NOT EXISTS pkl_project_idx ON project_knowledge_links (project_id);
CREATE UNIQUE INDEX IF NOT EXISTS pkl_project_dedup_uidx ON project_knowledge_links (project_id, dedup_key);

CREATE TABLE IF NOT EXISTS project_decisions (
  id serial PRIMARY KEY NOT NULL,
  project_id integer NOT NULL REFERENCES public.projects(id) ON DELETE CASCADE,
  title text NOT NULL,
  description text NOT NULL,
  decision_type text DEFAULT 'scope' NOT NULL,
  status text DEFAULT 'pending' NOT NULL,
  related_requirement_id integer REFERENCES public.requirements(id) ON DELETE SET NULL,
  source_type text DEFAULT 'manual' NOT NULL,
  source_meeting_id integer REFERENCES public.meetings(id) ON DELETE SET NULL,
  source_ref text NOT NULL,
  source_quote text,
  decision_maker text,
  reason text,
  superseded_by_decision_id integer,
  version integer DEFAULT 1 NOT NULL,
  is_ai_suggestion boolean DEFAULT false NOT NULL,
  dedup_key text NOT NULL,
  decided_at timestamp,
  created_at timestamp DEFAULT now() NOT NULL,
  updated_at timestamp DEFAULT now() NOT NULL
);

CREATE INDEX IF NOT EXISTS pd_project_status_idx ON project_decisions (project_id, status);
CREATE UNIQUE INDEX IF NOT EXISTS pd_project_dedup_uidx ON project_decisions (project_id, dedup_key);

CREATE TABLE IF NOT EXISTS project_decision_history (
  id serial PRIMARY KEY NOT NULL,
  decision_id integer NOT NULL REFERENCES public.project_decisions(id) ON DELETE CASCADE,
  project_id integer NOT NULL REFERENCES public.projects(id) ON DELETE CASCADE,
  version_number integer NOT NULL,
  title text NOT NULL,
  description text NOT NULL,
  status text NOT NULL,
  reason text,
  changed_by_label text,
  created_at timestamp DEFAULT now() NOT NULL
);

CREATE INDEX IF NOT EXISTS pdh_decision_idx ON project_decision_history (decision_id, version_number);
CREATE INDEX IF NOT EXISTS pdh_project_idx ON project_decision_history (project_id);

CREATE TABLE IF NOT EXISTS project_activity_events (
  id serial PRIMARY KEY NOT NULL,
  project_id integer NOT NULL REFERENCES public.projects(id) ON DELETE CASCADE,
  event_type text NOT NULL,
  title text NOT NULL,
  description text,
  actor_label text,
  source_type text,
  related_entity_kind text,
  related_entity_id integer,
  dedup_key text NOT NULL,
  occurred_at timestamp DEFAULT now() NOT NULL
);

CREATE INDEX IF NOT EXISTS pae_project_time_idx ON project_activity_events (project_id, occurred_at);
CREATE UNIQUE INDEX IF NOT EXISTS pae_project_dedup_uidx ON project_activity_events (project_id, dedup_key);

COMMIT;
