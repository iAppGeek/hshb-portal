import 'server-only'

import { and, asc, desc, eq, inArray, or, sql } from 'drizzle-orm'

import { formatCalendarDate, todayInSchoolTz } from '@/lib/datetime'
import { DbError } from '@/lib/db-error'
import { isUuid } from '@/lib/uuid'
import { isRecordableDate, type HomeworkStatus } from '@/lib/progress'

import { toSnake, type Snake } from './casing'
import { db, type Queryable, type Tx } from './client'
import { staysOverlapping } from './membership'
import type { Change } from './progress-settings'
import { getProgressClass, type ProgressClass } from './progress-rules'
import {
  homework,
  homeworkRecords,
  studentClasses,
  students,
  type Homework,
  type HomeworkRecord,
} from './schema'

export type HomeworkRow = Snake<Homework>
export type HomeworkRecordRow = Snake<HomeworkRecord>

/** What a bulk save changed: only rows whose values really changed. */
export type SheetChanges<T> = {
  created: T[]
  updated: Change<T>[]
  deleted: T[]
}

type HomeworkInput = {
  set_on: string
  due_on: string
  title: string
  description: string | null
}

const dayMonth = (d: string): string =>
  formatCalendarDate(d, { day: 'numeric', month: 'short', year: 'numeric' })

/** Set within the class's year up to today; due by the end of that year. */
function assertDates(cls: ProgressClass, data: HomeworkInput): void {
  if (!isRecordableDate(data.set_on, cls.year, todayInSchoolTz()))
    throw new DbError(
      `Choose a set date in ${cls.year.code} that isn't in the future.`,
    )
  if (data.due_on < data.set_on)
    throw new DbError('The due date can’t be before the set date.')
  if (data.due_on > cls.year.end_date)
    throw new DbError(
      `The due date must be by the end of ${cls.year.code} (${dayMonth(cls.year.end_date)}).`,
    )
}

async function classFor(tx: Queryable, id: string): Promise<ProgressClass> {
  const cls = await getProgressClass(id, tx)
  if (!cls) throw new DbError('That class no longer exists.')
  return cls
}

async function findHomework(tx: Tx, id: string): Promise<HomeworkRow> {
  const [row] = await tx
    .select()
    .from(homework)
    .where(eq(homework.id, id))
    .for('update')
  if (!row) throw new DbError('That homework no longer exists.')
  return toSnake(row)
}

export async function setHomework(
  data: HomeworkInput & { class_id: string; created_by: string },
): Promise<HomeworkRow> {
  return db.transaction(async (tx) => {
    assertDates(await classFor(tx, data.class_id), data)
    const [row] = await tx
      .insert(homework)
      .values({
        classId: data.class_id,
        setOn: data.set_on,
        dueOn: data.due_on,
        title: data.title,
        description: data.description,
        createdBy: data.created_by,
      })
      .returning()
    return toSnake(row!)
  })
}

export async function getHomeworkById(id: string): Promise<HomeworkRow | null> {
  if (!isUuid(id)) return null
  const [row] = await db.select().from(homework).where(eq(homework.id, id))
  return row ? toSnake(row) : null
}

export async function updateHomework(
  id: string,
  data: HomeworkInput & { updated_by: string },
): Promise<Change<HomeworkRow>> {
  return db.transaction(async (tx) => {
    const before = await findHomework(tx, id)
    assertDates(await classFor(tx, before.class_id), data)
    const [after] = await tx
      .update(homework)
      .set({
        setOn: data.set_on,
        dueOn: data.due_on,
        title: data.title,
        description: data.description,
        updatedBy: data.updated_by,
      })
      .where(eq(homework.id, id))
      .returning()
    return { before, after: toSnake(after!) }
  })
}

/** Deletes the homework and its marks, returning both for the audit log. */
export async function deleteHomework(
  id: string,
): Promise<{ homework: HomeworkRow; records: HomeworkRecordRow[] }> {
  return db.transaction(async (tx) => {
    const before = await findHomework(tx, id)
    const records = await tx
      .delete(homeworkRecords)
      .where(eq(homeworkRecords.homeworkId, id))
      .returning()
    await tx.delete(homework).where(eq(homework.id, id))
    return { homework: before, records: toSnake(records) }
  })
}

/** A piece of homework with how it was done: "x of y done". */
export type HomeworkSummary = HomeworkRow & {
  /** Completed or late. */
  done: number
  /** Students with any mark (Not assigned included). */
  marked: number
  /**
   * Students it was for: everyone enrolled at any time from the set date to
   * the due date, less those marked Not assigned.
   */
  expected: number
}

