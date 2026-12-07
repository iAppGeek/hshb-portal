import 'server-only'

import { and, asc, eq } from 'drizzle-orm'

import { todayInSchoolTz } from '@/lib/datetime'
import { DbError } from '@/lib/db-error'
import type { TargetStatus } from '@/lib/progress'

import { toSnake, type Snake } from './casing'
import { db, type Tx } from './client'
import type { Change } from './progress-settings'
import { assertRecordable, getProgressClass } from './progress-rules'
import { studentTargets, type StudentTarget } from './schema'

export type TargetRow = Snake<StudentTarget>

async function findTarget(tx: Tx, id: string): Promise<TargetRow> {
  const [row] = await tx
    .select()
    .from(studentTargets)
    .where(eq(studentTargets.id, id))
    .for('update')
  if (!row) throw new DbError('That target no longer exists.')
  return toSnake(row)
}

export async function addTarget(data: {
  class_id: string
  student_id: string
  set_on: string
  body: string
  created_by: string
}): Promise<TargetRow> {
  return db.transaction(async (tx) => {
    const cls = await getProgressClass(data.class_id, tx)
    if (!cls) throw new DbError('That class no longer exists.')
    await assertRecordable(tx, cls, [data.student_id], data.set_on)
    const [row] = await tx
      .insert(studentTargets)
      .values({
        studentId: data.student_id,
        classId: data.class_id,
        setOn: data.set_on,
        body: data.body,
        createdBy: data.created_by,
      })
      .returning()
    return toSnake(row!)
  })
}

export async function getTargetById(id: string): Promise<TargetRow | null> {
  const [row] = await db
    .select()
    .from(studentTargets)
    .where(eq(studentTargets.id, id))
  return row ? toSnake(row) : null
}

/** A target's wording and the day it was set. */
export async function updateTarget(
  id: string,
  data: { set_on: string; body: string; updated_by: string },
): Promise<Change<TargetRow>> {
  return db.transaction(async (tx) => {
    const before = await findTarget(tx, id)
    if (data.set_on !== before.set_on) {
      const cls = await getProgressClass(before.class_id, tx)
      if (!cls) throw new DbError('That class no longer exists.')
      await assertRecordable(tx, cls, [before.student_id], data.set_on)
      if (before.closed_on && before.closed_on < data.set_on)
        throw new DbError('A target can’t be set after the day it was closed.')
    }
    const [after] = await tx
      .update(studentTargets)
      .set({ setOn: data.set_on, body: data.body, updatedBy: data.updated_by })
      .where(eq(studentTargets.id, id))
      .returning()
    return { before, after: toSnake(after!) }
  })
}

/**
 * Marks a target achieved or dropped (closed today), or opens it again.
 * Closing never comes before the day it was set.
 */
export async function setTargetStatus(
  id: string,
  status: TargetStatus,
  updatedBy: string,
): Promise<Change<TargetRow>> {
  return db.transaction(async (tx) => {
    const before = await findTarget(tx, id)
    const today = todayInSchoolTz()
    const closedOn =
      status === 'open' ? null : today < before.set_on ? before.set_on : today
    const [after] = await tx
      .update(studentTargets)
      .set({ status, closedOn, updatedBy })
      .where(eq(studentTargets.id, id))
      .returning()
    return { before, after: toSnake(after!) }
  })
}

export async function deleteTarget(id: string): Promise<TargetRow> {
  return db.transaction(async (tx) => {
    const before = await findTarget(tx, id)
    await tx.delete(studentTargets).where(eq(studentTargets.id, id))
    return before
  })
}

/** A student's open targets, oldest first, across their classes. */
export async function getOpenTargets(studentId: string): Promise<TargetRow[]> {
  const rows = await db
    .select()
    .from(studentTargets)
    .where(
      and(
        eq(studentTargets.studentId, studentId),
        eq(studentTargets.status, 'open'),
      ),
    )
    .orderBy(asc(studentTargets.setOn), asc(studentTargets.createdAt))
  return toSnake(rows)
}
