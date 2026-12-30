ALTER TABLE "custom_roles" ADD COLUMN "job_titles" jsonb DEFAULT '[]'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "invitation" ADD COLUMN "org_person_id" uuid;--> statement-breakpoint
ALTER TABLE "invitation" ADD COLUMN "email_failed_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "member" ADD COLUMN "left_org_chart_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "invitation" ADD CONSTRAINT "invitation_org_person_id_org_people_id_fk" FOREIGN KEY ("org_person_id") REFERENCES "public"."org_people"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "invitation_orgPersonId_idx" ON "invitation" USING btree ("org_person_id");