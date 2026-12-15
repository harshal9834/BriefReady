-- Safe, non-destructive Phase 0 upgrade SQL for existing PostgreSQL/Supabase databases
-- that already have the 13 base tables created prior to Drizzle migration tracking.
-- Run inside a transaction in a maintenance window after verifying there are no duplicate user emails:
--   SELECT lower(email), count(*) FROM users GROUP BY 1 HAVING count(*) > 1;

BEGIN;

ALTER TABLE "projects" ADD COLUMN IF NOT EXISTS "request_hash" text;
ALTER TABLE "requirements" ADD COLUMN IF NOT EXISTS "dedup_key" text;
ALTER TABLE "meetings" ADD COLUMN IF NOT EXISTS "transcript_hash" text;
ALTER TABLE "meeting_requirements" ADD COLUMN IF NOT EXISTS "dedup_key" text;
ALTER TABLE "requirement_gaps" ADD COLUMN IF NOT EXISTS "dedup_key" text;
ALTER TABLE "meeting_action_items" ADD COLUMN IF NOT EXISTS "dedup_key" text;
ALTER TABLE "meeting_clarification_questions" ADD COLUMN IF NOT EXISTS "dedup_key" text;

CREATE INDEX IF NOT EXISTS "brief_update_history_project_id_idx" ON "brief_update_history" USING btree ("project_id");
CREATE INDEX IF NOT EXISTS "clarification_questions_project_id_idx" ON "clarification_questions" USING btree ("project_id");
CREATE INDEX IF NOT EXISTS "meeting_action_items_meeting_id_idx" ON "meeting_action_items" USING btree ("meeting_id");
CREATE UNIQUE INDEX IF NOT EXISTS "meeting_action_items_dedup_uidx" ON "meeting_action_items" USING btree ("meeting_id", "dedup_key");
CREATE INDEX IF NOT EXISTS "meeting_clarification_questions_meeting_id_idx" ON "meeting_clarification_questions" USING btree ("meeting_id");
CREATE UNIQUE INDEX IF NOT EXISTS "meeting_clarification_questions_dedup_uidx" ON "meeting_clarification_questions" USING btree ("meeting_id", "dedup_key");
CREATE INDEX IF NOT EXISTS "meeting_requirements_meeting_id_idx" ON "meeting_requirements" USING btree ("meeting_id");
CREATE UNIQUE INDEX IF NOT EXISTS "meeting_requirements_dedup_uidx" ON "meeting_requirements" USING btree ("meeting_id", "dedup_key");
CREATE INDEX IF NOT EXISTS "meetings_user_id_idx" ON "meetings" USING btree ("user_id");
CREATE INDEX IF NOT EXISTS "meetings_project_id_idx" ON "meetings" USING btree ("project_id");
CREATE UNIQUE INDEX IF NOT EXISTS "meetings_user_transcript_hash_uidx" ON "meetings" USING btree ("user_id", "transcript_hash");
CREATE INDEX IF NOT EXISTS "projects_user_id_idx" ON "projects" USING btree ("user_id");
CREATE UNIQUE INDEX IF NOT EXISTS "projects_user_request_hash_uidx" ON "projects" USING btree ("user_id", "request_hash");
CREATE INDEX IF NOT EXISTS "requirement_gaps_meeting_id_idx" ON "requirement_gaps" USING btree ("meeting_id");
CREATE UNIQUE INDEX IF NOT EXISTS "requirement_gaps_dedup_uidx" ON "requirement_gaps" USING btree ("meeting_id", "dedup_key");
CREATE INDEX IF NOT EXISTS "requirements_project_id_idx" ON "requirements" USING btree ("project_id");
CREATE UNIQUE INDEX IF NOT EXISTS "requirements_project_dedup_uidx" ON "requirements" USING btree ("project_id", "dedup_key");
CREATE UNIQUE INDEX IF NOT EXISTS "users_email_uidx" ON "users" USING btree ("email");

COMMIT;
