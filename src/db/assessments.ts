import 'server-only'

import { and, asc, desc, eq, inArray, or, sql } from 'drizzle-orm'

import { todayInSchoolTz } from '@/lib/datetime'
import { DbError } from '@/lib/db-error'
import { isUuid } from '@/lib/uuid'
import { isRecordableDate, type AssessmentKind } from '@/lib/progress'

import { toSnake, type Snake } from './casing'
import { db, type Tx } from './client'
import type { SheetChanges, SheetStudent } from './homework'
import { enrolledOn } from './membership'
import type { Change } from './progress-settings'
import { getProgressClass } from './progress-rules'
import {
  assessmentResults,
  assessments,
  studentClasses,
  students,
  type Assessment,
  type AssessmentResult,
} from './schema'

export type AssessmentRow = Snake<Assessment>
export type ResultRow = Snake<AssessmentResult>

type AssessmentInput = {
  held_on: string
  title: string
  kind: AssessmentKind
  max_mark: number
}

async function assertHeldOn(
  tx: Tx,
  classId: string,
  heldOn: string,
): Promise<void> {
  const cls = await getProgressClass(classId, tx)
  if (!cls) throw new DbError('That class no longer exists.')
  if (!isRecordableDate(heldOn, cls.year, todayInSchoolTz()))
    throw new DbError(
      `Choose a date in ${cls.year.code} that isn't in the future.`,
    )
}

async function findAssessment(tx: Tx, id: string): Promise<AssessmentRow> {
  const [row] = await tx
    .select()
    .from(assessments)
    .where(eq(assessments.id, id))
    .for('update')
  if (!row) throw new DbError('That test no longer exists.')
  return toSnake(row)
}

export async function createAssessment(
  data: AssessmentInput & { class_id: string; created_by: string },
): Promise<AssessmentRow> {
  return db.transaction(async (tx) => {
    await assertHeldOn(tx, data.class_id, data.held_on)
    const [row] = await tx
      .insert(assessments)
      .values({
        classId: data.class_id,
        heldOn: data.held_on,
        title: data.title,
        kind: data.kind,
        maxMark: data.max_mark,
        createdBy: data.created_by,
      })
      .returning()
    return toSnake(row!)
  })
}

export async function getAssessmentById(
  id: string,
): Promise<AssessmentRow | null> {
  if (!isUuid(id)) return null
  const [row] = await db
    .select()
    .from(assessments)
    .where(eq(assessments.id, id))
  return row ? toSnake(row) : null
}

/** The maximum mark can't go below a mark already given. */
export async function updateAssessment(
  id: string,
  data: AssessmentInput & { updated_by: string },
): Promise<Change<AssessmentRow>> {
  return db.transaction(async (tx) => {
    const before = await findAssessment(tx, id)
    if (data.held_on !== before.held_on)
      await assertHeldOn(tx, before.class_id, data.held_on)
    const [{ top }] = await tx
      .select({
        top: sql<number | null>`max(${assessmentResults.mark})::float8`,
      })
      .from(assessmentResults)
      .where(eq(assessmentResults.assessmentId, id))
    if (top !== null && top > data.max_mark)
      throw new DbError(
        `A student already has ${top}, so the maximum mark can't be less than that.`,
      )
    const [after] = await tx
      .update(assessments)
      .set({
        heldOn: data.held_on,
        title: data.title,
        kind: data.kind,
        maxMark: data.max_mark,
        updatedBy: data.updated_by,
      })
      .where(eq(assessments.id, id))
      .returning()
    return { before, after: toSnake(after!) }
  })
}

/** Deletes the test and its marks, returning both for the audit log. */
export async function deleteAssessment(
  id: string,
): Promise<{ assessment: AssessmentRow; results: ResultRow[] }> {
  return db.transaction(async (tx) => {
    const before = await findAssessment(tx, id)
    const results = await tx
      .delete(assessmentResults)
      .where(eq(assessmentResults.assessmentId, id))
      .returning()
    await tx.delete(assessments).where(eq(assessments.id, id))
    return { assessment: before, results: toSnake(results) }
  })
}

export type AssessmentSummary = AssessmentRow & {
  /** Students with a mark (not absent). */
  marked: number
  absent: number
  /** The class average as a percentage of the maximum, or null with no marks. */
  average_percent: number | null
}

