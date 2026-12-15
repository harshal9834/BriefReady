-- Safe, non-destructive Phase 3 upgrade SQL for existing PostgreSQL/Supabase databases.
-- Extends `projects` and `requirements` with additive columns and creates Phase 3
-- requirement intelligence tables (versions, acceptance criteria, conflicts, duplicates,
-- dependency edges, and scope change reports).

BEGIN;

ALTER TABLE "projects" ADD COLUMN IF NOT EXISTS "intelligence_hash" text;

ALTER TABLE "requirements" ADD COLUMN IF NOT EXISTS "source_type" text DEFAULT 'client_message' NOT NULL;
ALTER TABLE "requirements" ADD COLUMN IF NOT EXISTS "source_author" text;
ALTER TABLE "requirements" ADD COLUMN IF NOT EXISTS "source_location" text;
ALTER TABLE "requirements" ADD COLUMN IF NOT EXISTS "confidence_score" integer DEFAULT 75 NOT NULL;
ALTER TABLE "requirements" ADD COLUMN IF NOT EXISTS "approval_status" text DEFAULT 'awaiting_review' NOT NULL;
ALTER TABLE "requirements" ADD COLUMN IF NOT EXISTS "is_ai_suggestion" boolean DEFAULT false NOT NULL;
ALTER TABLE "requirements" ADD COLUMN IF NOT EXISTS "version" integer DEFAULT 1 NOT NULL;
ALTER TABLE "requirements" ADD COLUMN IF NOT EXISTS "merged_into_requirement_id" integer;

CREATE TABLE IF NOT EXISTS "requirement_versions" (
  "id" serial PRIMARY KEY NOT NULL,
  "requirement_id" integer NOT NULL REFERENCES "requirements"("id") ON DELETE CASCADE,
  "project_id" integer NOT NULL REFERENCES "projects"("id") ON DELETE CASCADE,
  "version_number" integer NOT NULL,
  "title" text NOT NULL,
  "description" text NOT NULL,
  "status" text NOT NULL,
  "category" text NOT NULL,
  "approval_status" text NOT NULL,
  "source_quote" text,
  "changed_by_user_id" integer REFERENCES "users"("id") ON DELETE SET NULL,
  "changed_by_label" text,
  "change_reason" text,
  "diff_summary" jsonb,
  "created_at" timestamp DEFAULT now() NOT NULL
);

CREATE INDEX IF NOT EXISTS "requirement_versions_req_idx"
  ON "requirement_versions" USING btree ("requirement_id", "version_number");
CREATE INDEX IF NOT EXISTS "requirement_versions_project_idx"
  ON "requirement_versions" USING btree ("project_id");

CREATE TABLE IF NOT EXISTS "requirement_acceptance_criteria" (
  "id" serial PRIMARY KEY NOT NULL,
  "requirement_id" integer NOT NULL REFERENCES "requirements"("id") ON DELETE CASCADE,
  "project_id" integer NOT NULL REFERENCES "projects"("id") ON DELETE CASCADE,
  "criterion_text" text NOT NULL,
  "approval_status" text DEFAULT 'ai_suggested' NOT NULL,
  "is_ai_suggestion" boolean DEFAULT true NOT NULL,
  "edited_by_user_id" integer REFERENCES "users"("id") ON DELETE SET NULL,
  "dedup_key" text NOT NULL,
  "created_at" timestamp DEFAULT now() NOT NULL,
  "updated_at" timestamp DEFAULT now() NOT NULL
);

CREATE INDEX IF NOT EXISTS "req_ac_requirement_idx"
  ON "requirement_acceptance_criteria" USING btree ("requirement_id");
CREATE INDEX IF NOT EXISTS "req_ac_project_idx"
  ON "requirement_acceptance_criteria" USING btree ("project_id");
CREATE UNIQUE INDEX IF NOT EXISTS "req_ac_req_dedup_uidx"
  ON "requirement_acceptance_criteria" USING btree ("requirement_id", "dedup_key");

CREATE TABLE IF NOT EXISTS "requirement_conflicts" (
  "id" serial PRIMARY KEY NOT NULL,
  "project_id" integer NOT NULL REFERENCES "projects"("id") ON DELETE CASCADE,
  "requirement_a_id" integer REFERENCES "requirements"("id") ON DELETE SET NULL,
  "requirement_b_id" integer REFERENCES "requirements"("id") ON DELETE SET NULL,
  "source_a_text" text NOT NULL,
  "source_a_quote" text,
  "source_a_label" text NOT NULL,
  "source_b_text" text NOT NULL,
  "source_b_quote" text,
  "source_b_label" text NOT NULL,
  "explanation" text NOT NULL,
  "severity" text DEFAULT 'important' NOT NULL,
  "resolution_status" text DEFAULT 'open' NOT NULL,
  "resolution_note" text,
  "resolved_by_user_id" integer REFERENCES "users"("id") ON DELETE SET NULL,
  "dedup_key" text NOT NULL,
  "created_at" timestamp DEFAULT now() NOT NULL,
  "updated_at" timestamp DEFAULT now() NOT NULL
);

