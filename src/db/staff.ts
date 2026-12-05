import 'server-only'

import {
  and,
  asc,
  desc,
  eq,
  gte,
  inArray,
  isNull,
  notInArray,
  or,
  sql,
  type SQL,
} from 'drizzle-orm'

import { todayInSchoolTz } from '@/lib/datetime'
import { DbError } from '@/lib/db-error'
import { TEACHING_ROLES } from '@/lib/permissions'
import {
  employedOn,
  hasLeft,
  isPastRetention,
  type EmploymentPeriod,
} from '@/lib/staffLeavers'
import { isUuid } from '@/lib/uuid'

import { toCamel, toSnake, type Snake } from './casing'
import { db, type Queryable } from './client'
import {
  academicYears,
  staff,
  staffEmployments,
  type Class,
  type Staff,
} from './schema'
import {
  getStaffEmployments,
  lockStaff,
  periodCovers,
} from './staff-employment'

// ── Employment filters ───────────────────────────────────────────────────────
// Every member has one or more employment periods (staff_employments). The
// two rules, and their TypeScript twins, are described in @/lib/staffLeavers:
// "current" (hasn't left) looks only at the latest period, since only it can
// be open or end in the future; "employed between" looks at every period.

/** Ids of staff with a period that hasn't ended by `today`. */
function currentStaffIds(today: string) {
  return db
    .select({ id: staffEmployments.staffId })
    .from(staffEmployments)
    .where(
      or(isNull(staffEmployments.leftOn), gte(staffEmployments.leftOn, today)),
    )
}

/**
 * Staff who haven't left by `today` (`hasLeft` is false). Someone with a
 * leaving date still to come is current until the day after it; someone who
 * hasn't started yet, or is away with a return booked, is current too, so
 * they can be given classes and appear in lists ahead of time.
 */
export function isCurrentStaff(today: string): SQL {
  return inArray(staff.id, currentStaffIds(today))
}

/** Staff whose every employment period ended before `today`. */
function isLeaver(today: string): SQL {
  return notInArray(staff.id, currentStaffIds(today))
}

/**
 * Staff with a period covering at least one day from `from` to `to`
 * (`employedOn` for a single day).
 */
export function employedBetween(from: string, to: string): SQL {
  return inArray(
    staff.id,
    db
      .select({ id: staffEmployments.staffId })
      .from(staffEmployments)
      .where(periodCovers(from, to)),
  )
}

// The correlated subqueries below name the outer row as "staff"."id" by hand:
// a single-table select renders `${staff.id}` unqualified, which inside the
// subquery would bind to staff_employments.id instead.

/** The latest period's start: the first day of their current (or last) stint. */
const latestStartedOn = sql<string>`(
  select e.started_on from staff_employments e
  where e.staff_id = "staff"."id"
  order by e.started_on desc limit 1
)`

/** The latest period's last working day: null while open, maybe in the future. */
const latestLeftOn = sql<string | null>`(
  select e.left_on from staff_employments e
  where e.staff_id = "staff"."id"
  order by e.started_on desc limit 1
)`

/** Every period, oldest first, as JSON (dates come back as YYYY-MM-DD). */
const allEmployments = sql<EmploymentPeriod[]>`(
  select coalesce(
    json_agg(
      json_build_object('started_on', e.started_on, 'left_on', e.left_on)
      order by e.started_on
    ),
    '[]'::json
  )
  from staff_employments e where e.staff_id = "staff"."id"
)`

const staffColumns = {
  id: staff.id,
  email: staff.email,
  title: staff.title,
  firstName: staff.firstName,
  lastName: staff.lastName,
  displayName: staff.displayName,
  role: staff.role,
  contactNumber: staff.contactNumber,
  personalEmail: staff.personalEmail,
  createdAt: staff.createdAt,
  startedOn: latestStartedOn,
  leftOn: latestLeftOn,
}

/**
 * A staff member with their latest employment period: `started_on` is when
 * it began, `left_on` its last working day (null while open; a future date
 * when they have given notice). See `hasLeft` in `@/lib/staffLeavers`.
 */
export type StaffMember = Snake<
  Pick<
    Staff,
    | 'id'
    | 'email'
    | 'title'
    | 'firstName'
    | 'lastName'
    | 'displayName'
    | 'role'
    | 'contactNumber'
    | 'personalEmail'
    | 'createdAt'
  >
> & { started_on: string; left_on: string | null }

