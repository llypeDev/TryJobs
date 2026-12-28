CREATE TABLE "org_coverage" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" text NOT NULL,
	"member_id" text NOT NULL,
	"person_id" uuid,
	"unit_id" uuid,
	"created_by_id" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "org_coverage_target_check" CHECK (num_nonnulls("org_coverage"."person_id", "org_coverage"."unit_id") = 1)
);
--> statement-breakpoint
ALTER TABLE "job_requisitions" ADD COLUMN "org_unit_id" uuid;--> statement-breakpoint
ALTER TABLE "org_coverage" ADD CONSTRAINT "org_coverage_workspace_id_organization_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "org_coverage" ADD CONSTRAINT "org_coverage_member_id_member_id_fk" FOREIGN KEY ("member_id") REFERENCES "public"."member"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "org_coverage" ADD CONSTRAINT "org_coverage_person_id_org_people_id_fk" FOREIGN KEY ("person_id") REFERENCES "public"."org_people"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "org_coverage" ADD CONSTRAINT "org_coverage_unit_id_org_units_id_fk" FOREIGN KEY ("unit_id") REFERENCES "public"."org_units"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "org_coverage" ADD CONSTRAINT "org_coverage_created_by_id_user_id_fk" FOREIGN KEY ("created_by_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "org_coverage_member_person_idx" ON "org_coverage" USING btree ("member_id","person_id");--> statement-breakpoint
CREATE UNIQUE INDEX "org_coverage_member_unit_idx" ON "org_coverage" USING btree ("member_id","unit_id");--> statement-breakpoint
CREATE INDEX "org_coverage_workspace_idx" ON "org_coverage" USING btree ("workspace_id");--> statement-breakpoint
CREATE INDEX "org_coverage_person_idx" ON "org_coverage" USING btree ("person_id");--> statement-breakpoint
CREATE INDEX "org_coverage_unit_idx" ON "org_coverage" USING btree ("unit_id");--> statement-breakpoint
ALTER TABLE "job_requisitions" ADD CONSTRAINT "job_requisitions_org_unit_id_org_units_id_fk" FOREIGN KEY ("org_unit_id") REFERENCES "public"."org_units"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "job_requisitions_org_unit_idx" ON "job_requisitions" USING btree ("org_unit_id");