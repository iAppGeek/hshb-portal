# Student progress (hshb-portal)

**Goal:** A **Progress** area where teachers, during a lesson or afterwards, can see their class, award behaviour points, and record homework, test marks, skill grades, notes and targets against the date they happened, then look back over everything recorded. The headteacher and admins see and manage the same data for every class. Every addition, change and deletion is audited: who did it, what changed (old and new values) and when, and staff can see that history in the app. The parent–teacher review report (separate plan) is built from this data. Attendance stays on its own page.

---

## 0. Decisions

| #   | Decision                       | Outcome                                                                                                                                                                                                                                                                                |
| --- | ------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | **Where**                      | New top-level route `/progress`, in the sidebar for every staff role. Attendance stays on `/attendance`: this area neither records nor reads attendance. The class page links to the register and nothing more.                                                                        |
| 2   | **Scope per role**             | Teachers: their own classes (`classes.teacher_id`), current year. Headteacher and admin: every class, any year, record and edit. Secretary: view only.                                                                                                                                 |
| 3   | **Every entry dated**          | Each record has the date it **happened** (the lesson date), separate from when it was typed. Reports filter on the lesson date, so an entry made later still lands in the right period.                                                                                                |
| 4   | **Retrospective entry**        | One "Recording for" date on the class page, default today. Allowed range: the class's academic-year start to today. The student must have been enrolled in the class on that date. If the date isn't today, an amber banner says so to prevent recording on the wrong day by accident. |
| 5   | **Points**                     | ±1 per tap, as in ClassDojo. The sign comes from the category (positive or negative). Categories are managed in settings, not hard-coded.                                                                                                                                              |
| 6   | **Grades**                     | Skill grades are dated snapshots, so the year shows as a trend. Fixed 4-point attainment scale relative to the class's level; effort has its own 4-point scale. Labels live in code.                                                                                                   |
| 7   | **Editing**                    | Teachers edit or delete only their own entries, and only while the class is open (`isClassOpen`). Admin and headteacher can edit any entry.                                                                                                                                            |
| 8   | **Undo**                       | A quick award shows a 10-second Undo toast, because mis-taps are common on a phone. Undo deletes the row just created. Both the addition and the undo appear in the history.                                                                                                           |
| 9   | **Student moves class**        | Entries keep the class they were recorded in. The student page shows entries from every class.                                                                                                                                                                                         |
| 10  | **Leavers**                    | Entries are kept. Leavers drop off the lesson tiles but stay in the timeline and admin views.                                                                                                                                                                                          |
| 11  | **Incidents**                  | Unchanged. Serious behaviour stays an incident (parent notified); points are for everyday behaviour. The student sheet links to "Report incident" with the student pre-filled.                                                                                                         |
| 12  | **Offline**                    | Writes need a connection, as the offline read-only plan already assumes. No write queue.                                                                                                                                                                                               |
| 13  | **ClassDojo**                  | Not built in this plan. `behaviour_points.source` exists so a later CSV import fits without a schema change.                                                                                                                                                                           |
| 14  | **Who changed what, and when** | Every addition, edit and deletion writes to the existing `audit_log`: who, when, and the values (the new row, the old and new value of each changed field, or the deleted row). Each row also stores who added it and who last changed it, and when. See §5.                           |
| 15  | **One audit entry per row**    | Bulk saves (whole-class award, homework marking sheet, test marks) write one audit entry per row changed, so each entry's history is a simple lookup. Rows that didn't change write nothing.                                                                                           |
| 16  | **No rollback**                | Not planned. The history shows what happened; a mistake is fixed by editing the entry again, and that edit is audited too.                                                                                                                                                             |

---

## 1. Repo realities

