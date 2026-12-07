-- GCSE and A Level classes grade attainment on their own scales; every other
-- class keeps the 'expectations' default. Matches defaultGradingScale in
-- src/lib/progress.ts: the class name decides when it names a stage,
-- otherwise the year group.
UPDATE "classes"
SET "grading_scale" = CASE
  WHEN "name" ~* '^\s*a[\s-]*levels?\M' THEN 'a_level'
  WHEN "name" ~* '^\s*gcse\M' THEN 'gcse'
  WHEN "name" ~* '^\s*(nursery|pre-?school|reception|(year\s*)?\d+|test)\M' THEN 'expectations'
  WHEN "year_group" ~* '^\s*a[\s-]*levels?\M' THEN 'a_level'
  WHEN "year_group" ~* '^\s*gcse\M' THEN 'gcse'
  ELSE 'expectations'
END;
