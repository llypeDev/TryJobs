CREATE TABLE "job_board_settings" (
	"workspace_id" text NOT NULL,
	"board" text NOT NULL,
	"enabled" boolean DEFAULT false NOT NULL,
	"contact_email" text,
	"company_id" text,
	"account_url" text,
	"last_read_at" timestamp with time zone,
	"last_read_by" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "job_board_settings_pk" PRIMARY KEY("workspace_id","board")
);
--> statement-breakpoint
ALTER TABLE "job_board_settings" ADD CONSTRAINT "job_board_settings_workspace_id_organization_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;