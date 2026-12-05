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
ALTER TABLE "staff_employments" ADD CONSTRAINT "staff_employments_staff_id_fkey" FOREIGN KEY ("staff_id") REFERENCES "public"."staff"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "staff_employments_staff_id_idx" ON "staff_employments" USING btree ("staff_id","started_on");--> statement-breakpoint
CREATE UNIQUE INDEX "staff_employments_one_open_key" ON "staff_employments" USING btree ("staff_id") WHERE "staff_employments"."left_on" IS NULL;--> statement-breakpoint
-- One open period per existing member. They started no later than the
-- earliest of: the day their record was created, their first sign-in, and the
-- start of the first academic year they taught a class in. With none of
-- those, the earliest academic year (or today on an empty database).
INSERT INTO "staff_employments" ("staff_id", "started_on")
SELECT s."id", COALESCE(
  LEAST(
    (s."created_at" AT TIME ZONE 'Europe/London')::date,
    (SELECT min(sa."date") FROM "staff_attendance" sa WHERE sa."staff_id" = s."id"),
    (SELECT min(ay."start_date") FROM "classes" c
       JOIN "academic_years" ay ON ay."id" = c."academic_year_id"
      WHERE c."teacher_id" = s."id")
  ),
  (SELECT min("start_date") FROM "academic_years"),
  CURRENT_DATE
)
FROM "staff" s;