CREATE INDEX IF NOT EXISTS "req_conflicts_project_idx"
  ON "requirement_conflicts" USING btree ("project_id");
CREATE UNIQUE INDEX IF NOT EXISTS "req_conflicts_project_dedup_uidx"
  ON "requirement_conflicts" USING btree ("project_id", "dedup_key");

CREATE TABLE IF NOT EXISTS "requirement_duplicates" (
  "id" serial PRIMARY KEY NOT NULL,
  "project_id" integer NOT NULL REFERENCES "projects"("id") ON DELETE CASCADE,
  "primary_requirement_id" integer NOT NULL REFERENCES "requirements"("id") ON DELETE CASCADE,
  "duplicate_requirement_id" integer NOT NULL REFERENCES "requirements"("id") ON DELETE CASCADE,
  "similarity_reason" text NOT NULL,
  "similarity_score" integer DEFAULT 80 NOT NULL,
  "status" text DEFAULT 'pending' NOT NULL,
  "resolved_by_user_id" integer REFERENCES "users"("id") ON DELETE SET NULL,
  "dedup_key" text NOT NULL,
  "created_at" timestamp DEFAULT now() NOT NULL,
  "updated_at" timestamp DEFAULT now() NOT NULL
);

CREATE INDEX IF NOT EXISTS "req_duplicates_project_idx"
  ON "requirement_duplicates" USING btree ("project_id");
CREATE UNIQUE INDEX IF NOT EXISTS "req_duplicates_project_dedup_uidx"
  ON "requirement_duplicates" USING btree ("project_id", "dedup_key");

CREATE TABLE IF NOT EXISTS "requirement_dependencies" (
  "id" serial PRIMARY KEY NOT NULL,
  "project_id" integer NOT NULL REFERENCES "projects"("id") ON DELETE CASCADE,
  "parent_requirement_id" integer REFERENCES "requirements"("id") ON DELETE SET NULL,
  "dependent_requirement_id" integer REFERENCES "requirements"("id") ON DELETE SET NULL,
  "parent_title" text NOT NULL,
  "dependent_title" text NOT NULL,
  "dependency_type" text DEFAULT 'depends_on' NOT NULL,
  "reason" text NOT NULL,
  "is_ai_suggestion" boolean DEFAULT true NOT NULL,
  "approval_status" text DEFAULT 'ai_suggested' NOT NULL,
  "dedup_key" text NOT NULL,
  "created_at" timestamp DEFAULT now() NOT NULL
);

CREATE INDEX IF NOT EXISTS "req_deps_project_idx"
  ON "requirement_dependencies" USING btree ("project_id");
CREATE UNIQUE INDEX IF NOT EXISTS "req_deps_project_dedup_uidx"
  ON "requirement_dependencies" USING btree ("project_id", "dedup_key");

CREATE TABLE IF NOT EXISTS "scope_change_reports" (
  "id" serial PRIMARY KEY NOT NULL,
  "project_id" integer NOT NULL REFERENCES "projects"("id") ON DELETE CASCADE,
  "user_id" integer NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
  "request_text" text NOT NULL,
  "request_hash" text NOT NULL,
  "new_feature_title" text NOT NULL,
  "new_feature_description" text NOT NULL,
  "original_scope_refs" jsonb DEFAULT '[]'::jsonb NOT NULL,
  "affected_requirements" jsonb DEFAULT '[]'::jsonb NOT NULL,
  "new_dependencies" jsonb DEFAULT '[]'::jsonb NOT NULL,
  "technical_impact" text NOT NULL,
  "timeline_impact" text NOT NULL,
  "cost_impact" text NOT NULL,
  "risks" jsonb DEFAULT '[]'::jsonb NOT NULL,
  "clarification_questions" jsonb DEFAULT '[]'::jsonb NOT NULL,
  "approval_status" text DEFAULT 'awaiting_review' NOT NULL,
  "reviewed_by_user_id" integer REFERENCES "users"("id") ON DELETE SET NULL,
  "review_note" text,
  "created_at" timestamp DEFAULT now() NOT NULL,
  "updated_at" timestamp DEFAULT now() NOT NULL
);

CREATE INDEX IF NOT EXISTS "scope_changes_project_idx"
  ON "scope_change_reports" USING btree ("project_id");
CREATE UNIQUE INDEX IF NOT EXISTS "scope_changes_project_hash_uidx"
  ON "scope_change_reports" USING btree ("project_id", "request_hash");

COMMIT;
