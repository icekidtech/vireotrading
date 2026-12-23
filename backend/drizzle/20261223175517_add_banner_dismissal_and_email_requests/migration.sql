CREATE TABLE "email_requests" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"user_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "verify_banner_dismissed_at" timestamp with time zone;--> statement-breakpoint
CREATE INDEX "email_requests_user_kind_created_idx" ON "email_requests" ("user_id","kind","created_at");--> statement-breakpoint
ALTER TABLE "email_requests" ADD CONSTRAINT "email_requests_user_id_users_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE;