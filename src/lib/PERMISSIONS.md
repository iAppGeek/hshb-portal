# Role Permissions Summary

Four roles exist: **teacher**, **admin**, **headteacher**, **secretary**.

## CRUD Permissions

| Action                  | teacher | admin | headteacher | secretary |
| ----------------------- | ------- | ----- | ----------- | --------- |
| Create students         | -       | Yes   | -           | -         |
| Edit students           | -       | Yes   | -           | -         |
| Create staff            | -       | Yes   | -           | -         |
| Edit staff              | -       | Yes   | -           | -         |
| Create classes          | -       | Yes   | Yes         | -         |
| Edit classes            | -       | Yes   | Yes         | -         |
| Edit guardians          | -       | Yes   | -           | -         |
| Create incidents        | Yes     | Yes   | Yes         | Yes       |
| Edit incidents          | -       | Yes   | Yes         | -         |
| Create lesson plans     | Yes     | Yes   | Yes         | -         |
| Edit lesson plans       | Yes     | Yes   | Yes         | -         |
| Update attendance       | Yes     | Yes   | Yes         | -         |
| Manage staff attendance | -       | Yes   | Yes         | -         |

## Data Visibility

| Capability               | teacher | admin | headteacher | secretary |
| ------------------------ | ------- | ----- | ----------- | --------- |
| See all data             | -       | Yes   | Yes         | Yes       |
| See staff contact info   | -       | Yes   | Yes         | Yes       |
| See student medical info | -       | Yes   | Yes         | Yes       |

## Feature Access

| Feature                             | teacher | admin | headteacher | secretary |
| ----------------------------------- | ------- | ----- | ----------- | --------- |
| Access reports                      | -       | Yes   | Yes         | Yes       |
| Receive push notifications          | -       | Yes   | Yes         | -         |
| Review registrations                | -       | Yes   | Yes         | Yes       |
| Approve/reject/delete registrations | -       | Yes   | -           | -         |
| Manage finance (payroll, fees)      | -       | Yes   | -           | -         |

## Student Progress

| Capability                          | teacher           | admin | headteacher | secretary         |
| ----------------------------------- | ----------------- | ----- | ----------- | ----------------- |
| View progress                       | Own classes, year | Yes   | Yes         | Current year only |
| Record points, grades and notes     | Own open classes  | Yes   | Yes         | -                 |
| Edit or delete any entry            | -                 | Yes   | Yes         | -                 |
| View and record in past years       | -                 | Yes   | Yes         | -                 |
| Manage categories and skills        | -                 | Yes   | Yes         | -                 |
| School-wide activity and CSV export | -                 | Yes   | Yes         | -                 |
| View the progress change log        | -                 | Yes   | Yes         | -                 |

- Which classes and entries: `src/lib/progressAccess.ts`. A teacher edits or
  deletes only entries they added, in a class they can still record for, up
  to 14 days after the entry's lesson date.
- Anyone who added an entry can undo it for 5 minutes, even if the class has
  closed since; admin and headteacher can undo anyone's.
- A teacher sees every entry for a student in one of their classes, including
  ones recorded in other classes that year, but changes only their own.
- An entry's history is visible to anyone who can see the entry.
- The class overview on `/progress` is shown to admin, headteacher and
  secretary. Only admin and headteacher get `/progress?view=activity` (every
  class's entries), its CSV export (`/progress/export`) and the change log
  (`/progress/changes`, which also lists deleted entries and settings
  changes).

## Other Rules

| Rule                   | teacher | admin | headteacher | secretary |
| ---------------------- | ------- | ----- | ----------- | --------- |
| Shows on sign-in sheet | Yes     | -     | Yes         | Yes       |
| Is teaching staff      | Yes     | -     | Yes         | -         |

- Every server action goes through `runAction()` in `src/lib/action.ts`, which
  resolves the actor and applies the `permission` check before `run` is called.
  The proxy allowlist for `/register` means middleware cannot be relied on as
  the only gate. The public `/register` actions are the only ones allowed to
  pass `public: true`, which skips both checks. `src/security.spec.ts` enforces
  both rules.
- Pages get the actor from `requireSession()` / `requireRole()` /
  `requireRouteAccess()` in `src/auth/require.ts` rather than calling `auth()`
  directly. `requireRouteAccess(pathname)` reuses the route's own permission
  from `src/lib/routes.ts` — the same list `proxy.ts` and the sidebar read —
  for pages whose access rule matches the route exactly; pages with a finer
  rule (e.g. guardians redirecting to `/students` instead of `/dashboard`)
  keep an explicit `requireRole()`/`redirect()` check.
- These checks are the only authorisation. The database does not repeat them:
  the app connects as `postgres`, and row level security (on for every table,
  with no policies) only shuts out Supabase's public Data API, whose roles hold
  no grants.

## Notes

- Teachers can only create/edit lesson plans for their own classes.
- Any signed-in staff member can record an incident against any student
  (`saveIncidentAction` with no id has no `permission`): any member of staff may
  witness one, so the new-incident page offers every active student to every
  role, identified by name and class. Editing an incident still needs
  `canEditIncidents`.
- Teachers and secretaries can sign themselves in/out but cannot sign in/out other staff.
- Admins and headteachers can sign in/out any staff member.
- Secretaries can save new attendance but cannot update existing attendance records.
- All permission functions are defined in `permissions.ts` alongside this file.
