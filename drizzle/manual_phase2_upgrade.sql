-- Safe, non-destructive Phase 2 upgrade SQL for existing PostgreSQL/Supabase databases.
-- Adds live meeting session metadata columns to `meetings` and creates `meeting_captions`
-- with unique `(meeting_id, caption_id)` deduplication index.

BEGIN;

ALTER TABLE "meetings" ADD COLUMN IF NOT EXISTS "client_session_id" text;
ALTER TABLE "meetings" ADD COLUMN IF NOT EXISTS "external_meeting_key" text;
ALTER TABLE "meetings" ADD COLUMN IF NOT EXISTS "capture_status" text DEFAULT 'idle';
ALTER TABLE "meetings" ADD COLUMN IF NOT EXISTS "last_synced_at" timestamp;
ALTER TABLE "meetings" ADD COLUMN IF NOT EXISTS "sync_error" text;
ALTER TABLE "meetings" ADD COLUMN IF NOT EXISTS "ended_at" timestamp;

CREATE UNIQUE INDEX IF NOT EXISTS "meetings_user_client_session_uidx"
  ON "meetings" USING btree ("user_id", "client_session_id");

CREATE TABLE IF NOT EXISTS "meeting_captions" (
  "id" serial PRIMARY KEY NOT NULL,
  "meeting_id" integer NOT NULL REFERENCES "meetings"("id") ON DELETE CASCADE,
  "caption_id" text NOT NULL,
  "dedup_key" text NOT NULL,
  "platform" text NOT NULL,
  "speaker_id" text,
  "speaker_name" text,
  "text" text NOT NULL,
  "timestamp" text,
  "captured_at" timestamp DEFAULT now() NOT NULL,
  "sequence_number" integer NOT NULL,
  "capture_status" text DEFAULT 'final' NOT NULL,
  "source_metadata" jsonb,
  "created_at" timestamp DEFAULT now() NOT NULL,
  "updated_at" timestamp DEFAULT now() NOT NULL
);

CREATE INDEX IF NOT EXISTS "meeting_captions_meeting_seq_idx"
  ON "meeting_captions" USING btree ("meeting_id", "sequence_number");

CREATE UNIQUE INDEX IF NOT EXISTS "meeting_captions_meeting_caption_uidx"
  ON "meeting_captions" USING btree ("meeting_id", "caption_id");

COMMIT;
