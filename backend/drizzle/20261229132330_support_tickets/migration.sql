CREATE TABLE "support_tickets" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"number" integer UNIQUE GENERATED ALWAYS AS IDENTITY (sequence name "support_tickets_number_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"user_id" uuid NOT NULL,
	"subject" text NOT NULL,
	"status" text DEFAULT 'open' NOT NULL,
	"resolved_at" timestamp with time zone,
	"resolved_by" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
-- The ticket column starts empty so that what already exists can be moved into tickets first.
ALTER TABLE "support_messages" ADD COLUMN "ticket_id" uuid;--> statement-breakpoint
ALTER TABLE "support_notes" ADD COLUMN "ticket_id" uuid;--> statement-breakpoint
-- Each person's existing conversation becomes one ticket, so nothing is lost: it stays open unless it was marked resolved and nothing has been said since.
INSERT INTO "support_tickets" ("user_id", "subject", "status", "resolved_at", "resolved_by", "created_at", "updated_at")
SELECT m.user_id,
       'Earlier conversation',
       CASE WHEN t.resolved_at IS NOT NULL AND t.resolved_at >= max(m.created_at) THEN 'resolved' ELSE 'open' END,
       CASE WHEN t.resolved_at IS NOT NULL AND t.resolved_at >= max(m.created_at) THEN t.resolved_at END,
       CASE WHEN t.resolved_at IS NOT NULL AND t.resolved_at >= max(m.created_at) THEN 'team' END,
       min(m.created_at),
       max(m.created_at)
FROM "support_messages" m
LEFT JOIN "support_threads" t ON t.user_id = m.user_id
GROUP BY m.user_id, t.resolved_at
ORDER BY min(m.created_at);--> statement-breakpoint
UPDATE "support_messages" m SET "ticket_id" = tk.id FROM "support_tickets" tk WHERE tk.user_id = m.user_id;--> statement-breakpoint
UPDATE "support_notes" n SET "ticket_id" = tk.id FROM "support_tickets" tk WHERE tk.user_id = n.user_id;--> statement-breakpoint
DELETE FROM "support_notes" WHERE "ticket_id" IS NULL;--> statement-breakpoint
ALTER TABLE "support_messages" ALTER COLUMN "ticket_id" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "support_notes" ALTER COLUMN "ticket_id" SET NOT NULL;--> statement-breakpoint
DROP TABLE "support_threads";--> statement-breakpoint
DROP INDEX "support_notes_user_id_created_at_idx";--> statement-breakpoint
CREATE INDEX "support_messages_ticket_id_created_at_idx" ON "support_messages" ("ticket_id","created_at");--> statement-breakpoint
CREATE INDEX "support_notes_ticket_id_created_at_idx" ON "support_notes" ("ticket_id","created_at");--> statement-breakpoint
CREATE INDEX "support_tickets_user_id_created_at_idx" ON "support_tickets" ("user_id","created_at");--> statement-breakpoint
CREATE INDEX "support_tickets_status_updated_at_idx" ON "support_tickets" ("status","updated_at");--> statement-breakpoint
ALTER TABLE "support_tickets" ADD CONSTRAINT "support_tickets_user_id_users_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "support_messages" ADD CONSTRAINT "support_messages_ticket_id_support_tickets_id_fkey" FOREIGN KEY ("ticket_id") REFERENCES "support_tickets"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "support_notes" ADD CONSTRAINT "support_notes_ticket_id_support_tickets_id_fkey" FOREIGN KEY ("ticket_id") REFERENCES "support_tickets"("id") ON DELETE CASCADE;