| Fact (verified)                                                                                                                                                                                                                            | Consequence                                                                                                                                                   |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| A class has exactly one teacher, `classes.teacher_id`. `getClassesByTeacher` returns that teacher's active current-year classes.                                                                                                           | The teacher check is `cls.teacher_id === actor.staffId`, as on `/classes/[id]`. Cover teachers and assistants can't record (open question 7).                 |
| `/students/[id]` already restricts teachers to their own students (`getStudentIdsByTeacher`) and hides medical and SEN details from them (`canSeeStudentMedical`).                                                                         | Progress links to the existing student record instead of duplicating it. Whether teachers should see SEN and medical details in class is open question 1.     |
| `isClassOpen(cls, currentYear)`: only open classes can take registers.                                                                                                                                                                     | The same rule gates teachers' writes here.                                                                                                                    |
| `student_classes` has `start_date` / `end_date`. `getEnrolmentsForClass` returns every spell for a class; `getEnrolmentsInRange` is school-wide.                                                                                           | Add `getClassRosterOn(classId, date)` using `staysOverlapping`. The roster follows the chosen date, so a newcomer isn't offered for dates before they joined. |
| `runAction` returns `{ data }` for actions that stay on the page.                                                                                                                                                                          | Quick entry updates the tile from the returned row, with no page re-fetch.                                                                                    |
| `audit_log` holds staff, action, entity, entity id, `details` (jsonb) and time. `runAction` writes one entry per action from its `audit` option; `details` defaults to the form input. HR staff edits already pass `{ existing, record }`. | Progress actions pass explicit `details` with old and new values, not the form input. `audit` gains an `entries` form for bulk saves (§5.2).                  |
| The audit write runs after the save and doesn't block it; a failed write is logged on the server, not shown to the user.                                                                                                                   | Accepted, as for the rest of the portal (§5.4). Each row's own "last changed by" columns are a backstop.                                                      |
| `audit_log` is indexed on `created_at`, `entity` and `staff_id`. No page reads it today.                                                                                                                                                   | Add an index on (`entity`, `entity_id`) for per-entry history, and build the history views (§5.3).                                                            |
| `src/lib/routes.ts` is the single list behind the proxy, sidebar and `requireRouteAccess`. `PortalSidebar`'s `ICONS` is `Record<IconName, …>`.                                                                                             | One route entry and one icon; TypeScript flags a missing icon.                                                                                                |
| `e2e/tests/permissions/entitlements.e2e.ts` is driven by the `ROUTE_RULES` table.                                                                                                                                                          | Add rows for `/progress`, `/progress/settings` and `/progress/changes`.                                                                                       |
| `lesson_plans` is unique per class and date.                                                                                                                                                                                               | The class page can link to the lesson plan for the chosen date with one lookup.                                                                               |
| `ClassRegisterCard` already counts children who must not be photographed. `students` has `allergies`, `photo_video_consent`, `may_leave_unaccompanied` and `date_of_birth`.                                                                | The lesson alerts strip needs no new data.                                                                                                                    |
| `/incidents/new` reads only `?type=`.                                                                                                                                                                                                      | Add `?studentId=` so "Report incident" opens pre-filled.                                                                                                      |
| AGENTS.md: `.enableRLS()` on every table, migrations via `npm run db:generate`, no PL/pgSQL or triggers, `DbError` for rule breaks, `*.int.spec.ts` against local Postgres, aggregation in SQL.                                            | Followed throughout. Audit is written by the app, not by database triggers.                                                                                   |

---

## 2. Pages

| Route                                            | Who                                             | Purpose                                                                                                                                         |
| ------------------------------------------------ | ----------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| `/progress`                                      | All staff                                       | Class list. A teacher with one class goes straight to it. Admin, head and secretary see every class of the selected year with a summary (§2.3). |
| `/progress/[classId]`                            | Class teacher, head, admin; secretary read-only | The lesson page (§2.1).                                                                                                                         |
| `/progress/[classId]/students/[studentId]`       | Same                                            | One student: summary, full timeline, key details (§2.2).                                                                                        |
| `/progress/[classId]/homework/[homeworkId]`      | Same                                            | Mark one piece of homework for the whole class.                                                                                                 |
| `/progress/[classId]/assessments/[assessmentId]` | Same                                            | Enter marks for one test.                                                                                                                       |
| `/progress/settings`                             | Admin, head                                     | Behaviour categories, skills, review periods.                                                                                                   |
| `/progress/changes`                              | Admin, head                                     | Change log: every addition, edit and deletion across all classes (§5.3).                                                                        |

