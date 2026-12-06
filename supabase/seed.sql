-- ─── E2E Test Seed Data ───────────────────────────────────────────────────────
-- All UUIDs are deterministic so tests can reference them directly.
-- Run via: npx supabase db reset

-- ─── Staff ────────────────────────────────────────────────────────────────────
-- Roles: 1 admin, 2 teachers, 1 headteacher, 1 secretary
INSERT INTO staff (id, email, first_name, last_name, role, contact_number) VALUES
  ('00000000-0000-0000-0000-000000000001', 'admin@test.hshb.local',       'Alice',   'Admin',      'admin',       '07700000001'),
  ('00000000-0000-0000-0000-000000000002', 'teacher@test.hshb.local',     'Tom',     'Teacher',    'teacher',     '07700000002'),
  ('00000000-0000-0000-0000-000000000003', 'teacher2@test.hshb.local',    'Sarah',   'Teacher',    'teacher',     '07700000003'),
  ('00000000-0000-0000-0000-000000000004', 'headteacher@test.hshb.local', 'Helen',   'Headteacher','headteacher', '07700000004'),
  ('00000000-0000-0000-0000-000000000005', 'secretary@test.hshb.local',   'Sandra',  'Secretary',  'secretary',   '07700000005');

-- Everyone has worked here since September 2020, in one open period.
INSERT INTO staff_employments (staff_id, started_on)
SELECT id, '2020-09-01' FROM staff;

-- ─── Academic Years ───────────────────────────────────────────────────────────
-- The migration's own backfill already created rows for these two codes
-- (with random ids) since the classes/fee_plans tables are empty on a fresh
-- reset; replace them with deterministic ids so tests can reference them.
-- The year containing CURRENT_DATE is current; the previous year exists so
-- prior-year fixtures (finance) have somewhere to point.
DELETE FROM academic_years;
INSERT INTO academic_years (id, code, start_date, end_date, is_current) VALUES
  ('05000000-0000-4000-8000-000000000001', '2026-27', '2026-09-01', '2027-08-31', TRUE),
  ('05000000-0000-4000-8000-000000000002', '2025-26', '2025-09-01', '2026-08-31', FALSE);

-- ─── Classes ──────────────────────────────────────────────────────────────────
-- Alpha → teacher1, Beta → teacher2, Gamma → headteacher. All in the current year.
INSERT INTO classes (id, name, year_group, room_number, teacher_id, academic_year_id) VALUES
  ('10000000-0000-0000-0000-000000000001', 'Alpha', 'Year 1', 'R1', '00000000-0000-0000-0000-000000000002', '05000000-0000-4000-8000-000000000001'),
  ('10000000-0000-0000-0000-000000000002', 'Beta',  'Year 2', 'R2', '00000000-0000-0000-0000-000000000003', '05000000-0000-4000-8000-000000000001'),
  ('10000000-0000-0000-0000-000000000003', 'Gamma', 'Year 3', 'R3', '00000000-0000-0000-0000-000000000004', '05000000-0000-4000-8000-000000000001');

-- ─── Guardians ────────────────────────────────────────────────────────────────
-- Greg deliberately has no occupation: the column is nullable and existing rows
-- predate it, so the UI must cope with it being absent.
INSERT INTO guardians (id, first_name, last_name, phone, email, occupation) VALUES
  ('20000000-0000-0000-0000-000000000001', 'Gary',  'AliceGuardian', '07711000001', 'gary.alice@example.com', 'Bus driver'),
  ('20000000-0000-0000-0000-000000000002', 'Grace', 'BobGuardian',   '07711000002', 'grace.bob@example.com',  'Pharmacist'),
  ('20000000-0000-0000-0000-000000000003', 'Greg',  'CarolGuardian', '07711000003', 'greg.carol@example.com', NULL);

