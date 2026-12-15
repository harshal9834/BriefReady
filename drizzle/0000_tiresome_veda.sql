CREATE TABLE "brief_update_history" (
	"id" serial PRIMARY KEY NOT NULL,
	"project_id" integer NOT NULL,
	"meeting_id" integer,
	"user_id" integer NOT NULL,
	"summary" text NOT NULL,
	"applied_changes" jsonb NOT NULL,
	"applied_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "briefs" (
	"id" serial PRIMARY KEY NOT NULL,
	"project_id" integer NOT NULL,
	"project_title" text NOT NULL,
	"project_overview" text NOT NULL,
	"project_objectives" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"confirmed_scope" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"functional_requirements" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"non_functional_requirements" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"deliverables_checklist" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"constraints_and_responsibilities" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"unresolved_decisions" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"client_clarification_questions" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "briefs_project_id_unique" UNIQUE("project_id")
);
--> statement-breakpoint
CREATE TABLE "clarification_questions" (
	"id" serial PRIMARY KEY NOT NULL,
	"project_id" integer NOT NULL,
	"requirement_id" integer,
	"question" text NOT NULL,
	"related_requirement" text NOT NULL,
	"why_it_matters" text NOT NULL,
	"priority" text NOT NULL,
	"priority_reason" text NOT NULL,
	"is_resolved" boolean DEFAULT false NOT NULL,
	"client_answer" text,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "meeting_action_items" (
	"id" serial PRIMARY KEY NOT NULL,
	"meeting_id" integer NOT NULL,
	"task" text NOT NULL,
	"owner" text,
	"deadline" text,
	"evidence_quote" text,
	"speaker" text,
	"timestamp" text,
	"dedup_key" text,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "meeting_analyses" (
	"id" serial PRIMARY KEY NOT NULL,
	"meeting_id" integer NOT NULL,
	"meeting_summary" text NOT NULL,
	"requirement_dependencies" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"readiness_status" text NOT NULL,
	"readiness_reason" text NOT NULL,
	"analyzed_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "meeting_analyses_meeting_id_unique" UNIQUE("meeting_id")
);
--> statement-breakpoint
CREATE TABLE "meeting_clarification_questions" (
	"id" serial PRIMARY KEY NOT NULL,
	"meeting_id" integer NOT NULL,
	"question" text NOT NULL,
	"why_it_matters" text NOT NULL,
	"related_requirement" text NOT NULL,
	"priority" text DEFAULT 'important' NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"client_answer" text,
	"dedup_key" text,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "meeting_requirements" (
	"id" serial PRIMARY KEY NOT NULL,
	"meeting_id" integer NOT NULL,
	"classification" text NOT NULL,
	"title" text NOT NULL,
	"description" text NOT NULL,
	"evidence_quote" text,
	"category" text DEFAULT 'General' NOT NULL,
	"speaker" text,
	"timestamp" text,
	"confidence" text DEFAULT 'medium' NOT NULL,
	"is_ai_suggestion" boolean DEFAULT false NOT NULL,
	"conflict_detail" text,
	"dedup_key" text,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "meeting_transcripts" (
	"id" serial PRIMARY KEY NOT NULL,
	"meeting_id" integer NOT NULL,
	"original_filename" text NOT NULL,
	"file_type" text NOT NULL,
	"file_size_bytes" integer NOT NULL,
	"extracted_text" text NOT NULL,
	"word_count" integer NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "meeting_transcripts_meeting_id_unique" UNIQUE("meeting_id")
);
--> statement-breakpoint
CREATE TABLE "meetings" (
	"id" serial PRIMARY KEY NOT NULL,
	"user_id" integer NOT NULL,
	"project_id" integer,
	"project_name" text NOT NULL,
	"title" text NOT NULL,
	"meeting_date" text NOT NULL,
	"source_type" text DEFAULT 'transcript_upload' NOT NULL,
	"consent_confirmed" boolean DEFAULT true NOT NULL,
	"status" text DEFAULT 'uploaded' NOT NULL,
	"transcript_hash" text,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "projects" (
	"id" serial PRIMARY KEY NOT NULL,
	"user_id" integer NOT NULL,
	"title" text NOT NULL,
	"original_request" text NOT NULL,
	"request_hash" text,
	"summary" text NOT NULL,
	"readiness_status" text NOT NULL,
	"blocking_decisions" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"dependencies" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "requirement_gaps" (
	"id" serial PRIMARY KEY NOT NULL,
	"meeting_id" integer NOT NULL,
	"gap_type" text NOT NULL,
	"title" text NOT NULL,
	"description" text NOT NULL,
	"existing_brief_reference" text,
	"meeting_evidence" text,
	"recommended_action" text NOT NULL,
	"severity" text DEFAULT 'important' NOT NULL,
	"status" text DEFAULT 'open' NOT NULL,
	"dedup_key" text,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "requirements" (
	"id" serial PRIMARY KEY NOT NULL,
	"project_id" integer NOT NULL,
	"status" text NOT NULL,
	"title" text NOT NULL,
	"description" text NOT NULL,
	"source_quote" text,
	"category" text DEFAULT 'General' NOT NULL,
	"reason" text,
	"what_needs_clarification" text,
	"clarification_question" text,
	"dedup_key" text,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "users" (
	"id" serial PRIMARY KEY NOT NULL,
	"uid" text NOT NULL,
	"email" text NOT NULL,
	"display_name" text,
	"password_hash" text,
	"created_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "users_uid_unique" UNIQUE("uid")
);
--> statement-breakpoint
ALTER TABLE "brief_update_history" ADD CONSTRAINT "brief_update_history_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "brief_update_history" ADD CONSTRAINT "brief_update_history_meeting_id_meetings_id_fk" FOREIGN KEY ("meeting_id") REFERENCES "public"."meetings"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "brief_update_history" ADD CONSTRAINT "brief_update_history_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "briefs" ADD CONSTRAINT "briefs_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "clarification_questions" ADD CONSTRAINT "clarification_questions_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "clarification_questions" ADD CONSTRAINT "clarification_questions_requirement_id_requirements_id_fk" FOREIGN KEY ("requirement_id") REFERENCES "public"."requirements"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "meeting_action_items" ADD CONSTRAINT "meeting_action_items_meeting_id_meetings_id_fk" FOREIGN KEY ("meeting_id") REFERENCES "public"."meetings"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "meeting_analyses" ADD CONSTRAINT "meeting_analyses_meeting_id_meetings_id_fk" FOREIGN KEY ("meeting_id") REFERENCES "public"."meetings"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "meeting_clarification_questions" ADD CONSTRAINT "meeting_clarification_questions_meeting_id_meetings_id_fk" FOREIGN KEY ("meeting_id") REFERENCES "public"."meetings"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "meeting_requirements" ADD CONSTRAINT "meeting_requirements_meeting_id_meetings_id_fk" FOREIGN KEY ("meeting_id") REFERENCES "public"."meetings"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "meeting_transcripts" ADD CONSTRAINT "meeting_transcripts_meeting_id_meetings_id_fk" FOREIGN KEY ("meeting_id") REFERENCES "public"."meetings"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "meetings" ADD CONSTRAINT "meetings_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "meetings" ADD CONSTRAINT "meetings_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "projects" ADD CONSTRAINT "projects_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "requirement_gaps" ADD CONSTRAINT "requirement_gaps_meeting_id_meetings_id_fk" FOREIGN KEY ("meeting_id") REFERENCES "public"."meetings"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "requirements" ADD CONSTRAINT "requirements_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "brief_update_history_project_id_idx" ON "brief_update_history" USING btree ("project_id");--> statement-breakpoint
CREATE INDEX "clarification_questions_project_id_idx" ON "clarification_questions" USING btree ("project_id");--> statement-breakpoint
CREATE INDEX "meeting_action_items_meeting_id_idx" ON "meeting_action_items" USING btree ("meeting_id");--> statement-breakpoint
CREATE UNIQUE INDEX "meeting_action_items_dedup_uidx" ON "meeting_action_items" USING btree ("meeting_id","dedup_key");--> statement-breakpoint
CREATE INDEX "meeting_clarification_questions_meeting_id_idx" ON "meeting_clarification_questions" USING btree ("meeting_id");--> statement-breakpoint
CREATE UNIQUE INDEX "meeting_clarification_questions_dedup_uidx" ON "meeting_clarification_questions" USING btree ("meeting_id","dedup_key");--> statement-breakpoint
CREATE INDEX "meeting_requirements_meeting_id_idx" ON "meeting_requirements" USING btree ("meeting_id");--> statement-breakpoint
CREATE UNIQUE INDEX "meeting_requirements_dedup_uidx" ON "meeting_requirements" USING btree ("meeting_id","dedup_key");--> statement-breakpoint
CREATE INDEX "meetings_user_id_idx" ON "meetings" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "meetings_project_id_idx" ON "meetings" USING btree ("project_id");--> statement-breakpoint
CREATE UNIQUE INDEX "meetings_user_transcript_hash_uidx" ON "meetings" USING btree ("user_id","transcript_hash");--> statement-breakpoint
CREATE INDEX "projects_user_id_idx" ON "projects" USING btree ("user_id");--> statement-breakpoint
CREATE UNIQUE INDEX "projects_user_request_hash_uidx" ON "projects" USING btree ("user_id","request_hash");--> statement-breakpoint
CREATE INDEX "requirement_gaps_meeting_id_idx" ON "requirement_gaps" USING btree ("meeting_id");--> statement-breakpoint
CREATE UNIQUE INDEX "requirement_gaps_dedup_uidx" ON "requirement_gaps" USING btree ("meeting_id","dedup_key");--> statement-breakpoint
CREATE INDEX "requirements_project_id_idx" ON "requirements" USING btree ("project_id");--> statement-breakpoint
CREATE UNIQUE INDEX "requirements_project_dedup_uidx" ON "requirements" USING btree ("project_id","dedup_key");--> statement-breakpoint
CREATE UNIQUE INDEX "users_email_uidx" ON "users" USING btree ("email");