export async function getAssessmentsForClass(
  classId: string,
): Promise<AssessmentSummary[]> {
  const rows = await db
    .select({
      a: assessments,
      marked: sql<number>`count(${assessmentResults.mark})::int`,
      absent: sql<number>`count(*) filter (where ${assessmentResults.absent})::int`,
      average_percent: sql<
        number | null
      >`round(avg(${assessmentResults.mark}) * 100 / ${assessments.maxMark})::float8`,
    })
    .from(assessments)
    .leftJoin(
      assessmentResults,
      eq(assessmentResults.assessmentId, assessments.id),
    )
    .where(eq(assessments.classId, classId))
    .groupBy(assessments.id)
    .orderBy(desc(assessments.heldOn), desc(assessments.createdAt))
  return rows.map((r) => ({
    ...toSnake(r.a),
    marked: r.marked,
    absent: r.absent,
    average_percent: r.average_percent,
  }))
}

export type AssessmentSheet = {
  assessment: AssessmentRow
  students: (SheetStudent & { result: ResultRow | null })[]
}

/**
 * The marks sheet: everyone in the class on the day of the test, plus anyone
 * who already has a mark, by name.
 */
export async function getAssessmentSheet(
  assessmentId: string,
): Promise<AssessmentSheet | null> {
  const assessment = await getAssessmentById(assessmentId)
  if (!assessment) return null
  const roster = db
    .select({ id: studentClasses.studentId })
    .from(studentClasses)
    .where(
      and(
        eq(studentClasses.classId, assessment.class_id),
        enrolledOn(studentClasses, assessment.held_on),
      ),
    )
  const rows = await db
    .select({
      id: students.id,
      first_name: students.firstName,
      last_name: students.lastName,
      result: assessmentResults,
    })
    .from(students)
    .leftJoin(
      assessmentResults,
      and(
        eq(assessmentResults.studentId, students.id),
        eq(assessmentResults.assessmentId, assessment.id),
      ),
    )
    .where(
      or(
        inArray(students.id, roster),
        sql`${assessmentResults.id} is not null`,
      ),
    )
    .orderBy(asc(students.lastName), asc(students.firstName), asc(students.id))
  return {
    assessment,
    students: rows.map((r) => ({
      id: r.id,
      first_name: r.first_name,
      last_name: r.last_name,
      result: r.result ? toSnake(r.result) : null,
    })),
  }
}

export type ResultInput = {
  student_id: string
  mark: number | null
  absent: boolean
  comment: string | null
}

/** A row with no mark, not absent and no comment means "not entered". */
function isEmpty(r: ResultInput): boolean {
  return r.mark === null && !r.absent && r.comment === null
}

/**
 * Saves the marks sheet in one transaction, reporting only the rows that
 * really changed. A mark must be between 0 and the maximum; an absent
 * student has no mark.
 */
export async function saveAssessmentResults(
  assessmentId: string,
  results: ResultInput[],
  staffId: string,
): Promise<SheetChanges<ResultRow>> {
  const sheet = await getAssessmentSheet(assessmentId)
  if (!sheet) throw new DbError('That test no longer exists.')
  const max = sheet.assessment.max_mark
  const allowed = new Set(sheet.students.map((s) => s.id))
  const existing = new Map(
    sheet.students.flatMap((s) => (s.result ? [[s.id, s.result]] : [])),
  )
  for (const r of results) {
    if (!allowed.has(r.student_id))
      throw new DbError('A student on this sheet wasn’t in the class.')
    if (r.absent && r.mark !== null)
      throw new DbError('An absent student can’t have a mark.')
    if (r.mark !== null && (r.mark < 0 || r.mark > max))
      throw new DbError(`Marks must be between 0 and ${max}.`)
    if (r.mark === null && !r.absent && r.comment !== null)
      throw new DbError('Give a mark or mark the student absent.')
  }

  return db.transaction(async (tx) => {
    const changes: SheetChanges<ResultRow> = {
      created: [],
      updated: [],
      deleted: [],
    }
    for (const r of results) {
      const before = existing.get(r.student_id)
      if (isEmpty(r)) {
        if (!before) continue
        await tx
          .delete(assessmentResults)
          .where(eq(assessmentResults.id, before.id))
        changes.deleted.push(before)
      } else if (!before) {
        const [row] = await tx
          .insert(assessmentResults)
          .values({
            assessmentId,
            studentId: r.student_id,
            mark: r.mark,
            absent: r.absent,
            comment: r.comment,
            createdBy: staffId,
          })
          .returning()
        changes.created.push(toSnake(row!))
      } else if (
        before.mark !== r.mark ||
        before.absent !== r.absent ||
        before.comment !== r.comment
      ) {
        const [row] = await tx
          .update(assessmentResults)
          .set({
            mark: r.mark,
            absent: r.absent,
            comment: r.comment,
            updatedBy: staffId,
          })
          .where(eq(assessmentResults.id, before.id))
          .returning()
        changes.updated.push({ before, after: toSnake(row!) })
      }
    }
    return changes
  })
}
