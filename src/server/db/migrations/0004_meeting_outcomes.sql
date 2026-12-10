ALTER TABLE "bookings" ADD COLUMN "attendee_response" text;--> statement-breakpoint
ALTER TABLE "bookings" ADD COLUMN "attendee_response_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "bookings" ADD COLUMN "attendance" jsonb;