import 'server-only'

import { and, asc, count, eq, gte, inArray, lte, sql } from 'drizzle-orm'

import { DbError } from '@/lib/db-error'
import { pointValue } from '@/lib/progress'

import { toSnake, type Snake } from './casing'
import { db, type Tx } from './client'
import type { Change } from './progress-settings'
import {
  assertRecordable,
  getProgressClass,
  type ProgressClass,
} from './progress-rules'
import {
  behaviourCategories,
  behaviourPoints,
  type BehaviourPoint,
} from './schema'

export type PointRow = Snake<BehaviourPoint>

/** An active category, or a DbError: archived ones take no new points. */
async function activeCategory(
  tx: Tx,
  id: string,
): Promise<{ kind: 'positive' | 'negative' }> {
  const [category] = await tx
    .select({
      kind: behaviourCategories.kind,
      active: behaviourCategories.active,
    })
    .from(behaviourCategories)
    .where(eq(behaviourCategories.id, id))
  if (!category?.active)
    throw new DbError('That category is no longer in use. Choose another.')
  return category
}

async function classFor(tx: Tx, classId: string): Promise<ProgressClass> {
  const cls = await getProgressClass(classId, tx)
  if (!cls) throw new DbError('That class no longer exists.')
  return cls
}

async function findPoint(tx: Tx, id: string): Promise<PointRow> {
  const [row] = await tx
    .select()
    .from(behaviourPoints)
    .where(eq(behaviourPoints.id, id))
    .for('update')
  if (!row) throw new DbError('That point no longer exists.')
  return toSnake(row)
}

/**
 * One point per student, all for the same category, date and note, in one
 * transaction: either every student gets the point or none does.
 */
export async function awardPoints(data: {
  class_id: string
  student_ids: string[]
  occurred_on: string
  category_id: string
  note: string | null
  created_by: string
}): Promise<PointRow[]> {
  return db.transaction(async (tx) => {
    const cls = await classFor(tx, data.class_id)
    await assertRecordable(tx, cls, data.student_ids, data.occurred_on)
    const category = await activeCategory(tx, data.category_id)
    const rows = await tx
      .insert(behaviourPoints)
      .values(
        [...new Set(data.student_ids)].map((studentId) => ({
          studentId,
          classId: data.class_id,
          occurredOn: data.occurred_on,
          categoryId: data.category_id,
          value: pointValue(category.kind),
          note: data.note,
          createdBy: data.created_by,
        })),
      )
      .returning()
    return toSnake(rows)
  })
}

export async function getPointById(id: string): Promise<PointRow | null> {
  const [row] = await db
    .select()
    .from(behaviourPoints)
    .where(eq(behaviourPoints.id, id))
  return row ? toSnake(row) : null
}

/** A point's student and class are fixed; its date, category and note can change. */
export async function updatePoint(
  id: string,
  data: {
    occurred_on: string
    category_id: string
    note: string | null
    updated_by: string
  },
): Promise<Change<PointRow>> {
  return db.transaction(async (tx) => {
    const before = await findPoint(tx, id)
    if (data.occurred_on !== before.occurred_on) {
      const cls = await classFor(tx, before.class_id)
      await assertRecordable(tx, cls, [before.student_id], data.occurred_on)
    }
    let value = before.value
    if (data.category_id !== before.category_id) {
      value = pointValue((await activeCategory(tx, data.category_id)).kind)
    }
    const [after] = await tx
      .update(behaviourPoints)
      .set({
        occurredOn: data.occurred_on,
        categoryId: data.category_id,
        value,
        note: data.note,
        updatedBy: data.updated_by,
      })
      .where(eq(behaviourPoints.id, id))
      .returning()
    return { before, after: toSnake(after!) }
  })
}

/** Returns the row as it was, for the audit entry. */
export async function deletePoint(id: string): Promise<PointRow> {
  return db.transaction(async (tx) => {
    const before = await findPoint(tx, id)
    await tx.delete(behaviourPoints).where(eq(behaviourPoints.id, id))
    return before
  })
}

/**
 * Deletes several points in one transaction (a whole-class undo): all of them
 * or, if any has gone already, none. Returns the rows as they were.
 */
export async function deletePoints(ids: string[]): Promise<PointRow[]> {
  const unique = [...new Set(ids)]
  return db.transaction(async (tx) => {
    const rows = await tx
      .delete(behaviourPoints)
      .where(inArray(behaviourPoints.id, unique))
      .returning()
    if (rows.length !== unique.length)
      throw new DbError('That point no longer exists.')
    return toSnake(rows)
  })
}

export type PointTotals = {
  student_id: string
  positive: number
  negative: number
}

/** Each student's positive and negative points in the class on `date`. */
export async function getPointTotalsForDate(
  classId: string,
  date: string,
): Promise<PointTotals[]> {
  return db
    .select({
      student_id: behaviourPoints.studentId,
      positive: sql<number>`coalesce(sum(${behaviourPoints.value}) filter (where ${behaviourPoints.value} > 0), 0)::int`,
      negative: sql<number>`coalesce(-sum(${behaviourPoints.value}) filter (where ${behaviourPoints.value} < 0), 0)::int`,
    })
    .from(behaviourPoints)
    .where(
      and(
        eq(behaviourPoints.classId, classId),
        eq(behaviourPoints.occurredOn, date),
      ),
    )
    .groupBy(behaviourPoints.studentId)
}

export type CategoryCount = {
  category_id: string
  name: string
  kind: 'positive' | 'negative'
  count: number
}

/** A student's points between two dates, across all classes, per category. */
export async function getStudentPointSummary(
  studentId: string,
  from: string,
  to: string,
): Promise<CategoryCount[]> {
  return db
    .select({
      category_id: behaviourCategories.id,
      name: behaviourCategories.name,
      kind: behaviourCategories.kind,
      count: count(),
    })
    .from(behaviourPoints)
    .innerJoin(
      behaviourCategories,
      eq(behaviourCategories.id, behaviourPoints.categoryId),
    )
    .where(
      and(
        eq(behaviourPoints.studentId, studentId),
        gte(behaviourPoints.occurredOn, from),
        lte(behaviourPoints.occurredOn, to),
      ),
    )
    .groupBy(behaviourCategories.id)
    .orderBy(asc(behaviourCategories.sortOrder), asc(behaviourCategories.name))
}
