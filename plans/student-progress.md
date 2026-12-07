# Student progress (hshb-portal)

**Goal:** A **Progress** area where teachers, during a lesson or afterwards, can see their class, award behaviour points, and record homework, test marks, skill grades, notes and targets against the date they happened, then look back over everything recorded. The headteacher and admins see and manage the same data for every class. Every addition, change and deletion is audited: who did it, what changed (old and new values) and when, and staff can see that history in the app. The parent–teacher review report (separate plan) is built from this data. Attendance stays on its own page.

---

## 0. Decisions

| #   | Decision                    | Outcome                                                                                                                                                                                                                                                                                                                                                                                                  |
| --- | --------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | **Where**                   | New top-level route `/progress`, in the sidebar for every staff role. Attendance stays on `/attendance`: this area neither records nor reads attendance. The class page links to the register and nothing more.                                                                                                                                                                                          |
| 2   | **Scope per role**          | Teachers: their own classes (`classes.teacher_id`), current year. Admin and headteacher: every class, any year, record and edit. Secretary: view only, current year only.                                                                                                                                                                                                                                |
| 3   | **Every entry dated**       | Each record has the date it **happened** (the lesson date), separate from when it was typed. Reports filter on the lesson date, so an entry made later still lands in the right period.                                                                                                                                                                                                                  |
| 4   | **Retrospective entry**     | One "Recording for" date on the class page, default today. Allowed range: the class's academic-year start to the earlier of the year end and today. The student must have been enrolled in the class on that date. If the date isn't today, an amber banner says so.                                                                                                                                     |
| 5   | **Points**                  | ±1 per tap, as in ClassDojo. The sign comes from the category (positive or negative). Categories are managed in settings, not hard-coded. Points can be given on any date in range, not only lesson days.                                                                                                                                                                                                |
| 6   | **Grades**                  | Skill grades are dated snapshots, so the year shows as a trend. Attainment uses the class's grading scale (§3.1); Effort uses the 3-point expectations scale for every class. Labels live in code.                                                                                                                                                                                                       |
| 7   | **Writing and editing**     | Teachers record only in their own class in the current year (`isClassOpen`), and edit or delete only their own entries, within 14 days of the entry's lesson date. Admin and headteacher record, edit and delete anything, in any class and year. Homework and test marking sheets belong to the class: anyone who can record for the class can mark them, whoever set them.                             |
| 8   | **Undo**                    | A quick award can be undone for **5 minutes** after it was created. A 10-second toast offers Undo straight away; after that, the entry shows an Undo button (with a countdown) until the 5 minutes are up, to its creator and to anyone else allowed to delete it. Undo deletes the row, with no confirmation, even if the class has since closed. Both the addition and the undo appear in the history. |
| 9   | **Student moves class**     | Entries keep the class they were recorded in. The student page shows entries from every class in the year. Teachers can see entries other teachers recorded for their student in other classes, but cannot edit them.                                                                                                                                                                                    |
| 10  | **Leavers**                 | Entries are kept. Leavers drop off the lesson tiles and whole-class awards, but stay in the timeline and admin views.                                                                                                                                                                                                                                                                                    |
| 11  | **Incidents**               | Unchanged. Serious behaviour stays an incident (parent notified); points are for everyday behaviour. Safeguarding concerns go to the DSL through incidents, not notes. The student sheet links to "Report incident" with the student pre-filled.                                                                                                                                                         |
| 12  | **Offline**                 | Writes need a connection, as `plans/offline-read-only-mode.md` already assumes. No write queue.                                                                                                                                                                                                                                                                                                          |
| 13  | **ClassDojo**               | Not built in this plan. `behaviour_points.source` exists so a later CSV import fits without a schema change.                                                                                                                                                                                                                                                                                             |
| 14  | **Who changed what, when**  | Every addition, edit and deletion writes to the existing `audit_log`: who, when, and the values. Every row also stores who added it and who last changed it, and when. Every per-student row stores `student_id`. See §5.                                                                                                                                                                                |
| 15  | **One audit entry per row** | Bulk saves (whole-class award, homework marking sheet, test marks) write one audit entry per row changed. Rows that didn't change write nothing.                                                                                                                                                                                                                                                         |
| 16  | **No rollback**             | Not planned. The history shows what happened; a mistake is fixed by editing the entry again, and that edit is audited too.                                                                                                                                                                                                                                                                               |
| 17  | **SEN and medical**         | Not shown in the Progress area. They stay on `/students/[id]` under the existing `canSeeStudentMedical` rule. Allergies stay on the alerts strip, as on `ClassRegisterCard` today.                                                                                                                                                                                                                       |
| 18  | **Notes visibility**        | Every note, including concerns, is visible to everyone who can view the student. No private notes.                                                                                                                                                                                                                                                                                                       |
| 19  | **Cover teachers**          | Not supported. Admin or headteacher records on their behalf. A class-staff link is a later plan.                                                                                                                                                                                                                                                                                                         |
| 20  | **Retention**               | Progress data and its audit rows are kept for 6 years after the student leaves, then deleted together. The privacy notice is updated to mention progress records. The deletion job is a later plan; this plan makes it possible by putting `student_id` on every per-student row and in every audit entry.                                                                                               |