/** A member with every employment period, for counting the days they worked. */
export type StaffMemberWithEmployments = StaffMember & {
  employments: EmploymentPeriod[]
}

type StaffWithClasses = Snake<
  Staff & { classes: Pick<Class, 'id' | 'name' | 'roomNumber' | 'yearGroup'>[] }
> & { started_on: string; left_on: string | null }

type Teacher = Snake<
  Pick<Staff, 'id' | 'firstName' | 'lastName' | 'displayName'>
>

/** The fields the staff form edits. Employment dates are edited on their own. */
export type StaffInput = {
  title: string
  first_name: string
  last_name: string
  email: string
  role: string
  display_name?: string | null
  contact_number?: string | null
  personal_email?: string | null
}

export type StaffLookup = { id: string } | { email: string }

function lookupWhere(by: StaffLookup): SQL {
  return 'id' in by
    ? eq(staff.id, by.id)
    : eq(staff.email, by.email.toLowerCase())
}

async function findStaff(
  by: StaffLookup,
  filter?: SQL,
): Promise<StaffMember | null> {
  // A malformed id finds nothing, rather than failing the uuid cast.
  if ('id' in by && !isUuid(by.id)) return null
  const [row] = await db
    .select(staffColumns)
    .from(staff)
    .where(and(lookupWhere(by), filter))
  return row ? toSnake(row) : null
}

export async function getStaffByEmail(
  email: string,
): Promise<StaffMember | null> {
  return findStaff({ email })
}

export async function getStaffById(id: string): Promise<StaffMember | null> {
  return findStaff({ id })
}

/**
 * The member, if one of their periods covers `date`: whether they may use
 * the portal that day. Null for an unknown member, a leaver, someone away
 * between two periods and someone who hasn't started yet.
 */
export async function getStaffEmployedOn(
  by: StaffLookup,
  date: string,
): Promise<StaffMember | null> {
  return findStaff(by, employedBetween(date, date))
}

/** Everyone, leavers and staff who haven't started yet included. */
export async function getAllStaff(): Promise<StaffMember[]> {
  const rows = await db
    .select(staffColumns)
    .from(staff)
    .orderBy(asc(staff.lastName))
  return toSnake(rows)
}

/**
 * Staff employed on at least one day from `from` to `to` (inclusive), each
 * with all their employment periods so a report can count only the days they
 * worked here. Someone away between two periods for the whole range is left
 * out. A first and a last working day both count.
 */
export async function getStaffWorkingBetween(
  from: string,
  to: string,
): Promise<StaffMemberWithEmployments[]> {
  const rows = await db
    .select({ ...staffColumns, employments: allEmployments })
    .from(staff)
    .where(employedBetween(from, to))
    .orderBy(asc(staff.lastName))
  return toSnake(rows)
}

/**
 * Current staff (see `isCurrentStaff`) with their classes; leavers too with
 * `includeLeavers`.
 */
export async function getAllStaffWithClasses(
  today: string,
  includeLeavers = false,
): Promise<StaffWithClasses[]> {
  const rows = await db.query.staff.findMany({
    where: includeLeavers ? undefined : isCurrentStaff(today),
    // The same latest-period columns as every other staff read.
    extras: {
      startedOn: latestStartedOn.as('started_on'),
      leftOn: latestLeftOn.as('left_on'),
    },
    with: {
      classes: {
        columns: { id: true, name: true, roomNumber: true, yearGroup: true },
      },
    },
    orderBy: asc(staff.lastName),
  })
  return toSnake(rows)
}

/** Teaching staff who haven't left by `today`: the class teacher pickers. */
export async function getTeachers(today: string): Promise<Teacher[]> {
  const rows = await db
    .select({
      id: staff.id,
      firstName: staff.firstName,
      lastName: staff.lastName,
      displayName: staff.displayName,
    })
    .from(staff)
    .where(and(inArray(staff.role, TEACHING_ROLES), isCurrentStaff(today)))
    .orderBy(asc(staff.lastName))
  return toSnake(rows)
}

/** Creates the member with their first employment period, from `started_on`. */
export async function createStaff(
  input: StaffInput & { started_on: string },
): Promise<StaffMember> {
  const { started_on, ...fields } = input
  return db.transaction(async (tx) => {
    const [row] = await tx.insert(staff).values(toCamel(fields)).returning()
    await tx
      .insert(staffEmployments)
      .values({ staffId: row.id, startedOn: started_on })
    const created = toSnake(row)
    return {
      id: created.id,
      email: created.email,
      title: created.title,
      first_name: created.first_name,
      last_name: created.last_name,
      display_name: created.display_name,
      role: created.role,
      contact_number: created.contact_number,
      personal_email: created.personal_email,
      created_at: created.created_at,
      started_on,
      left_on: null,
    }
  })
}

