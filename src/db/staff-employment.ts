import 'server-only'

import {
  and,
  asc,
  eq,
  gt,
  gte,
  inArray,
  isNull,
  lte,
  notExists,
  or,
  sql,
  type SQL,
  type SQLWrapper,
} from 'drizzle-orm'

import { DbError } from '@/lib/db-error'
import { hasLeft, type EmploymentPeriod } from '@/lib/staffLeavers'

import { db, type Queryable, type Tx } from './client'
import {
  academicYears,
  classes,
  staff,
  staffAttendance,
  staffEmployments,
} from './schema'

/** One employment period, with its id for editing. */
export type Employment = EmploymentPeriod & { id: string }

/** A class a leaver was taken off. */
export type UnassignedClass = { id: string; name: string }

/** What an employment change did, for the audit log. */
export type EmploymentChange = {
  staffId: string
  employmentId: string
  /** The period before the change; null when it was added. */
  before: EmploymentPeriod | null
  /** The period after the change; null when it was deleted. */
  after: EmploymentPeriod | null
  /** Classes taken off them because of a leaving date. */
  unassigned: UnassignedClass[]
  /** The leaving date that took them off those classes, if any did. */
  leavingDate: string | null
}

const SELF_ERROR =
  "You can't change your own employment dates. Ask another admin to do it."

/** Every employment period of a member, oldest first. */
export async function getStaffEmployments(
  staffId: string,
  q: Queryable = db,
): Promise<Employment[]> {
  return q
    .select({
      id: staffEmployments.id,
      started_on: staffEmployments.startedOn,
      left_on: staffEmployments.leftOn,
    })
    .from(staffEmployments)
    .where(eq(staffEmployments.staffId, staffId))
    .orderBy(asc(staffEmployments.startedOn))
}

/**
 * Locks the member's row and says whether it exists. `update` makes their
 * employment changes run one at a time; `share` makes a write that depends on
 * their dates wait for a change in flight, so it can't slip in on a day that
 * change rules out.
 */
export async function lockStaff(
  q: Queryable,
  staffId: string,
  strength: 'update' | 'share',
): Promise<boolean> {
  const [member] = await q
    .select({ id: staff.id })
    .from(staff)
    .where(eq(staff.id, staffId))
    .for(strength)
  return member !== undefined
}

/**
 * A staff_employments row covering at least one day from `from` to `to`,
 * first and last days included: the SQL form of `employedOn`.
 */
export function periodCovers(
  from: SQLWrapper | string,
  to: SQLWrapper | string,
): SQL {
  return and(
    lte(staffEmployments.startedOn, to),
    or(isNull(staffEmployments.leftOn), gte(staffEmployments.leftOn, from)),
  ) as SQL
}

/** lockStaff for an employment change, which needs the member to exist. */
async function lockStaffForChange(tx: Tx, staffId: string): Promise<void> {
  if (!(await lockStaff(tx, staffId, 'update')))
    throw new DbError('Staff member not found')
}

/**
 * Throws unless the member's periods (after a change) are in order and
 * account for everything recorded: no two overlap, only the latest is open,
 * and every day they were signed in falls in one of them.
 */
async function assertEmploymentsConsistent(
  tx: Tx,
  staffId: string,
): Promise<void> {
  const periods = await getStaffEmployments(staffId, tx)
  if (periods.length === 0)
    throw new DbError('A staff member needs at least one employment period.')
  for (let i = 1; i < periods.length; i++) {
    const prev = periods[i - 1]
    const next = periods[i]
    if (prev.left_on === null)
      throw new DbError(
        `Only the latest employment can be open: give the one starting ${prev.started_on} a last working day first.`,
      )
    if (prev.left_on >= next.started_on)
      throw new DbError(
        `Employment periods can't overlap: one ends on ${prev.left_on} and the next starts on ${next.started_on}.`,
      )
  }

  // The outer row's date is named by hand: a single-table select renders
  // `${staffAttendance.date}` unqualified, which the subquery can't be relied
  // on to bind to the outer table.
  const signedInOn = sql`"staff_attendance"."date"`
  const [outside] = await tx
    .select({ date: staffAttendance.date })
    .from(staffAttendance)
    .where(
      and(
        eq(staffAttendance.staffId, staffId),
        notExists(
          tx
            .select({ one: sql`1` })
            .from(staffEmployments)
            .where(
              and(
                eq(staffEmployments.staffId, staffId),
                periodCovers(signedInOn, signedInOn),
              ),
            ),
        ),
      ),
    )
    .orderBy(asc(staffAttendance.date))
    .limit(1)
  if (outside)
    throw new DbError(
      `They were signed in on ${outside.date}, which would fall outside their employment.`,
    )
}

/**
 * Takes a member whose latest period ends on `leftOn` off the classes they
 * won't teach. Only years that haven't ended by `today` are touched: a
 * finished year's classes are read-only, so they keep their teacher as the
 * record of who taught them. Of the rest, they come off a class when its year
 * starts after their last working day, or when they have already left (so
 * the class can be given to someone else now). A teacher serving notice keeps
 * this year's classes until they go.
 */
async function unassignClassesAfterLeaving(
  tx: Tx,
  staffId: string,
  leftOn: string,
  today: string,
): Promise<UnassignedClass[]> {
  const alreadyLeft = hasLeft(leftOn, today)
  return tx
    .update(classes)
    .set({ teacherId: null })
    .where(
      and(
        eq(classes.teacherId, staffId),
        inArray(
          classes.academicYearId,
          tx
            .select({ id: academicYears.id })
            .from(academicYears)
            .where(
              and(
                gte(academicYears.endDate, today),
                alreadyLeft ? undefined : gt(academicYears.startDate, leftOn),
              ),
            ),
        ),
      ),
    )
    .returning({ id: classes.id, name: classes.name })
}