---

## 1. Repo realities

| Fact (verified)                                                                                                                                                                                                                                                                   | Consequence                                                                                                                     |
| --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| A class has exactly one teacher, `classes.teacher_id`. `getClassesByTeacher` returns that teacher's active current-year classes. `/classes/[id]` checks `cls.teacher_id !== actor.staffId`.                                                                                       | The same check gates teachers here.                                                                                             |
| `isClassOpen(cls, currentYear)` is `cls.active && cls.academic_year_id === currentYear.id`.                                                                                                                                                                                       | Teachers' writes require an open class.                                                                                         |
| `student_classes` has `start_date` / `end_date`; `staysOverlapping` exists in `src/db`.                                                                                                                                                                                           | Add `getClassRosterOn(classId, date)`. The roster follows the chosen date.                                                      |
| `runAction` returns `{ data }` for stay-on-page actions and writes one audit entry from its `audit` option; `details` defaults to the (redacted) input.                                                                                                                           | Progress actions pass explicit `details`. `audit` gains an `entries` list form for bulk saves (§5.2).                           |
| `logAuditEvent` is fire-and-forget; a failed write is logged, never shown.                                                                                                                                                                                                        | Accepted (§5.4). Each row's own tracking columns are the backstop.                                                              |
| `src/lib/auditChanges.ts` already returns `{ field: { from, to } }` for changed fields.                                                                                                                                                                                           | Reused for every update's audit details, with tracking columns excluded.                                                        |
| `audit_log` is indexed on `created_at`, `entity` and `staff_id`. No page reads it today. Existing entity names are singular snake case (`lesson_plan`, `staff_payroll`).                                                                                                          | Add an index on (`entity`, `entity_id`). New entities follow the same naming.                                                   |
| Existing tables (e.g. `lesson_plans`) have `created_by uuid not null`, `updated_by uuid`, `created_at` and `updated_at` both `not null default now()`, `updated_at` with `$onUpdate(stamp)`; staff FKs have no `on delete` rule. Staff are marked as leavers, not deleted (#113). | New tables copy this exactly. "Edited by" is shown when `updated_by` is set.                                                    |
| `permissions.ts` functions are all `(role: StaffRole) => boolean`.                                                                                                                                                                                                                | Role-only `can*` functions, plus `assertCanRecordForClass` and `assertCanEditEntry` for class and ownership checks (§7).        |
| `src/lib/routes.ts` drives the proxy, sidebar and `requireRouteAccess`; `routeForPath` is longest-prefix. `IconName` is a union; `PortalSidebar`'s `ICONS` is `Record<IconName, …>`.                                                                                              | `/progress` (all staff, nav), `/progress/settings` and `/progress/changes` (admin and head, `nav: false`). New icon `progress`. |
| `e2e/tests/permissions/entitlements.e2e.ts` is driven by `ROUTE_RULES`.                                                                                                                                                                                                           | Add rows for each new route as it ships.                                                                                        |
| `stageRank` in `src/lib/classes.ts` recognises Nursery … Year 6, GCSE I–III, A Level from a class's name or year group.                                                                                                                                                           | Used to default a class's grading scale (§3.1); the stored value is authoritative.                                              |
| `lesson_plans` is unique per class and date.                                                                                                                                                                                                                                      | The class page links to the lesson plan for the chosen date with one lookup.                                                    |
| `students` has `allergies`, `photo_video_consent`, `may_leave_unaccompanied` and `date_of_birth`.                                                                                                                                                                                 | The alerts strip needs no new data.                                                                                             |
| `/incidents/new` reads only `?type=`.                                                                                                                                                                                                                                             | Add `?studentId=`.                                                                                                              |
| AGENTS.md: `.enableRLS()` on every table, migrations via `npm run db:generate`, no PL/pgSQL or triggers, `DbError` for rule breaks, `*.int.spec.ts` against local Postgres, aggregation in SQL.                                                                                   | Followed throughout.                                                                                                            |

---

## 2. Pages

| Route                                            | Who                                                            | Purpose                                                                                                                                                               |
| ------------------------------------------------ | -------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `/progress`                                      | All staff                                                      | Class list. A teacher with one class goes straight to it. Admin and head see every class of the selected year with a summary (§2.3); secretary sees the current year. |
| `/progress/[classId]`                            | Class teacher, head, admin; secretary read-only (current year) | The lesson page (§2.1).                                                                                                                                               |
| `/progress/[classId]/students/[studentId]`       | Same                                                           | One student: summary, full timeline, key details (§2.2).                                                                                                              |
| `/progress/[classId]/homework/[homeworkId]`      | Same                                                           | Mark one piece of homework for the whole class.                                                                                                                       |
| `/progress/[classId]/assessments/[assessmentId]` | Same                                                           | Enter marks for one test.                                                                                                                                             |
| `/progress/settings`                             | Admin, head                                                    | Behaviour categories, skills, review periods.                                                                                                                         |
| `/progress/changes`                              | Admin, head                                                    | Change log: every addition, edit and deletion across all classes (§5.3).                                                                                              |

### 2.1 Lesson page: `/progress/[classId]`

**Header:** class name, the "Recording for" date picker, links to the register and to the lesson plan for that date.

**Tabs:** Students · Summary · Homework · Assessments · Activity

**Alerts strip** (top of the Students tab):

- Allergies: count, expands to names and allergy
- Must not be photographed: names
- May leave unaccompanied: names, for the end of the lesson
- Birthdays today or this week
- Homework due on the chosen date, with a "Mark it" link (phase 2)

No SEN or medical details (decision 17).

**Students tab (used during the lesson).** A grid of student tiles with large tap targets, usable one-handed on a phone.

```
┌─────────────────────────────────────────────────┐
│ Year 3 · Progress              Register ▸  Plan ▸ │
│ Recording for  [ Sat 5 Dec ▾ ]                    │
│ Students  Summary  Homework  Assessments  Activity│
├─────────────────────────────────────────────────┤
│ Allergies 2 · No photos 1 · Leaves alone 3        │
│ Homework due today: "Spelling p.12"      Mark ▸   │
├─────────────────────────────────────────────────┤
│ [ Select ]                        [ Whole class ] │
│ ┌──────────┐ ┌──────────┐ ┌──────────┐            │
│ │ Eleni P. │ │ Nikos K. │ │ Maria S. │            │
│ │ +3   −0  │ │ +1   −1  │ │ +0   −0  │            │
│ │ allergy  │ │          │ │ birthday │            │
│ └──────────┘ └──────────┘ └──────────┘            │
└─────────────────────────────────────────────────┘
```

- A tile shows the student's name, their +/− for the chosen date, and alert markers.
- Tapping a tile opens the quick-entry sheet:

```
Eleni Papadopoulou                         Profile ▸
Positive    [Effort] [Participation] [Kindness] [Speaking Greek]
Needs work  [Off task] [Disruption] [Unkind] [No equipment]
Note (optional) ____________________________________
Recent      +1 Kindness · 2 min ago            [Undo 3:12]
More: [Grade] [Note] [Target] [Report incident ▸]
```

- One tap on a category saves the point, with the note if one was typed first. A 10-second Undo toast follows; the sheet's Recent list keeps an Undo button on each point for 5 minutes (decision 8).
- **Select** mode: tick several tiles (or **Whole class**: everyone enrolled on the chosen date), then use the same sheet. Each selected student gets one point.

**Summary tab.** One row per student for a chosen period: review-period shortcuts, This term, or a custom range.

| Column                                       | Source                                                  |
| -------------------------------------------- | ------------------------------------------------------- |
| +, −, net points                             | `behaviour_points`                                      |
| Most frequent category                       | `behaviour_points`                                      |
| Homework done                                | (completed + late) ÷ (completed + late + not completed) |
| Latest grade per skill, ↑ ↓ against previous | `skill_grades`                                          |
| Last test %                                  | `assessment_results`                                    |
| Open targets                                 | `student_targets`                                       |
| Last note                                    | `student_notes`                                         |

Sortable, and prints as one class sheet.

**Homework tab.** A list, newest first, showing "x of y done" for each. **Set homework** asks for title, description, set date and due date. The marking page lists every student with four buttons (Completed / Late / Not completed / Not assigned) and a **Mark everyone completed** button, so the teacher only taps the exceptions. An unmarked student (no row yet) means "not checked yet", which is different from Not assigned.

**Assessments tab.** A list of tests with the class average. **New test** asks for title, date, maximum mark and type. The marks page has one row per student: mark, Absent toggle and comment. Tab and Enter move down the list, and the average and range update as marks are typed.

**Activity tab (all data points).** One list of everything recorded for the class: points, homework marks, test marks, grades, notes and targets. Filters: type, student, date range, recorded by. Each row shows the lesson date, student, entry, "Added by … on …", "Edited by … on …" if it has changed, a **History** link (§5.3), Undo while within 5 minutes, and Edit / Delete where allowed. Paged.

### 2.2 Student page

- **Header:** name, class, link to the full record at `/students/[id]`, alerts from the strip that apply to this student.
- **Summary cards** for the chosen period: points (+/− and by category), homework %, latest grade per skill with a small trend across the year, test results, open targets, recent notes.
- **Timeline:** the Activity list filtered to this student, across all their classes this year (read-only for entries from classes the viewer can't edit), with the same "Added by / Edited by" lines and History links.
- **Add:** point, grade, note or target, using the same forms as the lesson page.

### 2.3 Admin and headteacher

- **`/progress` overview:** one row per class: students, points this period, homework set and marked, tests, % of students graded this review period, date of the last entry. Shows which classes have gaps before a review evening.
- **Full access:** open any class or student page with full edit rights, in any academic year.
- **Activity across classes** (`/progress?view=activity`): the same filters plus class, and a CSV download.
- **Change log** (`/progress/changes`): see §5.3.
- **`/progress/settings`:**
  - Behaviour categories: name, positive or negative, order, active
  - Skills: name, kind (attainment or effort), order, active
  - Review periods per academic year: name, start, end
  - Anything already used is archived rather than deleted. Names stay unique, so an archived item is restored rather than re-created; the create form offers "Restore" when the name matches an archived one.

---

## 3. Data recorded

| Entry           | Fields                                                                                                              | Why                                                                                                                               |
| --------------- | ------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------- |
| Behaviour point | date, student, category, note                                                                                       | Everyday behaviour, positive and negative.                                                                                        |
| Homework        | set date, due date, title, description; per student: status and note                                                | Completion rate.                                                                                                                  |
| Test or exam    | date, title, maximum mark, type (class test, end of term, mock, external); per student: mark or absent, and comment | Marks over the year. "External" covers GCSE and A level Greek and Ellinomatheia.                                                  |
| Skill grade     | date, student, skill, grade, comment                                                                                | Speaking, Listening, Reading and Writing attainment, plus Effort. Recorded each review period, so progress shows across the year. |
| Note            | date, student, kind (achievement, concern, general, handover), text                                                 | Things worth raising at the review. A handover note is the end-of-year note for next year's teacher.                              |
| Target          | set date, student, text, status (open, achieved, dropped), date closed                                              | What the student is working on; the next review checks it.                                                                        |
| Review period   | academic year, name, start, end                                                                                     | Date-range shortcuts for summaries and reports, and "who hasn't been graded this period?"                                         |

### 3.1 Grading scales (in code, `src/lib/progress.ts`)

| Scale          | Stored grade | Labels                                                                 | Used for                                     |
| -------------- | ------------ | ---------------------------------------------------------------------- | -------------------------------------------- |
| `expectations` | 1–3          | 1 Requires improvement · 2 Meets expectations · 3 Exceeds expectations | Attainment below GCSE; Effort in every class |
| `gcse`         | 1–9          | 1 … 9 (9 highest)                                                      | Attainment in GCSE classes                   |
| `a_level`      | 0–6          | U · E · D · C · B · A · A\*                                            | Attainment in A Level classes                |

- Each class has a `grading_scale` (`expectations` / `gcse` / `a_level`), set by admin on the class form. The form defaults it from the class name with `stageRank` (GCSE → `gcse`, A Level → `a_level`, otherwise `expectations`); the migration backfills existing classes the same way.
- An attainment grade uses its class's scale; an Effort grade always uses `expectations`.
- Each `skill_grades` row stores the `scale` it was recorded on, so changing a class's scale later never reinterprets old grades. Trends compare only grades on the same scale.

**Suggested routine** (school practice, not enforced): a baseline grade per skill in the first 3–4 weeks of the year, then one per review period.

---

## 4. Schema: `src/db/schema.ts`

Every new table has a uuid primary key, `.enableRLS()`, and named foreign keys, indexes and checks in the existing style. Small fixed sets use `text` plus a `CHECK`, as `attendance.status` does.

**Tracking columns** on every new table, copied from `lesson_plans`:

| Column       | Definition                                        | Meaning                                                 |
| ------------ | ------------------------------------------------- | ------------------------------------------------------- |
| `created_by` | `uuid not null`, FK `staff`                       | Staff member who added the row                          |
| `created_at` | `timestamptz not null default now()`              | When it was added                                       |
| `updated_by` | `uuid`, FK `staff`                                | Staff member who last changed it (null if never)        |
| `updated_at` | `timestamptz not null default now()`, `$onUpdate` | When it was last changed (equals `created_at` if never) |

Every **per-student** table also has `student_id not null` (decision 20).

| Table                  | Columns (plus tracking columns)                                                                         | Constraints and indexes                                                                                            |
| ---------------------- | ------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| `behaviour_categories` | name, kind (`positive` / `negative`), sort_order, active                                                | unique(name)                                                                                                       |
| `behaviour_points`     | student_id, class_id, occurred_on, category_id, value (smallint), note, source (`portal` / `classdojo`) | value ≠ 0; value is −1 or 1 when source is `portal`; indexes (class_id, occurred_on) and (student_id, occurred_on) |
| `homework`             | class_id, set_on, due_on, title, description                                                            | due_on ≥ set_on; index (class_id, due_on)                                                                          |
| `homework_records`     | homework_id, student_id, status (`completed` / `late` / `not_completed` / `not_assigned`), note         | unique(homework_id, student_id); cascade with homework                                                             |
| `assessments`          | class_id, held_on, title, kind, max_mark (numeric)                                                      | max_mark > 0; index (class_id, held_on)                                                                            |
| `assessment_results`   | assessment_id, student_id, mark (numeric), absent, comment                                              | unique(assessment_id, student_id); absent if and only if mark is null; mark ≥ 0                                    |
| `progress_skills`      | name, kind (`attainment` / `effort`), sort_order, active                                                | unique(name)                                                                                                       |
| `skill_grades`         | student_id, class_id, skill_id, assessed_on, scale, grade (smallint), comment                           | grade within the scale's range (one CHECK per scale); index (student_id, skill_id, assessed_on desc)               |
| `student_notes`        | student_id, class_id, noted_on, kind, body                                                              | index (student_id, noted_on)                                                                                       |
| `student_targets`      | student_id, class_id, set_on, body, status, closed_on                                                   | closed_on is set if and only if status isn't `open`; closed_on ≥ set_on                                            |
| `review_periods`       | academic_year_id, name, start_date, end_date                                                            | end_date ≥ start_date; unique(academic_year_id, name)                                                              |

**Existing tables:**

- `classes`: add `grading_scale text not null default 'expectations'` with a CHECK; a custom migration backfills GCSE and A Level classes from their names.
- `audit_log`: add index `idx_audit_log_entity_entity_id` on (`entity`, `entity_id`).

**Foreign keys:** student and class cascade, as `attendance` does. Category and skill restrict (archive instead of deleting). Staff FKs have no `on delete` rule, as on `lesson_plans`.

**Rules checked in TypeScript** (throw `DbError`):

- The point's sign matches its category.
- A mark is no more than the test's maximum.
- The date falls between the class's academic-year start and the earlier of its end and today.
- The student was enrolled in the class on that date.
- A grade's scale matches its skill and class (§3.1) and the grade is in range.

**Default data:** a custom migration (`npx drizzle-kit generate --custom --name=progress_defaults`) inserts default categories and skills, so production starts populated. `created_by` needs a staff id, so the migration uses the first admin by `created_at`; if there is none (a fresh local database), `supabase/seed.sql` inserts them instead.

- **Positive:** Effort, Participation, Kindness, Speaking Greek, Helping others
- **Negative:** Off task, Disruption, Unkind, No equipment, Not listening
- **Skills:** Speaking, Listening, Reading, Writing (attainment); Effort (effort)

---

## 5. Audit: who changed what, and when

### 5.1 What is recorded

Every addition, edit and deletion of a progress entry or setting writes one `audit_log` row per row changed:

| Change   | `action` | `details`                                                                            |
| -------- | -------- | ------------------------------------------------------------------------------------ |
| Addition | `create` | The new row's values                                                                 |
| Edit     | `update` | Each changed field with its old and new value: `{ "grade": { "from": 2, "to": 3 } }` |
| Deletion | `delete` | The row's values just before it was deleted; `undo: true` when it was an Undo        |

- **Who:** `staff_id`. **When:** `created_at`, server time.
- **What:** `entity` is the singular table name (`behaviour_point`, `homework_record`, `assessment_result`, `skill_grade`, …), `entity_id` the row's id.
- `details` always includes `student_id` and `class_id` where the row has them, so the change log can filter by them and retention can find them.
- The lesson date is part of the values, so a retrospective entry reads "for Sat 5 Dec, entered Mon 7 Dec 19:40 by …".
- Saving a form where nothing changed writes nothing.

### 5.2 How it is written

- Update and delete functions in `src/db` read the row and write the change in one transaction, and return `{ before, after }`.
- `auditChanges(before, after)` from `src/lib/auditChanges.ts` builds the `{ from, to }` details, with the tracking columns excluded.
- `runAction`'s `audit` option gains a list form, `entries: (result, input) => AuditEntry[]`, so a bulk save writes one audit row per changed row. Single-row actions keep the existing form.
- Action specs assert the exact audit entries for each action: add, edit, delete, bulk save, undo, and a save with no changes.

### 5.3 Where people see it

- **On every entry** (Activity tab, student timeline): "Added by Maria K., Sat 5 Dec 10:42", and "Edited by Admin, Mon 7 Dec 09:10" when `updated_by` is set. These come from the row's tracking columns.
- **History** on an entry: every audit row for it, newest first: who, when, and each field's old → new value, with category and skill ids shown as names.
- **Change log** `/progress/changes` (admin and head): all progress audit rows, newest first. Filters: staff member, class, student, type of entry, action, date range. Deleted entries are visible only here.
- History follows the entry's view rule: teachers see it for entries they can see (§0 decision 9), the secretary for current-year entries.

### 5.4 Limits

- **No rollback.** Mistakes are fixed by editing again, which is also audited.
- **Audit writes don't block saves** (as elsewhere in the portal). If one fails it is logged on the server; the row's tracking columns still show who last changed it.
- **Views aren't logged**, only additions, edits and deletions.
- **Privacy:** audit rows hold the same data as the entries, note text included. History is shown only to people who can see the entry. Retention: decision 20.

---

## 6. Data layer: `src/db`

| File                                                        | Functions                                                                                                                                                       |
| ----------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `progress-settings.ts`                                      | List, create, update, archive and restore categories, skills and review periods                                                                                 |
| `behaviour-points.ts`                                       | `awardPoints` (one or many students, one transaction), `updatePoint`, `deletePoint`, `getPointTotalsForDate(classId, date)`                                     |
| `homework.ts`                                               | `setHomework`, `updateHomework`, `getHomeworkForClass`, `saveHomeworkMarks` (upsert per student; returns only the rows that changed, with before and after)     |
| `assessments.ts`                                            | `createAssessment`, `updateAssessment`, `saveAssessmentResults` (as above), `getAssessmentsForClass` (average computed in SQL)                                  |
| `skill-grades.ts`, `student-notes.ts`, `student-targets.ts` | Create, update and delete; latest grade per skill with `DISTINCT ON`                                                                                            |
| `progress-summary.ts`                                       | `getClassProgressSummary(classId, from, to)`, `getStudentProgressSummary(studentId, from, to)`, `getProgressOverview(yearId, from, to)`; all aggregation in SQL |
| `progress-feed.ts`                                          | `getProgressFeed({ classId?, studentId?, from, to, types?, recordedBy?, cursor })`: a `unionAll` of the entry tables into one row shape, with tracking columns  |
| `progress-audit.ts`                                         | `getEntryHistory(entity, entityId)`, `getProgressChanges({ staffId?, classId?, studentId?, entity?, action?, from, to, cursor })`                               |
| `classes.ts`                                                | `getClassRosterOn(classId, date)`; `grading_scale` on create and update                                                                                         |

Each file gets an `*.int.spec.ts` covering:

- enrolment on the chosen date
- future dates and dates outside the academic year are rejected
- the point's sign matches its category
- a mark above the maximum is rejected
- a grade outside its scale, or on the wrong scale, is rejected
- upserts can be repeated safely, and report only rows that really changed
- update and delete return the correct before and after
- tracking columns and `student_id` are set on add, and `updated_by` on edit
- feed ordering and filters
- change-log filters by class, student and staff
- summary maths, including Late counted as done and Not assigned left out of homework %

---

## 7. Permissions: `src/lib/permissions.ts` and `PERMISSIONS.md`

Role-only functions, in the existing `(role) => boolean` style:

| Function                    | teacher | admin | headteacher | secretary |
| --------------------------- | ------- | ----- | ----------- | --------- |
| `canViewProgress`           | Yes     | Yes   | Yes         | Yes       |
| `canRecordProgress`         | Yes     | Yes   | Yes         | -         |
| `canEditAnyProgress`        | -       | Yes   | Yes         | -         |
| `canViewPastYearProgress`   | -       | Yes   | Yes         | -         |
| `canManageProgressSettings` | -       | Yes   | Yes         | -         |
| `canViewProgressChangeLog`  | -       | Yes   | Yes         | -         |

Class and entry checks, called by every page and action so a teacher can't reach another class by changing an id:

- **`assertCanViewClass(actor, cls, currentYear)`**: teachers need `cls.teacher_id === actor.staffId` and the current year; the secretary needs the current year; admin and head always pass.
- **`assertCanRecordForClass(actor, cls, currentYear)`**: teachers need their own class and `isClassOpen`; admin and head always pass; the secretary never does.
- **`assertCanEditEntry(actor, entry, cls, currentYear, now)`**: admin and head always pass. A teacher must pass `assertCanRecordForClass`, be `entry.created_by`, and be within 14 days of the entry's lesson date. Marking sheets (homework records, assessment results) use `assertCanRecordForClass` only (decision 7).
- **`canUndoEntry(actor, entry, now)`**: within 5 minutes of `entry.created_at`, and either the creator or someone with `canEditAnyProgress`.

---

## 8. Phases

| Phase                     | Delivers                                                                                                                                                                                                                                                                                                                                                                        |
| ------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **1. In-lesson basics**   | Class grading scale; settings (categories, skills); behaviour points, notes, skill grades; the feed and History for those; `/progress`; the lesson page's Students tab with quick entry, select mode, 5-minute undo and retrospective date; the student page with timeline; auditing of every write and "Added by / Edited by" lines; permissions, nav entry, entitlement rows. |
| **2. Homework and tests** | Homework and its marking page; assessments and the marks page; targets; review periods; Summary tab; Activity tab; homework-due alert. All audited as in phase 1.                                                                                                                                                                                                               |
| **3. Year-long view**     | Admin overview with coverage; activity across classes with CSV download; change log `/progress/changes`; pre-filled incidents; lesson-plan link.                                                                                                                                                                                                                                |
| **4. Later**              | Lesson tools (random name picker, group maker); ClassDojo CSV import; parent review report (own plan); retention deletion job; class-staff link for cover teachers; participation in school events; review-meeting notes.                                                                                                                                                       |

Status: phases 1, 2 and 3 are built (this branch); phase 4 is not started.

### 8.1 Commits

Each phase is one branch and PR. Each commit carries its own tests and leaves `npm test`, `npm run test:int` and the type check green.

**Phase 1**

1. `src/lib/progress.ts` scales and labels; `auditChanges` option to exclude tracking columns.
2. `runAction` audit `entries` list form.
3. `classes.grading_scale` column, backfill migration, class form field defaulted from `stageRank`.
4. Schema: categories, skills, behaviour points, skill grades, notes; `audit_log (entity, entity_id)` index; defaults migration and seed.
5. `getClassRosterOn` and the shared date and enrolment checks.
6. Data layer: progress settings.
7. Data layer: behaviour points, skill grades, notes.
8. `progress-feed.ts` (points, grades, notes) and `getEntryHistory`.
9. Permissions: `can*` functions, the class and entry checks, `PERMISSIONS.md`.
10. Routes, icon, sidebar, entitlement rows for `/progress` and `/progress/settings`.
11. `/progress/settings` page and actions.
12. `/progress` class list.
13. Lesson page Students tab: tiles, date picker and banner, alerts strip, register link.
14. Quick-entry sheet: award, select mode, whole class, Undo toast and 5-minute Undo.
15. Grade and note forms; Report incident link.
16. Student page: summary cards, timeline, Added/Edited lines, History panel.
17. E2E: teacher lesson flow; other teacher and secretary denied writes; teacher can't edit after 14 days.

**Phase 2**

1. Schema: homework, homework records, assessments, assessment results, targets, review periods.
2. Data layer: homework and marks.
3. Data layer: assessments and results.
4. Data layer: targets; review periods in settings.
5. Feed and history cover the new entry types.
6. Homework tab and marking page; homework-due alert.
7. Assessments tab and marks page.
8. Targets on the lesson and student pages; review periods in settings UI.
9. `progress-summary.ts` and the Summary tab with print view.
10. Activity tab.
11. E2E: homework marking and test marks.

**Phase 3**

1. `getProgressOverview` and the admin overview on `/progress`.
2. Activity across classes with CSV download.
3. `getProgressChanges`, `/progress/changes`, its route and entitlement row.
4. `/incidents/new?studentId=`.
5. Lesson-plan link in the lesson page header.

---

## 9. Out of scope

- Attendance: not recorded or read here.
- Parent access: staff only.
- Report generation: a separate plan that reads these tables.
- Writing while offline.
- Rolling back changes.
- SEN and medical details in the Progress area.
- Cover teachers and assistants recording.
- The retention deletion job (phase 4).

---

## 10. Open questions

None blocking. Raise if they come up during build:

1. Does Ellinomatheia need its own grade scale, or is it recorded only as an external test mark?
2. Should the review report (separate plan) show Effort grades to parents?
