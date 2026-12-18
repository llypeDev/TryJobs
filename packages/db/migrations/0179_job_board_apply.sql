ALTER TABLE "job_board_settings" ADD COLUMN "apply_enabled" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "job_board_settings" ADD COLUMN "apply_client_id" text;--> statement-breakpoint
ALTER TABLE "job_board_settings" ADD COLUMN "apply_secret_ciphertext" text;--> statement-breakpoint
ALTER TABLE "job_board_settings" ADD COLUMN "apply_secret_iv" text;--> statement-breakpoint
ALTER TABLE "job_board_settings" ADD COLUMN "apply_secret_tag" text;