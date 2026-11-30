import 'server-only'

import {
  and,
  asc,
  desc,
  eq,
  gt,
  gte,
  inArray,
  isNotNull,
  isNull,
  lt,
  lte,
  or,
  sql,
} from 'drizzle-orm'

import { DbError } from '@/lib/db-error'
import { TEACHING_ROLES } from '@/lib/permissions'
import { STAFF_RECORD_RETENTION_YEARS } from '@/lib/staffLeavers'
import { isUuid } from '@/lib/uuid'

import { toCamel, toSnake, type Snake } from './casing'
import { db, type Queryable } from './client'
import {
  academicYears,
  classes,
  staff,
  staffAttendance,
  type Class,
  type Staff,
} from './schema'

/** Staff who haven't left. */
export const isCurrentStaff = isNull(staff.leftOn)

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
  leftOn: staff.leftOn,
  startedOn: staff.startedOn,
}

type StaffMember = Snake<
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
    | 'leftOn'
    | 'startedOn'
  >
>

type StaffWithClasses = Snake<
  Staff & { classes: Pick<Class, 'id' | 'name' | 'roomNumber' | 'yearGroup'>[] }
>

type Teacher = Snake<
  Pick<Staff, 'id' | 'firstName' | 'lastName' | 'displayName'>
>

type StaffInput = {
  title: string
  first_name: string
  last_name: string
  email: string
  role: string
  display_name?: string | null
  contact_number?: string | null
  personal_email?: string | null
  started_on: string
}

export async function getStaffByEmail(
  email: string,
): Promise<StaffMember | null> {
  const [row] = await db
    .select(staffColumns)
    .from(staff)
    .where(eq(staff.email, email.toLowerCase()))
  return row ? toSnake(row) : null
}