/**
 * Saves the form's fields and returns their values from before the save, so
 * the audit log can say what changed.
 */
export async function updateStaff(
  id: string,
  input: StaffInput,
): Promise<StaffInput> {
  return db.transaction(async (tx) => {
    const [before] = await tx
      .select({
        title: staff.title,
        firstName: staff.firstName,
        lastName: staff.lastName,
        email: staff.email,
        role: staff.role,
        displayName: staff.displayName,
        contactNumber: staff.contactNumber,
        personalEmail: staff.personalEmail,
      })
      .from(staff)
      .where(eq(staff.id, id))
      .for('update')
    if (!before) throw new DbError('Staff member not found')
    await tx.update(staff).set(toCamel(input)).where(eq(staff.id, id))
    return toSnake(before)
  })
}

/**
 * Throws unless one of the member's employment periods covers `date`. Nothing
 * new may be recorded against them on a day they didn't work here: before
 * they started, after they left, or between two periods.
 */
export async function assertStaffWorkingOn(
  q: Queryable,
  staffId: string,
  date: string,
): Promise<void> {
  if (!(await lockStaff(q, staffId, 'share')))
    throw new DbError('Staff member not found')

  const periods = await getStaffEmployments(staffId, q)
  if (employedOn(periods, date)) return

  const first = periods[0]
  const last = periods[periods.length - 1]
  if (!first || date < first.started_on)
    throw new DbError(
      `This staff member's first working day is ${first?.started_on ?? 'not set'}.`,
    )
  if (last.left_on !== null && date > last.left_on)
    throw new DbError(
      `This staff member left on ${last.left_on}, so nothing can be recorded for them after that.`,
    )
  throw new DbError(
    `This staff member wasn't working here on ${date}: it falls between their employment periods.`,
  )
}

/**
 * Throws if `teacherId` can't be the teacher of a class in `academicYearId`:
 * they have left by today, or their leaving date comes before the year
 * starts. Every class write checks it, so a class whose teacher has since
 * left can't be saved until it is given a current teacher.
 */
export async function assertCanBeGivenClass(
  q: Queryable,
  teacherId: string,
  academicYearId: string,
): Promise<void> {
  // An unknown id falls through to the class's foreign key.
  if (!(await lockStaff(q, teacherId, 'share'))) return

  const periods = await getStaffEmployments(teacherId, q)
  const leftOn = periods[periods.length - 1]?.left_on ?? null
  if (hasLeft(leftOn, todayInSchoolTz()))
    throw new DbError(
      `This teacher left on ${leftOn}, so a class cannot be given to them. Choose a current teacher.`,
    )
  if (leftOn === null) return

  const [year] = await q
    .select({ startDate: academicYears.startDate })
    .from(academicYears)
    .where(eq(academicYears.id, academicYearId))
  if (year && year.startDate > leftOn)
    throw new DbError(
      `This teacher's last working day is ${leftOn}, before this academic year starts, so a class in it cannot be given to them.`,
    )
}

export type Leaver = Snake<
  Pick<Staff, 'id' | 'title' | 'firstName' | 'lastName' | 'role'> & {
    leftOn: string
  }
>

/**
 * Everyone who has left by `today` (their latest period ended before it),
 * most recent leaving date first. Someone serving notice isn't a leaver yet.
 */
export async function getLeavers(today: string): Promise<Leaver[]> {
  const rows = await db
    .select({
      id: staff.id,
      title: staff.title,
      firstName: staff.firstName,
      lastName: staff.lastName,
      role: staff.role,
      leftOn: sql<string>`${latestLeftOn}`,
    })
    .from(staff)
    .where(isLeaver(today))
    .orderBy(desc(latestLeftOn), asc(staff.lastName))
  return toSnake(rows)
}

/**
 * Leavers whose record is past its retention period by `today`, counted from
 * their latest last working day as `isPastRetention` says, oldest first.
 */
export async function getLeaversPastRetention(
  today: string,
): Promise<Leaver[]> {
  const leavers = await getLeavers(today)
  return leavers
    .filter((l) => isPastRetention(l.left_on, today))
    .sort(
      (a, b) =>
        a.left_on.localeCompare(b.left_on) ||
        a.last_name.localeCompare(b.last_name),
    )
}
