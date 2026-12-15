CREATE TABLE "requirement_acceptance_criteria" (
	"id" serial PRIMARY KEY NOT NULL,
	"requirement_id" integer NOT NULL,
	"project_id" integer NOT NULL,
	"criterion_text" text NOT NULL,
	"approval_status" text DEFAULT 'ai_suggested' NOT NULL,
	"is_ai_suggestion" boolean DEFAULT true NOT NULL,
	"edited_by_user_id" integer,
	"dedup_key" text NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "requirement_conflicts" (
	"id" serial PRIMARY KEY NOT NULL,
	"project_id" integer NOT NULL,
	"requirement_a_id" integer,
	"requirement_b_id" integer,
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
	"resolved_by_user_id" integer,
	"dedup_key" text NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "requirement_dependencies" (
	"id" serial PRIMARY KEY NOT NULL,
	"project_id" integer NOT NULL,
	"parent_requirement_id" integer,
	"dependent_requirement_id" integer,
	"parent_title" text NOT NULL,
	"dependent_title" text NOT NULL,
	"dependency_type" text DEFAULT 'depends_on' NOT NULL,
	"reason" text NOT NULL,
	"is_ai_suggestion" boolean DEFAULT true NOT NULL,
	"approval_status" text DEFAULT 'ai_suggested' NOT NULL,
	"dedup_key" text NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "requirement_duplicates" (
	"id" serial PRIMARY KEY NOT NULL,
	"project_id" integer NOT NULL,
	"primary_requirement_id" integer NOT NULL,
	"duplicate_requirement_id" integer NOT NULL,
	"similarity_reason" text NOT NULL,
	"similarity_score" integer DEFAULT 80 NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"resolved_by_user_id" integer,
	"dedup_key" text NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "requirement_versions" (
	"id" serial PRIMARY KEY NOT NULL,
	"requirement_id" integer NOT NULL,
	"project_id" integer NOT NULL,
	"version_number" integer NOT NULL,
	"title" text NOT NULL,
	"description" text NOT NULL,
	"status" text NOT NULL,
	"category" text NOT NULL,
	"approval_status" text NOT NULL,
	"source_quote" text,
	"changed_by_user_id" integer,
	"changed_by_label" text,
	"change_reason" text,
	"diff_summary" jsonb,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "scope_change_reports" (
	"id" serial PRIMARY KEY NOT NULL,
	"project_id" integer NOT NULL,
	"user_id" integer NOT NULL,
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
	"reviewed_by_user_id" integer,
	"review_note" text,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "projects" ADD COLUMN "intelligence_hash" text;--> statement-breakpoint
ALTER TABLE "requirements" ADD COLUMN "source_type" text DEFAULT 'client_message' NOT NULL;--> statement-breakpoint
ALTER TABLE "requirements" ADD COLUMN "source_author" text;--> statement-breakpoint
ALTER TABLE "requirements" ADD COLUMN "source_location" text;--> statement-breakpoint
ALTER TABLE "requirements" ADD COLUMN "confidence_score" integer DEFAULT 75 NOT NULL;--> statement-breakpoint
ALTER TABLE "requirements" ADD COLUMN "approval_status" text DEFAULT 'awaiting_review' NOT NULL;--> statement-breakpoint
ALTER TABLE "requirements" ADD COLUMN "is_ai_suggestion" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "requirements" ADD COLUMN "version" integer DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE "requirements" ADD COLUMN "merged_into_requirement_id" integer;--> statement-breakpoint
ALTER TABLE "requirement_acceptance_criteria" ADD CONSTRAINT "requirement_acceptance_criteria_requirement_id_requirements_id_fk" FOREIGN KEY ("requirement_id") REFERENCES "public"."requirements"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "requirement_acceptance_criteria" ADD CONSTRAINT "requirement_acceptance_criteria_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "requirement_acceptance_criteria" ADD CONSTRAINT "requirement_acceptance_criteria_edited_by_user_id_users_id_fk" FOREIGN KEY ("edited_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "requirement_conflicts" ADD CONSTRAINT "requirement_conflicts_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "requirement_conflicts" ADD CONSTRAINT "requirement_conflicts_requirement_a_id_requirements_id_fk" FOREIGN KEY ("requirement_a_id") REFERENCES "public"."requirements"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "requirement_conflicts" ADD CONSTRAINT "requirement_conflicts_requirement_b_id_requirements_id_fk" FOREIGN KEY ("requirement_b_id") REFERENCES "public"."requirements"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "requirement_conflicts" ADD CONSTRAINT "requirement_conflicts_resolved_by_user_id_users_id_fk" FOREIGN KEY ("resolved_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "requirement_dependencies" ADD CONSTRAINT "requirement_dependencies_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "requirement_dependencies" ADD CONSTRAINT "requirement_dependencies_parent_requirement_id_requirements_id_fk" FOREIGN KEY ("parent_requirement_id") REFERENCES "public"."requirements"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "requirement_dependencies" ADD CONSTRAINT "requirement_dependencies_dependent_requirement_id_requirements_id_fk" FOREIGN KEY ("dependent_requirement_id") REFERENCES "public"."requirements"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "requirement_duplicates" ADD CONSTRAINT "requirement_duplicates_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "requirement_duplicates" ADD CONSTRAINT "requirement_duplicates_primary_requirement_id_requirements_id_fk" FOREIGN KEY ("primary_requirement_id") REFERENCES "public"."requirements"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "requirement_duplicates" ADD CONSTRAINT "requirement_duplicates_duplicate_requirement_id_requirements_id_fk" FOREIGN KEY ("duplicate_requirement_id") REFERENCES "public"."requirements"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "requirement_duplicates" ADD CONSTRAINT "requirement_duplicates_resolved_by_user_id_users_id_fk" FOREIGN KEY ("resolved_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "requirement_versions" ADD CONSTRAINT "requirement_versions_requirement_id_requirements_id_fk" FOREIGN KEY ("requirement_id") REFERENCES "public"."requirements"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "requirement_versions" ADD CONSTRAINT "requirement_versions_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "requirement_versions" ADD CONSTRAINT "requirement_versions_changed_by_user_id_users_id_fk" FOREIGN KEY ("changed_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "scope_change_reports" ADD CONSTRAINT "scope_change_reports_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "scope_change_reports" ADD CONSTRAINT "scope_change_reports_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "scope_change_reports" ADD CONSTRAINT "scope_change_reports_reviewed_by_user_id_users_id_fk" FOREIGN KEY ("reviewed_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "req_ac_requirement_idx" ON "requirement_acceptance_criteria" USING btree ("requirement_id");--> statement-breakpoint
CREATE INDEX "req_ac_project_idx" ON "requirement_acceptance_criteria" USING btree ("project_id");--> statement-breakpoint
CREATE UNIQUE INDEX "req_ac_req_dedup_uidx" ON "requirement_acceptance_criteria" USING btree ("requirement_id","dedup_key");--> statement-breakpoint
CREATE INDEX "req_conflicts_project_idx" ON "requirement_conflicts" USING btree ("project_id");--> statement-breakpoint
CREATE UNIQUE INDEX "req_conflicts_project_dedup_uidx" ON "requirement_conflicts" USING btree ("project_id","dedup_key");--> statement-breakpoint
CREATE INDEX "req_deps_project_idx" ON "requirement_dependencies" USING btree ("project_id");--> statement-breakpoint
CREATE UNIQUE INDEX "req_deps_project_dedup_uidx" ON "requirement_dependencies" USING btree ("project_id","dedup_key");--> statement-breakpoint
CREATE INDEX "req_duplicates_project_idx" ON "requirement_duplicates" USING btree ("project_id");--> statement-breakpoint
CREATE UNIQUE INDEX "req_duplicates_project_dedup_uidx" ON "requirement_duplicates" USING btree ("project_id","dedup_key");--> statement-breakpoint
CREATE INDEX "requirement_versions_req_idx" ON "requirement_versions" USING btree ("requirement_id","version_number");--> statement-breakpoint
CREATE INDEX "requirement_versions_project_idx" ON "requirement_versions" USING btree ("project_id");--> statement-breakpoint
CREATE INDEX "scope_changes_project_idx" ON "scope_change_reports" USING btree ("project_id");--> statement-breakpoint
CREATE UNIQUE INDEX "scope_changes_project_hash_uidx" ON "scope_change_reports" USING btree ("project_id","request_hash");