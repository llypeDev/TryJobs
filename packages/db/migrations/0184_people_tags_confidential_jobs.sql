CREATE TABLE "org_person_tags" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" text NOT NULL,
	"person_id" uuid NOT NULL,
	"tag_id" uuid NOT NULL,
	"created_by_id" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "org_tags" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" text NOT NULL,
	"name" text NOT NULL,
	"description" text,
	"tone" text DEFAULT 'neutral' NOT NULL,
	"archived" boolean DEFAULT false NOT NULL,
	"created_by_id" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "org_tags_tone_check" CHECK ("org_tags"."tone" in ('neutral', 'success', 'warning', 'danger', 'accent'))
);
--> statement-breakpoint
ALTER TABLE "jobs" ADD COLUMN "confidential" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "jobs" ADD COLUMN "replaces_person_id" uuid;--> statement-breakpoint
ALTER TABLE "org_person_tags" ADD CONSTRAINT "org_person_tags_workspace_id_organization_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "org_person_tags" ADD CONSTRAINT "org_person_tags_person_id_org_people_id_fk" FOREIGN KEY ("person_id") REFERENCES "public"."org_people"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "org_person_tags" ADD CONSTRAINT "org_person_tags_tag_id_org_tags_id_fk" FOREIGN KEY ("tag_id") REFERENCES "public"."org_tags"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "org_person_tags" ADD CONSTRAINT "org_person_tags_created_by_id_user_id_fk" FOREIGN KEY ("created_by_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "org_tags" ADD CONSTRAINT "org_tags_workspace_id_organization_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "org_tags" ADD CONSTRAINT "org_tags_created_by_id_user_id_fk" FOREIGN KEY ("created_by_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "org_person_tags_person_tag_idx" ON "org_person_tags" USING btree ("person_id","tag_id");--> statement-breakpoint
CREATE INDEX "org_person_tags_workspace_tag_idx" ON "org_person_tags" USING btree ("workspace_id","tag_id");--> statement-breakpoint
CREATE UNIQUE INDEX "org_tags_workspace_name_idx" ON "org_tags" USING btree ("workspace_id",lower("name"));--> statement-breakpoint
ALTER TABLE "jobs" ADD CONSTRAINT "jobs_replaces_person_id_org_people_id_fk" FOREIGN KEY ("replaces_person_id") REFERENCES "public"."org_people"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "jobs_replaces_person_idx" ON "jobs" USING btree ("replaces_person_id") WHERE "jobs"."replaces_person_id" is not null;