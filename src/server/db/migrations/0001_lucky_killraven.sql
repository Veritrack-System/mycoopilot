ALTER TABLE "content_revisions" ADD COLUMN "edit_seq" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "content_revisions" ADD COLUMN "updated_at" timestamp with time zone DEFAULT now() NOT NULL;--> statement-breakpoint
ALTER TABLE "content_revisions" ADD COLUMN "last_edited_by" uuid;--> statement-breakpoint
ALTER TABLE "content_revisions" ADD COLUMN "review_note" text;--> statement-breakpoint
ALTER TABLE "content_revisions" ADD COLUMN "contributors" uuid[] DEFAULT '{}'::uuid[] NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "content_revisions_one_open_idx" ON "content_revisions" USING btree ("document_id") WHERE "content_revisions"."status" IN ('draft','pending_approval','approved');--> statement-breakpoint
CREATE UNIQUE INDEX "media_assets_storage_key_idx" ON "media_assets" USING btree ("storage_key");