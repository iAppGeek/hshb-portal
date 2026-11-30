import 'server-only'

import {
  and,
  asc,
  eq,
  gte,
  inArray,
  isNotNull,
  isNull,
  or,
  sql,
} from 'drizzle-orm'

import { DbError } from '@/lib/db-error'
import { TEACHING_ROLES } from '@/lib/permissions'
import { STAFF_RECORD_RETENTION_YEARS } from '@/lib/staffLeavers'
import { isUuid } from '@/lib/uuid'

import { toCamel, toSnake, type Snake } from './casing'
import { db } from './client'
import { classes, staff, type Class, type Staff } from './schema'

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

/**
 * Everyone, leavers included. With `notLeftBefore`, only staff who still
 * worked here on that date or later: a leaver's last day counts as worked.
 */
export async function getAllStaff(
  opts: { notLeftBefore?: string } = {},
): Promise<StaffMember[]> {
  const rows = await db
    .select(staffColumns)
    .from(staff)
    .where(
      opts.notLeftBefore === undefined
        ? undefined
        : or(isCurrentStaff, gte(staff.leftOn, opts.notLeftBefore)),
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

export async function updateStaff(
  id: string,
  input: StaffInput,
): Promise<void> {
  await db.update(staff).set(toCamel(input)).where(eq(staff.id, id))
}

/**
 * Records `leftOn` as the staff member's last working day and takes them off
 * the classes they teach, so the classes show no teacher until reassigned.
 */
export async function markStaffLeaver(
  id: string,
  leftOn: string,
  today: string,
): Promise<void> {
  if (leftOn > today)
    throw new DbError("The leaving date can't be in the future.")

  await db.transaction(async (tx) => {
    const [member] = await tx
      .select({ leftOn: staff.leftOn })
      .from(staff)
      .where(eq(staff.id, id))
      .for('update')
    if (!member) throw new DbError('Staff member not found')
    if (member.leftOn !== null)
      throw new DbError('This staff member has already left.')

    await tx
      .update(classes)
      .set({ teacherId: null })
      .where(eq(classes.teacherId, id))
    await tx.update(staff).set({ leftOn }).where(eq(staff.id, id))
  })
}

export type LeaverPastRetention = Snake<
  Pick<Staff, 'id' | 'title' | 'firstName' | 'lastName'> & { leftOn: string }
>

/**
 * Leavers whose record has been kept for the full retention period by
 * `today`, oldest leaving date first: their data can now be removed.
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
        sql`${staff.leftOn} + make_interval(years => ${STAFF_RECORD_RETENTION_YEARS}) <= ${today}::date`,
      ),
    )
    .orderBy(asc(staff.leftOn))
  return toSnake(rows)
}