export async function getHomeworkForClass(
  classId: string,
): Promise<HomeworkSummary[]> {
  // Joined and grouped, so every column below is qualified by its table.
  const rows = await db
    .select({
      hw: homework,
      done: sql<number>`count(${homeworkRecords.id}) filter (where ${homeworkRecords.status} in ('completed', 'late'))::int`,
      marked: sql<number>`count(${homeworkRecords.id})::int`,
      expected: sql<number>`(
        (select count(distinct sc.student_id) from student_classes sc
          where sc.class_id = ${homework.classId}
            and sc.start_date <= ${homework.dueOn}
            and (sc.end_date is null or sc.end_date > ${homework.setOn}))
        - count(${homeworkRecords.id}) filter (where ${homeworkRecords.status} = 'not_assigned')
      )::int`,
    })
    .from(homework)
    .leftJoin(homeworkRecords, eq(homeworkRecords.homeworkId, homework.id))
    .where(eq(homework.classId, classId))
    .groupBy(homework.id)
    .orderBy(desc(homework.dueOn), desc(homework.createdAt))
  return rows.map((r) => ({
    ...toSnake(r.hw),
    done: r.done,
    marked: r.marked,
    expected: Math.max(r.expected, 0),
  }))
}

/** Homework due in the class on `date`, for the lesson alerts. */
export async function getHomeworkDue(
  classId: string,
  date: string,
): Promise<HomeworkRow[]> {
  const rows = await db
    .select()
    .from(homework)
    .where(and(eq(homework.classId, classId), eq(homework.dueOn, date)))
    .orderBy(asc(homework.title))
  return toSnake(rows)
}

export type SheetStudent = {
  id: string
  first_name: string
  last_name: string
}

export type HomeworkSheet = {
  homework: HomeworkRow
  students: (SheetStudent & { record: HomeworkRecordRow | null })[]
}

/**
 * The marking sheet: everyone the homework was for, plus anyone who already
 * has a mark (a student who has since left), by name.
 */
export async function getHomeworkSheet(
  homeworkId: string,
): Promise<HomeworkSheet | null> {
  const hw = await getHomeworkById(homeworkId)
  if (!hw) return null
  const roster = db
    .select({ id: studentClasses.studentId })
    .from(studentClasses)
    .where(
      and(
        eq(studentClasses.classId, hw.class_id),
        staysOverlapping(studentClasses, hw.set_on, hw.due_on),
      ),
    )
  const rows = await db
    .select({
      id: students.id,
      first_name: students.firstName,
      last_name: students.lastName,
      record: homeworkRecords,
    })
    .from(students)
    .leftJoin(
      homeworkRecords,
      and(
        eq(homeworkRecords.studentId, students.id),
        eq(homeworkRecords.homeworkId, hw.id),
      ),
    )
    .where(
      or(inArray(students.id, roster), sql`${homeworkRecords.id} is not null`),
    )
    .orderBy(asc(students.lastName), asc(students.firstName), asc(students.id))
  return {
    homework: hw,
    students: rows.map((r) => ({
      id: r.id,
      first_name: r.first_name,
      last_name: r.last_name,
      record: r.record ? toSnake(r.record) : null,
    })),
  }
}

export type HomeworkMark = {
  student_id: string
  /** Null clears the mark (back to "not checked yet"). */
  status: HomeworkStatus | null
  note: string | null
}

/**
 * Saves the sheet: adds, changes or clears each student's mark in one
 * transaction, and reports only the rows that really changed. Saving the
 * same sheet twice changes nothing the second time.
 */
export async function saveHomeworkMarks(
  homeworkId: string,
  marks: HomeworkMark[],
  staffId: string,
): Promise<SheetChanges<HomeworkRecordRow>> {
  const sheet = await getHomeworkSheet(homeworkId)
  if (!sheet) throw new DbError('That homework no longer exists.')
  const allowed = new Set(sheet.students.map((s) => s.id))
  const existing = new Map(
    sheet.students.flatMap((s) => (s.record ? [[s.id, s.record]] : [])),
  )
  for (const m of marks) {
    if (!allowed.has(m.student_id))
      throw new DbError('A student on this sheet wasn’t in the class.')
  }

  return db.transaction(async (tx) => {
    const changes: SheetChanges<HomeworkRecordRow> = {
      created: [],
      updated: [],
      deleted: [],
    }
    for (const m of marks) {
      const before = existing.get(m.student_id)
      if (m.status === null) {
        if (!before) continue
        await tx
          .delete(homeworkRecords)
          .where(eq(homeworkRecords.id, before.id))
        changes.deleted.push(before)
      } else if (!before) {
        const [row] = await tx
          .insert(homeworkRecords)
          .values({
            homeworkId,
            studentId: m.student_id,
            status: m.status,
            note: m.note,
            createdBy: staffId,
          })
          .returning()
        changes.created.push(toSnake(row!))
      } else if (before.status !== m.status || before.note !== m.note) {
        const [row] = await tx
          .update(homeworkRecords)
          .set({ status: m.status, note: m.note, updatedBy: staffId })
          .where(eq(homeworkRecords.id, before.id))
          .returning()
        changes.updated.push({ before, after: toSnake(row!) })
      }
    }
    return changes
  })
}
