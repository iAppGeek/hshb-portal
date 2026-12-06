-- Default behaviour categories and skills, so production starts populated.
-- created_by is the longest-serving admin. A database with no admin yet (a
-- fresh local reset) inserts nothing here; supabase/seed.sql adds the same
-- rows for local and test databases.
WITH first_admin AS (
  SELECT id FROM "staff" WHERE "role" = 'admin' ORDER BY "created_at" NULLS LAST, "id" LIMIT 1
)
INSERT INTO "behaviour_categories" ("name", "kind", "sort_order", "created_by")
SELECT v.name, v.kind, v.sort_order, first_admin.id
FROM first_admin, (VALUES
  ('Effort', 'positive', 1),
  ('Participation', 'positive', 2),
  ('Kindness', 'positive', 3),
  ('Speaking Greek', 'positive', 4),
  ('Helping others', 'positive', 5),
  ('Off task', 'negative', 6),
  ('Disruption', 'negative', 7),
  ('Unkind', 'negative', 8),
  ('No equipment', 'negative', 9),
  ('Not listening', 'negative', 10)
) AS v(name, kind, sort_order);
--> statement-breakpoint
WITH first_admin AS (
  SELECT id FROM "staff" WHERE "role" = 'admin' ORDER BY "created_at" NULLS LAST, "id" LIMIT 1
)
INSERT INTO "progress_skills" ("name", "kind", "sort_order", "created_by")
SELECT v.name, v.kind, v.sort_order, first_admin.id
FROM first_admin, (VALUES
  ('Speaking', 'attainment', 1),
  ('Listening', 'attainment', 2),
  ('Reading', 'attainment', 3),
  ('Writing', 'attainment', 4),
  ('Effort', 'effort', 5)
) AS v(name, kind, sort_order);
