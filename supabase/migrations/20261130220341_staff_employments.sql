CREATE TABLE "staff_employments" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"staff_id" uuid NOT NULL,
	"started_on" date NOT NULL,
	"left_on" date,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "staff_employments_left_on_check" CHECK ("staff_employments"."left_on" IS NULL OR "staff_employments"."left_on" >= "staff_employments"."started_on")
);
--> statement-breakpoint
ALTER TABLE "staff_employments" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "staff" DROP CONSTRAINT "staff_left_on_check";--> statement-breakpoint
ALTER TABLE "staff_employments" ADD CONSTRAINT "staff_employments_staff_id_fkey" FOREIGN KEY ("staff_id") REFERENCES "public"."staff"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "staff_employments_staff_id_idx" ON "staff_employments" USING btree ("staff_id","started_on");--> statement-breakpoint
CREATE UNIQUE INDEX "staff_employments_one_open_key" ON "staff_employments" USING btree ("staff_id") WHERE "staff_employments"."left_on" IS NULL;--> statement-breakpoint
-- One period per existing member, from the start and leaving dates the
-- previous migrations recorded on the staff row.
INSERT INTO "staff_employments" ("staff_id", "started_on", "left_on")
SELECT "id", "started_on", "left_on" FROM "staff";--> statement-breakpoint
ALTER TABLE "staff" DROP COLUMN "left_on";--> statement-breakpoint
ALTER TABLE "staff" DROP COLUMN "started_on";