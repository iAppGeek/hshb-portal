ALTER TABLE "staff" ADD COLUMN "started_on" date;--> statement-breakpoint
-- Existing staff started no later than the earliest of: the day their record
-- was created, their first sign-in, and the start of the first academic year
-- they taught a class in. With none of those, the earliest academic year.
UPDATE "staff" s SET "started_on" = COALESCE(
  LEAST(
    (s."created_at" AT TIME ZONE 'Europe/London')::date,
    (SELECT min(sa."date") FROM "staff_attendance" sa WHERE sa."staff_id" = s."id"),
    (SELECT min(ay."start_date") FROM "classes" c
       JOIN "academic_years" ay ON ay."id" = c."academic_year_id"
      WHERE c."teacher_id" = s."id")
  ),
  (SELECT min("start_date") FROM "academic_years"),
  CURRENT_DATE
);--> statement-breakpoint
-- A leaver whose last day is before the backfilled start started on that day.
UPDATE "staff" SET "started_on" = "left_on" WHERE "left_on" < "started_on";--> statement-breakpoint
ALTER TABLE "staff" ALTER COLUMN "started_on" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "staff" ADD CONSTRAINT "staff_left_on_check" CHECK ("staff"."left_on" IS NULL OR "staff"."left_on" >= "staff"."started_on");