-- ─── Students ─────────────────────────────────────────────────────────────────
-- Alice + Bob in Alpha, Carol in Beta.
-- Bob also has Gary (Alice's primary guardian) as his secondary guardian —
-- a family where the two children have different primary guardians, so the
-- guardian family view has a co-guardian case to exercise (see
-- plans/guardian-family-view.md).
INSERT INTO students (id, first_name, last_name, address_line_1, city, postcode,
                      primary_guardian_id, secondary_guardian_id, secondary_guardian_relationship,
                      allergies, medical_details) VALUES
  ('30000000-0000-0000-0000-000000000001', 'Alice', 'Student', '1 Test St', 'London', 'N1 1AA',
   '20000000-0000-0000-0000-000000000001', NULL, NULL, 'Peanuts', 'Asthma'),
  ('30000000-0000-0000-0000-000000000002', 'Bob',   'Student', '2 Test St', 'London', 'N1 1AB',
   '20000000-0000-0000-0000-000000000002', '20000000-0000-0000-0000-000000000001', 'Father', NULL, NULL),
  ('30000000-0000-0000-0000-000000000003', 'Carol', 'Student', '3 Test St', 'London', 'N1 1AC',
   '20000000-0000-0000-0000-000000000003', NULL, NULL, NULL, NULL);

-- ─── Student Classes ──────────────────────────────────────────────────────────
INSERT INTO student_classes (id, student_id, class_id, start_date) VALUES
  ('40000000-0000-0000-0000-000000000001', '30000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000001', '2026-09-01'), -- Alice → Alpha
  ('40000000-0000-0000-0000-000000000002', '30000000-0000-0000-0000-000000000002', '10000000-0000-0000-0000-000000000001', '2026-09-01'), -- Bob   → Alpha
  ('40000000-0000-0000-0000-000000000003', '30000000-0000-0000-0000-000000000003', '10000000-0000-0000-0000-000000000002', '2026-09-01'); -- Carol → Beta


-- ─── Incidents ────────────────────────────────────────────────────────────────
INSERT INTO incidents (id, type, student_id, title, description, incident_date, created_by) VALUES
  ('60000000-0000-0000-0000-000000000001', 'medical',   '30000000-0000-0000-0000-000000000001',
   'Allergic reaction', 'Alice had a mild allergic reaction in class.', NOW() - INTERVAL '2 days',
   '00000000-0000-0000-0000-000000000002'),
  ('60000000-0000-0000-0000-000000000002', 'behaviour', '30000000-0000-0000-0000-000000000002',
   'Disruptive in class', 'Bob was disruptive during the lesson.', NOW() - INTERVAL '1 day',
   '00000000-0000-0000-0000-000000000002');

-- ─── Lesson Plans ─────────────────────────────────────────────────────────────
INSERT INTO lesson_plans (id, class_id, lesson_date, description, created_by) VALUES
  ('70000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000001',
   CURRENT_DATE, 'Introduction to addition and subtraction.',
   '00000000-0000-0000-0000-000000000002');

-- ─── Registration Submissions ──────────────────────────────────────────────────
-- One pending (with a primary contact) and one rejected, so the inbox has rows
-- on first `supabase db reset`. E2E tests create their own rows and only read these.
INSERT INTO registration_submissions (id, status, child_first_name, child_last_name, date_of_birth,
                      address_line_1, city, postcode, privacy_notice_read,
                      first_aid_consent, declaration_name, rejected_reason) VALUES
  ('80000000-0000-0000-0000-000000000001', 'pending', 'Seed', 'Pending', '2020-01-15',
   '1 Seed St', 'London', 'N1 2AA', TRUE, TRUE, 'Petra Pending', NULL),
  ('80000000-0000-0000-0000-000000000002', 'rejected', 'Seed', 'Rejected', '2020-02-20',
   '2 Seed St', 'London', 'N1 2AB', TRUE, TRUE, 'Rhonda Rejected', 'Duplicate');

INSERT INTO registration_submission_contacts (id, submission_id, contact_role, first_name, last_name, phone, email, occupation) VALUES
  ('81000000-0000-0000-0000-000000000001', '80000000-0000-0000-0000-000000000001', 'primary', 'Petra', 'Pending', '07722000001', 'petra.pending@example.com', 'Software engineer'),
  ('81000000-0000-0000-0000-000000000002', '80000000-0000-0000-0000-000000000002', 'primary', 'Rhonda', 'Rejected', '07722000002', 'rhonda.rejected@example.com', 'Accountant');

-- ─── Photo Consent Opt-Outs ─────────────────────────────────────────────────────
-- One pending request for Alice Student, so the admin review UI has a row on
-- first `supabase db reset`. E2E tests create their own rows.
INSERT INTO photo_consent_opt_outs (id, status, child_first_name, child_last_name, date_of_birth, declaration_name) VALUES
  ('82000000-0000-0000-0000-000000000001', 'pending', 'Alice', 'Student', '2015-06-01', 'Gary AliceGuardian');

-- ─── Finance ──────────────────────────────────────────────────────────────────
-- One fee plan covering Alpha + Beta, Alice on a monthly plan with one payment,
-- and a payroll record for Tom. E2E tests create their own rows and only read these.
INSERT INTO fee_plans (id, name, academic_year_id, full_year_amount, monthly_instalment_amount, termly_instalment_amount) VALUES
  ('90000000-0000-0000-0000-000000000001', 'Standard', '05000000-0000-4000-8000-000000000001', 800.00, 100.00, 266.67);

INSERT INTO fee_plan_classes (id, fee_plan_id, class_id) VALUES
  ('91000000-0000-0000-0000-000000000001', '90000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000001'),
  ('91000000-0000-0000-0000-000000000002', '90000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000002');

INSERT INTO student_fee_accounts (id, student_id, academic_year_id, payment_plan) VALUES
  ('92000000-0000-0000-0000-000000000001', '30000000-0000-0000-0000-000000000001', '05000000-0000-4000-8000-000000000001', 'monthly');

INSERT INTO student_payments (id, student_id, amount, payment_date, reference, method, recorded_by, academic_year_id) VALUES
  ('93000000-0000-0000-0000-000000000001', '30000000-0000-0000-0000-000000000001', 100.00, '2026-09-01', 'SEED-001', 'bank_transfer', '00000000-0000-0000-0000-000000000001', '05000000-0000-4000-8000-000000000001');

INSERT INTO staff_payroll (id, staff_id, payment_funding, payroll_ref, job_role, date_of_birth) VALUES
  ('94000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000002', 'school', 'PR-002', 'teacher', '1985-04-12');

-- ─── Progress ─────────────────────────────────────────────────────────────────
-- The default categories and skills (the progress_defaults migration inserts
-- them only when an admin already exists, which a fresh reset doesn't have),
-- plus one point and one grade for Alice in Alpha so the progress pages have
-- something to show. E2E tests create their own rows.
INSERT INTO behaviour_categories (id, name, kind, sort_order, created_by) VALUES
  ('a0000000-0000-0000-0000-000000000001', 'Effort',         'positive', 1,  '00000000-0000-0000-0000-000000000001'),
  ('a0000000-0000-0000-0000-000000000002', 'Participation',  'positive', 2,  '00000000-0000-0000-0000-000000000001'),
  ('a0000000-0000-0000-0000-000000000003', 'Kindness',       'positive', 3,  '00000000-0000-0000-0000-000000000001'),
  ('a0000000-0000-0000-0000-000000000004', 'Speaking Greek', 'positive', 4,  '00000000-0000-0000-0000-000000000001'),
  ('a0000000-0000-0000-0000-000000000005', 'Helping others', 'positive', 5,  '00000000-0000-0000-0000-000000000001'),
  ('a0000000-0000-0000-0000-000000000006', 'Off task',       'negative', 6,  '00000000-0000-0000-0000-000000000001'),
  ('a0000000-0000-0000-0000-000000000007', 'Disruption',     'negative', 7,  '00000000-0000-0000-0000-000000000001'),
  ('a0000000-0000-0000-0000-000000000008', 'Unkind',         'negative', 8,  '00000000-0000-0000-0000-000000000001'),
  ('a0000000-0000-0000-0000-000000000009', 'No equipment',   'negative', 9,  '00000000-0000-0000-0000-000000000001'),
  ('a0000000-0000-0000-0000-000000000010', 'Not listening',  'negative', 10, '00000000-0000-0000-0000-000000000001');

INSERT INTO progress_skills (id, name, kind, sort_order, created_by) VALUES
  ('a1000000-0000-0000-0000-000000000001', 'Speaking',  'attainment', 1, '00000000-0000-0000-0000-000000000001'),
  ('a1000000-0000-0000-0000-000000000002', 'Listening', 'attainment', 2, '00000000-0000-0000-0000-000000000001'),
  ('a1000000-0000-0000-0000-000000000003', 'Reading',   'attainment', 3, '00000000-0000-0000-0000-000000000001'),
  ('a1000000-0000-0000-0000-000000000004', 'Writing',   'attainment', 4, '00000000-0000-0000-0000-000000000001'),
  ('a1000000-0000-0000-0000-000000000005', 'Effort',    'effort',     5, '00000000-0000-0000-0000-000000000001');

INSERT INTO behaviour_points (id, student_id, class_id, occurred_on, category_id, value, created_by) VALUES
  ('a2000000-0000-0000-0000-000000000001', '30000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000001',
   '2026-09-12', 'a0000000-0000-0000-0000-000000000001', 1, '00000000-0000-0000-0000-000000000002');

INSERT INTO skill_grades (id, student_id, class_id, skill_id, assessed_on, scale, grade, created_by) VALUES
  ('a3000000-0000-0000-0000-000000000001', '30000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000001',
   'a1000000-0000-0000-0000-000000000001', '2026-09-19', 'expectations', 2, '00000000-0000-0000-0000-000000000002');