export async function getStaffById(id: string): Promise<StaffMember | null> {
  // A malformed id finds nothing, rather than failing the uuid cast.
  if (!isUuid(id)) return null

  const [row] = await db
    .select(staffColumns)
    .from(staff)
    .where(eq(staff.id, id))
  return row ? toSnake(row) : null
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
 * Staff who worked here on at least one day from `from` to `to` (inclusive):
 * started on or before `to`, and hadn't left before `from`. A first and a
 * last working day both count as worked.
 */
export async function getStaffWorkingBetween(
  from: string,
  to: string,
): Promise<StaffMember[]> {
  const rows = await db
    .select(staffColumns)
    .from(staff)
    .where(
      and(
        lte(staff.startedOn, to),
        or(isCurrentStaff, gte(staff.leftOn, from)),
      ),
    )
    .orderBy(asc(staff.lastName))
  return toSnake(rows)
}

/** Current staff with their classes; leavers too with `includeLeavers`. */
export async function getAllStaffWithClasses(
  includeLeavers = false,
): Promise<StaffWithClasses[]> {
  const rows = await db.query.staff.findMany({
    where: includeLeavers ? undefined : isCurrentStaff,
    with: {
      classes: {
        columns: { id: true, name: true, roomNumber: true, yearGroup: true },
      },
    },
    orderBy: asc(staff.lastName),
  })
  return toSnake(rows)
}

export async function getTeachers(): Promise<Teacher[]> {
  const rows = await db
    .select({
      id: staff.id,
      firstName: staff.firstName,
      lastName: staff.lastName,
      displayName: staff.displayName,
    })
    .from(staff)
    .where(and(inArray(staff.role, TEACHING_ROLES), isCurrentStaff))
    .orderBy(asc(staff.lastName))
  return toSnake(rows)
}

export async function createStaff(input: StaffInput): Promise<Snake<Staff>> {
  const [row] = await db.insert(staff).values(toCamel(input)).returning()
  return toSnake(row)
}

/**
 * A start date can't move past a day already recorded against the member, nor
 * past their last working day.
 */
export async function updateStaff(
  id: string,
  input: StaffInput,
): Promise<void> {
  await db.transaction(async (tx) => {
    const [member] = await tx
      .select({ leftOn: staff.leftOn })
      .from(staff)
      .where(eq(staff.id, id))
      .for('update')
    if (!member) throw new DbError('Staff member not found')
    if (member.leftOn !== null && input.started_on > member.leftOn)
      throw new DbError("The start date can't be after the last working day.")

    const [earlier] = await tx
      .select({ date: staffAttendance.date })
      .from(staffAttendance)
      .where(
        and(
          eq(staffAttendance.staffId, id),
          lt(staffAttendance.date, input.started_on),
        ),
      )
      .orderBy(asc(staffAttendance.date))
      .limit(1)
    if (earlier)
      throw new DbError(
        `The start date can't be after ${earlier.date}, when they were signed in.`,
      )

    await tx.update(staff).set(toCamel(input)).where(eq(staff.id, id))
  })
}

/**
 * Throws unless the staff member worked here on `date`: on or after their
 * first working day and on or before their last. Nothing new may be recorded
 * against them outside those days.
 */
export async function assertStaffWorkingOn(
  q: Queryable,
  staffId: string,
  date: string,
): Promise<void> {
  const [member] = await q
    .select({ startedOn: staff.startedOn, leftOn: staff.leftOn })
    .from(staff)
    .where(eq(staff.id, staffId))
    // Waits for a leaver or start-date change in flight, so the write that
    // follows can't slip in on a day that change rules out.
    .for('share')
  if (!member) throw new DbError('Staff member not found')
  if (date < member.startedOn)
    throw new DbError(
      `This staff member's first working day is ${member.startedOn}.`,
    )
  if (member.leftOn !== null && date > member.leftOn)
    throw new DbError(
      `This staff member left on ${member.leftOn}, so nothing can be recorded for them after that.`,
    )
}

/** Throws if `teacherId` has left: a class can't be given to a leaver. */
export async function assertCanBeGivenClass(
  q: Queryable,
  teacherId: string,
): Promise<void> {
  const [member] = await q
    .select({ leftOn: staff.leftOn })
    .from(staff)
    .where(eq(staff.id, teacherId))
    .for('share')
  // An unknown id falls through to the class's foreign key.
  if (member?.leftOn != null)
    throw new DbError(
      'This teacher has left, so a class cannot be given to them.',
    )
}

export type MarkStaffLeaverInput = {
  id: string
  leftOn: string
  today: string
  /** The member doing the marking: nobody can mark themselves. */
  markedBy: string
}

/** The classes a new leaver was taken off. */
export type UnassignedClass = { id: string; name: string }

/**
 * Records `leftOn` as the staff member's last working day. They are taken off
 * classes in academic years that run past that day, so those show no teacher
 * until reassigned; classes in years that ended by then keep them as their
 * teacher, so history still says who taught them.
 */
export async function markStaffLeaver({
  id,
  leftOn,
  today,
  markedBy,
}: MarkStaffLeaverInput): Promise<UnassignedClass[]> {
  if (id === markedBy)
    throw new DbError(
      "You can't mark yourself as a leaver. Ask another admin to do it.",
    )
  if (leftOn > today)
    throw new DbError("The leaving date can't be in the future.")

  return db.transaction(async (tx) => {
    const [member] = await tx
      .select({ leftOn: staff.leftOn, startedOn: staff.startedOn })
      .from(staff)
      .where(eq(staff.id, id))
      .for('update')
    if (!member) throw new DbError('Staff member not found')
    if (member.leftOn !== null)
      throw new DbError('This staff member has already left.')
    if (leftOn < member.startedOn)
      throw new DbError(
        `The leaving date can't be before their start date, ${member.startedOn}.`,
      )

    const [later] = await tx
      .select({ date: staffAttendance.date })
      .from(staffAttendance)
      .where(
        and(eq(staffAttendance.staffId, id), gt(staffAttendance.date, leftOn)),
      )
      .orderBy(desc(staffAttendance.date))
      .limit(1)
    if (later)
      throw new DbError(
        `The leaving date can't be before ${later.date}, when they were signed in.`,
      )

    const unassigned = await tx
      .update(classes)
      .set({ teacherId: null })
      .where(
        and(
          eq(classes.teacherId, id),
          inArray(
            classes.academicYearId,
            tx
              .select({ id: academicYears.id })
              .from(academicYears)
              .where(gt(academicYears.endDate, leftOn)),
          ),
        ),
      )
      .returning({ id: classes.id, name: classes.name })
    await tx.update(staff).set({ leftOn }).where(eq(staff.id, id))
    return unassigned
  })
}

export type Leaver = Snake<
  Pick<Staff, 'id' | 'title' | 'firstName' | 'lastName' | 'role'> & {
    leftOn: string
  }
>

/** Everyone who has left, most recent leaving date first. */
export async function getLeavers(): Promise<Leaver[]> {
  const rows = await db
    .select({
      id: staff.id,
      title: staff.title,
      firstName: staff.firstName,
      lastName: staff.lastName,
      role: staff.role,
      leftOn: sql<string>`${staff.leftOn}`,
    })
    .from(staff)
    .where(isNotNull(staff.leftOn))
    .orderBy(desc(staff.leftOn), asc(staff.lastName))
  return toSnake(rows)
}

export type LeaverPastRetention = Snake<
  Pick<Staff, 'id' | 'title' | 'firstName' | 'lastName'> & { leftOn: string }
>

/**
 * Leavers whose record has been kept for the full retention period by
 * `today`, oldest leaving date first: their data can now be removed. The
 * period ends as `retentionEndsOn` says: shifting by a day either side of the
 * year arithmetic makes a 29 February leaving date end on 1 March, not 28
 * February, so the record is never removed early.
 */
export async function getLeaversPastRetention(
  today: string,
): Promise<LeaverPastRetention[]> {
  const rows = await db
    .select({
      id: staff.id,
      title: staff.title,
      firstName: staff.firstName,
      lastName: staff.lastName,
      leftOn: sql<string>`${staff.leftOn}`,
    })
    .from(staff)
    .where(
      and(
        isNotNull(staff.leftOn),
        sql`(${staff.leftOn} - 1) + make_interval(years => ${STAFF_RECORD_RETENTION_YEARS}) + interval '1 day' <= ${today}::date`,
      ),
    )
    .orderBy(asc(staff.leftOn))
  return toSnake(rows)
}