export type UpdateEmploymentInput = {
  employmentId: string
  startedOn: string
  /** Null opens the period again: only the latest one can be open. */
  leftOn: string | null
  today: string
  /** The admin making the change: nobody can change their own dates. */
  actorId: string
}

/**
 * Corrects a period's dates, sets or moves a leaving date (which may be in
 * the future, for someone who has given notice) or cancels one. When the
 * latest period gets a new leaving date, the member comes off the classes
 * `unassignClassesAfterLeaving` describes.
 */
export async function updateEmployment({
  employmentId,
  startedOn,
  leftOn,
  today,
  actorId,
}: UpdateEmploymentInput): Promise<EmploymentChange> {
  if (leftOn !== null && leftOn < startedOn)
    throw new DbError("The last working day can't be before the start date.")

  return db.transaction(async (tx) => {
    const [target] = await tx
      .select({ staffId: staffEmployments.staffId })
      .from(staffEmployments)
      .where(eq(staffEmployments.id, employmentId))
    if (!target) throw new DbError('Employment period not found')
    if (target.staffId === actorId) throw new DbError(SELF_ERROR)
    await lockStaffForChange(tx, target.staffId)

    const periods = await getStaffEmployments(target.staffId, tx)
    const before = periods.find((p) => p.id === employmentId)
    if (!before) throw new DbError('Employment period not found')
    const isLatest = periods[periods.length - 1].id === employmentId
    if (leftOn === null && !isLatest)
      throw new DbError(
        'Only the latest employment can be open: an earlier one needs a last working day.',
      )

    await tx
      .update(staffEmployments)
      .set({ startedOn, leftOn })
      .where(eq(staffEmployments.id, employmentId))
    await assertEmploymentsConsistent(tx, target.staffId)

    const unassigned =
      isLatest && leftOn !== null && leftOn !== before.left_on
        ? await unassignClassesAfterLeaving(tx, target.staffId, leftOn, today)
        : []
    return {
      staffId: target.staffId,
      employmentId,
      before: { started_on: before.started_on, left_on: before.left_on },
      after: { started_on: startedOn, left_on: leftOn },
      unassigned,
      leavingDate: unassigned.length > 0 ? leftOn : null,
    }
  })
}

/**
 * Records a leaver coming back: a new open period from `startedOn`, after
 * their latest last working day. Their classes aren't given back; assign
 * them as usual.
 */
export async function addEmployment({
  staffId,
  startedOn,
  actorId,
}: {
  staffId: string
  startedOn: string
  actorId: string
}): Promise<EmploymentChange> {
  if (staffId === actorId) throw new DbError(SELF_ERROR)
  return db.transaction(async (tx) => {
    await lockStaffForChange(tx, staffId)
    const periods = await getStaffEmployments(staffId, tx)
    const latest = periods[periods.length - 1]
    if (latest && latest.left_on === null)
      throw new DbError(
        'They are still employed. Give them a last working day before adding a return.',
      )
    if (latest?.left_on && startedOn <= latest.left_on)
      throw new DbError(
        `The return date must be after their last working day, ${latest.left_on}.`,
      )

    const [row] = await tx
      .insert(staffEmployments)
      .values({ staffId, startedOn })
      .returning({ id: staffEmployments.id })
    await assertEmploymentsConsistent(tx, staffId)
    return {
      staffId,
      employmentId: row.id,
      before: null,
      after: { started_on: startedOn, left_on: null },
      unassigned: [],
      leavingDate: null,
    }
  })
}

/**
 * Removes a period entered by mistake. The member keeps at least one, and no
 * day they were signed in may be left uncovered. If the period removed was
 * the latest, the one before it becomes the latest, so its leaving date takes
 * them off classes as `unassignClassesAfterLeaving` describes.
 */
export async function deleteEmployment({
  employmentId,
  today,
  actorId,
}: {
  employmentId: string
  today: string
  actorId: string
}): Promise<EmploymentChange> {
  return db.transaction(async (tx) => {
    const [target] = await tx
      .select({ staffId: staffEmployments.staffId })
      .from(staffEmployments)
      .where(eq(staffEmployments.id, employmentId))
    if (!target) throw new DbError('Employment period not found')
    if (target.staffId === actorId) throw new DbError(SELF_ERROR)
    await lockStaffForChange(tx, target.staffId)

    const periods = await getStaffEmployments(target.staffId, tx)
    if (periods.length === 1)
      throw new DbError(
        "A staff member's only employment period can't be removed.",
      )
    const before = periods.find((p) => p.id === employmentId)
    if (!before) throw new DbError('Employment period not found')

    await tx
      .delete(staffEmployments)
      .where(eq(staffEmployments.id, employmentId))
    await assertEmploymentsConsistent(tx, target.staffId)

    const remaining = await getStaffEmployments(target.staffId, tx)
    const latestLeftOn = remaining[remaining.length - 1].left_on
    const unassigned =
      latestLeftOn === null
        ? []
        : await unassignClassesAfterLeaving(
            tx,
            target.staffId,
            latestLeftOn,
            today,
          )
    return {
      staffId: target.staffId,
      employmentId,
      before: { started_on: before.started_on, left_on: before.left_on },
      after: null,
      unassigned,
      leavingDate: unassigned.length > 0 ? latestLeftOn : null,
    }
  })
}
