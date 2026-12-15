CREATE TABLE "project_activity_events" (
	"id" serial PRIMARY KEY NOT NULL,
	"project_id" integer NOT NULL,
	"event_type" text NOT NULL,
	"title" text NOT NULL,
	"description" text,
	"actor_label" text,
	"source_type" text,
	"related_entity_kind" text,
	"related_entity_id" integer,
	"dedup_key" text NOT NULL,
	"occurred_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "project_decision_history" (
	"id" serial PRIMARY KEY NOT NULL,
	"decision_id" integer NOT NULL,
	"project_id" integer NOT NULL,
	"version_number" integer NOT NULL,
	"title" text NOT NULL,
	"description" text NOT NULL,
	"status" text NOT NULL,
	"reason" text,
	"changed_by_label" text,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "project_decisions" (
	"id" serial PRIMARY KEY NOT NULL,
	"project_id" integer NOT NULL,
	"title" text NOT NULL,
	"description" text NOT NULL,
	"decision_type" text DEFAULT 'scope' NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"related_requirement_id" integer,
	"source_type" text DEFAULT 'manual' NOT NULL,
	"source_meeting_id" integer,
	"source_ref" text NOT NULL,
	"source_quote" text,
	"decision_maker" text,
	"reason" text,
	"superseded_by_decision_id" integer,
	"version" integer DEFAULT 1 NOT NULL,
	"is_ai_suggestion" boolean DEFAULT false NOT NULL,
	"dedup_key" text NOT NULL,
	"decided_at" timestamp,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "project_knowledge_items" (
	"id" serial PRIMARY KEY NOT NULL,
	"project_id" integer NOT NULL,
	"source_type" text NOT NULL,
	"source_record_id" integer,
	"title" text NOT NULL,
	"content" text NOT NULL,
	"source_quote" text,
	"source_author" text,
	"source_location" text,
	"approval_status" text DEFAULT 'awaiting_review' NOT NULL,
	"is_ai_suggestion" boolean DEFAULT false NOT NULL,
	"confidence_score" integer DEFAULT 80 NOT NULL,
	"metadata_json" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"dedup_key" text NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "project_knowledge_links" (
	"id" serial PRIMARY KEY NOT NULL,
	"project_id" integer NOT NULL,
	"source_kind" text NOT NULL,
	"source_id" integer,
	"source_label" text NOT NULL,
	"relation_type" text NOT NULL,
	"target_kind" text NOT NULL,
	"target_id" integer,
	"target_label" text NOT NULL,
	"is_ai_suggestion" boolean DEFAULT true NOT NULL,
	"approval_status" text DEFAULT 'ai_suggested' NOT NULL,
	"dedup_key" text NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "meeting_action_items" ALTER COLUMN "meeting_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "meeting_action_items" ADD COLUMN "project_id" integer;--> statement-breakpoint
ALTER TABLE "meeting_action_items" ADD COLUMN "requirement_id" integer;--> statement-breakpoint
ALTER TABLE "meeting_action_items" ADD COLUMN "due_date_iso" text;--> statement-breakpoint
ALTER TABLE "meeting_action_items" ADD COLUMN "needs_deadline_clarification" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "meeting_action_items" ADD COLUMN "priority" text DEFAULT 'medium' NOT NULL;--> statement-breakpoint
ALTER TABLE "meeting_action_items" ADD COLUMN "status" text DEFAULT 'pending' NOT NULL;--> statement-breakpoint
ALTER TABLE "meeting_action_items" ADD COLUMN "is_ai_suggestion" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "meeting_action_items" ADD COLUMN "updated_at" timestamp DEFAULT now() NOT NULL;--> statement-breakpoint
ALTER TABLE "projects" ADD COLUMN "client_name" text;--> statement-breakpoint
ALTER TABLE "projects" ADD COLUMN "target_timeline" text;--> statement-breakpoint
ALTER TABLE "projects" ADD COLUMN "budget_info" text;--> statement-breakpoint
ALTER TABLE "project_activity_events" ADD CONSTRAINT "project_activity_events_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "project_decision_history" ADD CONSTRAINT "project_decision_history_decision_id_project_decisions_id_fk" FOREIGN KEY ("decision_id") REFERENCES "public"."project_decisions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "project_decision_history" ADD CONSTRAINT "project_decision_history_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "project_decisions" ADD CONSTRAINT "project_decisions_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "project_decisions" ADD CONSTRAINT "project_decisions_related_requirement_id_requirements_id_fk" FOREIGN KEY ("related_requirement_id") REFERENCES "public"."requirements"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "project_decisions" ADD CONSTRAINT "project_decisions_source_meeting_id_meetings_id_fk" FOREIGN KEY ("source_meeting_id") REFERENCES "public"."meetings"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "project_knowledge_items" ADD CONSTRAINT "project_knowledge_items_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "project_knowledge_links" ADD CONSTRAINT "project_knowledge_links_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "pae_project_time_idx" ON "project_activity_events" USING btree ("project_id","occurred_at");--> statement-breakpoint
CREATE UNIQUE INDEX "pae_project_dedup_uidx" ON "project_activity_events" USING btree ("project_id","dedup_key");--> statement-breakpoint
CREATE INDEX "pdh_decision_idx" ON "project_decision_history" USING btree ("decision_id","version_number");--> statement-breakpoint
CREATE INDEX "pdh_project_idx" ON "project_decision_history" USING btree ("project_id");--> statement-breakpoint
CREATE INDEX "pd_project_status_idx" ON "project_decisions" USING btree ("project_id","status");--> statement-breakpoint
CREATE UNIQUE INDEX "pd_project_dedup_uidx" ON "project_decisions" USING btree ("project_id","dedup_key");--> statement-breakpoint
CREATE INDEX "pki_project_source_idx" ON "project_knowledge_items" USING btree ("project_id","source_type");--> statement-breakpoint
CREATE UNIQUE INDEX "pki_project_dedup_uidx" ON "project_knowledge_items" USING btree ("project_id","dedup_key");--> statement-breakpoint
CREATE INDEX "pkl_project_idx" ON "project_knowledge_links" USING btree ("project_id");--> statement-breakpoint
CREATE UNIQUE INDEX "pkl_project_dedup_uidx" ON "project_knowledge_links" USING btree ("project_id","dedup_key");--> statement-breakpoint
ALTER TABLE "meeting_action_items" ADD CONSTRAINT "meeting_action_items_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "meeting_action_items" ADD CONSTRAINT "meeting_action_items_requirement_id_requirements_id_fk" FOREIGN KEY ("requirement_id") REFERENCES "public"."requirements"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "meeting_action_items_project_id_idx" ON "meeting_action_items" USING btree ("project_id");