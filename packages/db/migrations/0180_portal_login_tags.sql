ALTER TABLE "workspace_settings" ADD COLUMN "portal_login_tags_enabled" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "workspace_settings" ADD COLUMN "portal_login_tags" jsonb;