### 2.1 Lesson page: `/progress/[classId]`

**Header:** class name, the "Recording for" date picker, links to the register and to the lesson plan for that date.

**Tabs:** Students · Summary · Homework · Assessments · Activity

**Alerts strip** (top of the Students tab):

- Allergies: count, expands to names and allergy
- Must not be photographed: names
- May leave unaccompanied: names, for the end of the lesson
- SEN and medical flags: only if open question 1 is answered yes
- Birthdays today or this week
- Homework due on the chosen date, with a "Mark it" link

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
More: [Grade] [Note] [Target] [Report incident ▸]
```

- One tap on a category saves the point, with the note if one was typed first. The Undo toast follows.
- **Select** mode: tick several tiles (or **Whole class**), then use the same sheet. Each selected student gets one point.

**Summary tab.** One row per student for a chosen period: review-period shortcuts, This term, or a custom range.

| Column                                       | Source                                  |
| -------------------------------------------- | --------------------------------------- |
| +, −, net points                             | `behaviour_points`                      |
| Most frequent category                       | `behaviour_points`                      |
| Homework done                                | completed ÷ (completed + not completed) |
| Latest grade per skill, ↑ ↓ against previous | `skill_grades`                          |
| Last test %                                  | `assessment_results`                    |
| Open targets                                 | `student_targets`                       |
| Last note                                    | `student_notes`                         |

Sortable, and prints as one class sheet.

**Homework tab.** A list, newest first, showing "x of y done" for each. **Set homework** asks for title, description, set date and due date. The marking page lists every student with three buttons (Completed / Not completed / Not assigned) and a **Mark everyone completed** button, so the teacher only taps the exceptions. An unmarked student (no row yet) means "not checked yet", which is different from Not assigned.

**Assessments tab.** A list of tests with the class average. **New test** asks for title, date, maximum mark and type. The marks page has one row per student: mark, Absent toggle and comment. Tab and Enter move down the list, and the average and range update as marks are typed.

**Activity tab (all data points).** One list of everything recorded for the class: points, homework marks, test marks, grades, notes and targets. Filters: type, student, date range, recorded by. Each row shows the lesson date, student, entry, "Added by … on …", "Edited by … on …" if it has changed, a **History** link (§5.3), and Edit / Delete where allowed. Paged.

### 2.2 Student page

- **Header:** name, class, link to the full record at `/students/[id]`, key alerts.
- **Summary cards** for the chosen period: points (+/− and by category), homework %, latest grade per skill with a small trend across the year, test results, open targets, recent notes.
- **Timeline:** the Activity list filtered to this student, across all their classes this year, with the same "Added by / Edited by" lines and History links.
- **Add:** point, grade, note or target, using the same forms as the lesson page.

### 2.3 Admin and headteacher

- **`/progress` overview:** one row per class: students, points this period, homework set and marked, tests, % of students graded this review period, date of the last entry. Shows which classes have gaps before a review evening.
- **Full access:** open any class or student page with full edit rights, in any academic year.
- **Activity across classes** (`/progress?view=activity`): the same filters plus class, and a CSV download.
- **Change log** (`/progress/changes`): see §5.3.
- **`/progress/settings`:**
  - Behaviour categories: name, positive or negative, order, active
  - Skills: name, scale, order, active
  - Review periods per academic year: name, start, end
  - Anything already used is archived rather than deleted.

---

## 3. Data recorded

| Entry           | Fields                                                                                                              | Why                                                                                                                               |
| --------------- | ------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------- |
| Behaviour point | date, student, category, note                                                                                       | Everyday behaviour, positive and negative.                                                                                        |
| Homework        | set date, due date, title, description; per student: status and note                                                | Completion rate.                                                                                                                  |
| Test or exam    | date, title, maximum mark, type (class test, end of term, mock, external); per student: mark or absent, and comment | Marks over the year. "External" covers GCSE and A level Greek and Ellinomatheia.                                                  |
| Skill grade     | date, student, skill, grade 1–4, comment                                                                            | Speaking, Listening, Reading and Writing attainment, plus Effort. Recorded each review period, so progress shows across the year. |
| Note            | date, student, kind (achievement, concern, general, handover), text                                                 | Things worth raising at the review. A handover note is the end-of-year note for next year's teacher.                              |
| Target          | set date, student, text, status (open, achieved, dropped), date closed                                              | What the student is working on; the next review checks it.                                                                        |
| Review period   | academic year, name, start, end                                                                                     | Date-range shortcuts for summaries and reports, and "who hasn't been graded this period?"                                         |

**Scales** (in code, `src/lib/progress.ts`):

- **Attainment:** 1 Below expected · 2 Working towards · 3 At expected · 4 Above expected. "Expected" means for the class's level, so the same scale works from Nursery to A level.
- **Effort:** 1 Needs improvement · 2 Satisfactory · 3 Good · 4 Excellent.

**Suggested routine** (school practice, not enforced): a baseline grade per skill in the first 3–4 weeks of the year, then one per review period. That gives 3–4 points per skill per year to show progress.

---

## 4. Schema: `src/db/schema.ts`

Every table has a uuid primary key, `.enableRLS()`, and named foreign keys, indexes and checks in the existing style. Small fixed sets use `text` plus a `CHECK`, as `attendance.status` does.

Every new table also has four tracking columns, set by the data layer on every write:

| Column       | Meaning                                          |
| ------------ | ------------------------------------------------ |
| `created_by` | Staff member who added the row                   |
| `created_at` | When it was added (server time)                  |
| `updated_by` | Staff member who last changed it (null if never) |
| `updated_at` | When it was last changed (null if never)         |

| Table                  | Columns (plus tracking columns)                                                                         | Constraints and indexes                                                                                            |
| ---------------------- | ------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| `behaviour_categories` | name, kind (`positive` / `negative`), sort_order, active                                                | unique(name)                                                                                                       |
| `behaviour_points`     | student_id, class_id, occurred_on, category_id, value (smallint), note, source (`portal` / `classdojo`) | value ≠ 0; value is −1 or 1 when source is `portal`; indexes (class_id, occurred_on) and (student_id, occurred_on) |
| `homework`             | class_id, set_on, due_on, title, description                                                            | due_on ≥ set_on; index (class_id, due_on)                                                                          |
| `homework_records`     | homework_id, student_id, status (`completed` / `not_completed` / `not_assigned`), note                  | unique(homework_id, student_id); cascade with homework                                                             |
| `assessments`          | class_id, held_on, title, kind, max_mark (numeric)                                                      | max_mark > 0; index (class_id, held_on)                                                                            |
| `assessment_results`   | assessment_id, student_id, mark (numeric), absent, comment                                              | unique(assessment_id, student_id); absent if and only if mark is null; mark ≥ 0                                    |
| `progress_skills`      | name, scale (`attainment` / `effort`), sort_order, active                                               | unique(name)                                                                                                       |
| `skill_grades`         | student_id, class_id, skill_id, assessed_on, grade (smallint), comment                                  | grade 1–4; index (student_id, skill_id, assessed_on desc)                                                          |
| `student_notes`        | student_id, class_id, noted_on, kind, body                                                              | index (student_id, noted_on)                                                                                       |
| `student_targets`      | student_id, class_id, set_on, body, status, closed_on                                                   | closed_on is set if and only if status isn't `open`                                                                |
| `review_periods`       | academic_year_id, name, start_date, end_date                                                            | end_date ≥ start_date; unique(academic_year_id, name)                                                              |

**Existing table:** add index `idx_audit_log_entity_entity_id` on `audit_log (entity, entity_id)`.

**Foreign keys:** student and class cascade, as `attendance` does. Category and skill restrict (archive instead of deleting). `created_by` and `updated_by` reference `staff` with `set null`, as `audit_log.staff_id` does.

**Rules checked in TypeScript** (throw `DbError`):

- The point's sign matches its category.
- A mark is no more than the test's maximum.
- The date falls within the class's academic year and isn't in the future.
- The student was enrolled in the class on that date.

**Default data:** a custom migration (`npx drizzle-kit generate --custom --name=progress_defaults`) inserts default categories and skills, so production starts populated:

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
| Deletion | `delete` | The row's values just before it was deleted                                          |

- **Who:** `staff_id`. **When:** `created_at`, server time.
- **What:** `entity` is the table (`behaviour_point`, `homework_record`, `assessment_result`, `skill_grade`, …), `entity_id` the row's id.
- `details` always includes `student_id` and `class_id` where the row has them, so the change log can filter by class and student.
- The lesson date is part of the values, so a retrospective entry reads "for Sat 5 Dec, entered Mon 7 Dec 19:40 by …".
- An Undo is recorded as a `delete`, after the `create` it undid.
- Saving a form where nothing changed writes nothing.

### 5.2 How it is written

- Update and delete functions in `src/db` read the row and write the change in one transaction, and return `{ before, after }`.
- A shared helper, `diffFields(before, after)` in `src/lib/progress-audit.ts`, turns those into the `{ from, to }` details. Tracking columns are left out of the diff.
- `runAction`'s `audit` option gains a list form, `entries: (result, input) => AuditEntry[]`, so a bulk save writes one audit row per changed row. Single-row actions keep the existing form.
- Action specs assert the exact audit entries for each action: add, edit, delete, bulk save, undo, and a save with no changes.

### 5.3 Where people see it

- **On every entry** (Activity tab, student timeline): "Added by Maria K., Sat 5 Dec 10:42", and "Edited by Admin, Mon 7 Dec 09:10" when it has changed. These come from the row's tracking columns, so they need no audit lookup.
- **History** on an entry: every audit row for it, newest first: who, when, and each field's old → new value, with category and skill ids shown as names.
- **Change log** `/progress/changes` (admin and head): all progress audit rows, newest first. Filters: staff member, class, student, type of entry, action, date range. Deleted entries are visible only here, because the row itself is gone.
- Teachers see the History of entries in their own classes, but not the school-wide change log.

### 5.4 Limits

- **No rollback.** Mistakes are fixed by editing again, which is also audited.
- **Audit writes don't block saves** (as elsewhere in the portal). If one fails it is logged on the server, so in rare cases a change could be missing from the history. The row's tracking columns still show who last changed it.
- **Views aren't logged**, only additions, edits and deletions.
- **Privacy:** audit rows hold the same data as the entries, note text included. History is shown only to people who can see the entry. Retention is covered by open question 8.

---

## 6. Data layer: `src/db`

| File                                                        | Functions                                                                                                                                                       |
| ----------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `progress-settings.ts`                                      | List, create, update and archive categories, skills and review periods                                                                                          |
| `behaviour-points.ts`                                       | `awardPoints` (one or many students, one transaction), `updatePoint`, `deletePoint`, `getPointTotalsForDate(classId, date)`                                     |
| `homework.ts`                                               | `setHomework`, `updateHomework`, `getHomeworkForClass`, `saveHomeworkMarks` (upsert per student; returns only the rows that changed, with before and after)     |
| `assessments.ts`                                            | `createAssessment`, `saveAssessmentResults` (as above), `getAssessmentsForClass` (average computed in SQL)                                                      |
| `skill-grades.ts`, `student-notes.ts`, `student-targets.ts` | Create, update and delete; latest grade per skill with `DISTINCT ON`                                                                                            |
| `progress-summary.ts`                                       | `getClassProgressSummary(classId, from, to)`, `getStudentProgressSummary(studentId, from, to)`, `getProgressOverview(yearId, from, to)`; all aggregation in SQL |
| `progress-feed.ts`                                          | `getProgressFeed({ classId?, studentId?, from, to, types?, recordedBy?, cursor })`: a `unionAll` of the entry tables into one row shape, with tracking columns  |
| `progress-audit.ts`                                         | `getEntryHistory(entity, entityId)`, `getProgressChanges({ staffId?, classId?, studentId?, entity?, action?, from, to, cursor })`                               |
| `classes.ts`                                                | `getClassRosterOn(classId, date)`                                                                                                                               |

Each file gets an `*.int.spec.ts` covering:

- enrolment on the chosen date
- future dates and dates outside the academic year are rejected
- the point's sign matches its category
- a mark above the maximum is rejected
- upserts can be repeated safely, and report only rows that really changed
- update and delete return the correct before and after
- tracking columns are set on add and on edit
- feed ordering and filters
- change-log filters by class, student and staff
- summary maths, including Not assigned being left out of homework %

---

## 7. Permissions: `src/lib/permissions.ts` and `PERMISSIONS.md`

| Function                    | teacher              | admin | headteacher | secretary |
| --------------------------- | -------------------- | ----- | ----------- | --------- |
| `canViewProgress`           | Own classes          | Yes   | Yes         | Yes       |
| `canRecordProgress`         | Own open classes     | Yes   | Yes         | -         |
| `canEditAnyProgress`        | - (own entries only) | Yes   | Yes         | -         |
| `canManageProgressSettings` | -                    | Yes   | Yes         | -         |
| `canViewProgressChangeLog`  | -                    | Yes   | Yes         | -         |

The per-class check lives in one helper, `assertCanRecordForClass(actor, cls, currentYear)`, which every action calls, so a teacher can't post to another class by changing its id. An entry's History follows the same rule as viewing the entry.

---

## 8. Phases

| Phase                     | Delivers                                                                                                                                                                                                                                                                                                                                   |
| ------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **1. In-lesson basics**   | Settings (categories, skills); behaviour points, notes, skill grades; `/progress`; the lesson page's Students tab with quick entry, select mode, undo and retrospective date; the student page with timeline; auditing of every write, "Added by / Edited by" lines and History on entries (§5); permissions, nav entry, entitlement rows. |
| **2. Homework and tests** | Homework and its marking page; assessments and the marks page; Summary tab; Activity tab. All audited as in phase 1.                                                                                                                                                                                                                       |
| **3. Year-long view**     | Targets; review periods; admin overview with coverage; activity across classes with CSV download; change log `/progress/changes`; pre-filled incidents; lesson-plan link.                                                                                                                                                                  |
| **4. Later**              | Lesson tools (random name picker, group maker); ClassDojo CSV import; parent review report (own plan); participation in school events; review-meeting notes.                                                                                                                                                                               |

---

## 9. Out of scope

- Attendance: not recorded or read here.
- Parent access: staff only.
- Report generation: a separate plan that reads these tables.
- Writing while offline.
- Rolling back changes.

---

## 10. Open questions

1. **SEN and medical:** should class teachers see their own students' SEN and medical details on the lesson page? Today only admin, headteacher and secretary can. Recommendation: yes, for their own class only.
2. **Secretary:** view only? Recommendation: yes.
3. **Settings:** admin and headteacher, or admin only? Recommendation: both.
4. **Grade scale:** is a 4-point scale relative to the class's level right? GCSE and A level classes may also want a working-at or predicted grade (9–1, A\*–E).
5. **Homework:** add Partially completed and Late statuses?
6. **Teacher edits:** own entries for the whole current year, or a shorter window (e.g. 14 days)?
7. **Cover teachers and assistants:** let a second staff member record for a class? This needs a class-staff link.
8. **GDPR:** privacy notice wording, and how long progress data and its audit history are kept after a student leaves. Audit rows aren't linked to the student record, so deleting a student doesn't remove them.
