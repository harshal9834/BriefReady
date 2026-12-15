CREATE TABLE "meeting_captions" (
	"id" serial PRIMARY KEY NOT NULL,
	"meeting_id" integer NOT NULL,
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
--> statement-breakpoint
ALTER TABLE "meetings" ADD COLUMN "client_session_id" text;--> statement-breakpoint
ALTER TABLE "meetings" ADD COLUMN "external_meeting_key" text;--> statement-breakpoint
ALTER TABLE "meetings" ADD COLUMN "capture_status" text DEFAULT 'idle';--> statement-breakpoint
ALTER TABLE "meetings" ADD COLUMN "last_synced_at" timestamp;--> statement-breakpoint
ALTER TABLE "meetings" ADD COLUMN "sync_error" text;--> statement-breakpoint
ALTER TABLE "meetings" ADD COLUMN "ended_at" timestamp;--> statement-breakpoint
ALTER TABLE "meeting_captions" ADD CONSTRAINT "meeting_captions_meeting_id_meetings_id_fk" FOREIGN KEY ("meeting_id") REFERENCES "public"."meetings"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "meeting_captions_meeting_seq_idx" ON "meeting_captions" USING btree ("meeting_id","sequence_number");--> statement-breakpoint
CREATE UNIQUE INDEX "meeting_captions_meeting_caption_uidx" ON "meeting_captions" USING btree ("meeting_id","caption_id");--> statement-breakpoint
CREATE UNIQUE INDEX "meetings_user_client_session_uidx" ON "meetings" USING btree ("user_id","client_session_id");