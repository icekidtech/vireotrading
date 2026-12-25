CREATE TABLE "calendar_events" (
	"id" text PRIMARY KEY,
	"title" text NOT NULL,
	"country" text NOT NULL,
	"currency" text NOT NULL,
	"at" timestamp with time zone NOT NULL,
	"importance" text NOT NULL,
	"fetched_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "news_items" (
	"id" text PRIMARY KEY,
	"source" text NOT NULL,
	"publisher" text NOT NULL,
	"title" text NOT NULL,
	"summary" text,
	"url" text NOT NULL,
	"published_at" timestamp with time zone NOT NULL,
	"currencies" text[] DEFAULT '{}'::text[] NOT NULL,
	"fetched_at" timestamp with time zone DEFAULT now() NOT NULL,
	"expires_at" timestamp with time zone
);
--> statement-breakpoint
CREATE INDEX "calendar_events_at_idx" ON "calendar_events" ("at");--> statement-breakpoint
CREATE INDEX "news_items_published_at_idx" ON "news_items" ("published_at");--> statement-breakpoint
CREATE INDEX "news_items_source_published_at_idx" ON "news_items" ("source","published_at");