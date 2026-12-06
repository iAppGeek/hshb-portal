import 'server-only'

import { and, desc, eq, gte, inArray, lte, sql, type SQL } from 'drizzle-orm'
import { alias, unionAll } from 'drizzle-orm/pg-core'

import type { EntryEntity, GradingScale } from '@/lib/progress'

import { db } from './client'
import {
  auditLog,
  behaviourCategories,
  behaviourPoints,
  classes,
  progressSkills,
  skillGrades,
  staff,
  studentNotes,
  students,
} from './schema'

/**
 * One progress entry in the feed, whatever its table: `title` is the
 * category, skill or note kind; `value` the point (±1) or grade; `detail` the
 * point's note, the grade's comment or the note's text.
 */
export type FeedEntry = {
  entity: EntryEntity
  id: string
  student_id: string
  student_first_name: string
  student_last_name: string
  class_id: string
  class_name: string
  /** The day it happened (the lesson date). */
  date: string
  title: string
  /** The category (point) or skill (grade) id; null for a note. */
  ref_id: string | null
  value: number | null
  scale: GradingScale | null
  detail: string | null
  created_by: string
  created_by_name: string
  created_at: string
  updated_by: string | null
  updated_by_name: string | null
  updated_at: string
}

export type FeedFilter = {
  classId?: string
  /** Entries from any of these classes (a teacher's view of a student). */
  classIds?: string[]
  studentId?: string
  from?: string
  to?: string
  types?: EntryEntity[]
  recordedBy?: string
  limit?: number
  offset?: number
}

/**
 * Every point, grade and note matching the filter, newest lesson date first
 * (then newest entered), with who added and last changed each. Paged with
 * `limit`/`offset`; ask for one more than a page to know if there is another.
 */
export async function getProgressFeed(
  filter: FeedFilter = {},
): Promise<FeedEntry[]> {
  // An empty class or type list means nothing is visible, not everything.
  if (filter.classIds?.length === 0 || filter.types?.length === 0) return []

  // Each entry table in the one shape the feed reads.
  const points = db
    .select({
      entity: sql<EntryEntity>`'behaviour_point'`.as('entry_entity'),
      id: behaviourPoints.id,
      studentId: behaviourPoints.studentId,
      classId: behaviourPoints.classId,
      date: sql<string>`${behaviourPoints.occurredOn}::text`.as('entry_date'),
      title: sql<string>`${behaviourCategories.name}`.as('entry_title'),
      refId: sql<string | null>`${behaviourPoints.categoryId}::text`.as(
        'entry_ref_id',
      ),
      value: sql<number | null>`${behaviourPoints.value}::int`.as(
        'entry_value',
      ),
      scale: sql<GradingScale | null>`null::text`.as('entry_scale'),
      detail: sql<string | null>`${behaviourPoints.note}`.as('entry_detail'),
      createdBy: behaviourPoints.createdBy,
      createdAt: behaviourPoints.createdAt,
      updatedBy: behaviourPoints.updatedBy,
      updatedAt: behaviourPoints.updatedAt,
    })
    .from(behaviourPoints)
    .innerJoin(
      behaviourCategories,
      eq(behaviourCategories.id, behaviourPoints.categoryId),
    )
  const grades = db
    .select({
      entity: sql<EntryEntity>`'skill_grade'`.as('entry_entity'),
      id: skillGrades.id,
      studentId: skillGrades.studentId,
      classId: skillGrades.classId,
      date: sql<string>`${skillGrades.assessedOn}::text`.as('entry_date'),
      title: sql<string>`${progressSkills.name}`.as('entry_title'),
      refId: sql<string | null>`${skillGrades.skillId}::text`.as(
        'entry_ref_id',
      ),
      value: sql<number | null>`${skillGrades.grade}::int`.as('entry_value'),
      scale: sql<GradingScale | null>`${skillGrades.scale}`.as('entry_scale'),
      detail: sql<string | null>`${skillGrades.comment}`.as('entry_detail'),
      createdBy: skillGrades.createdBy,
      createdAt: skillGrades.createdAt,
      updatedBy: skillGrades.updatedBy,
      updatedAt: skillGrades.updatedAt,
    })
    .from(skillGrades)
    .innerJoin(progressSkills, eq(progressSkills.id, skillGrades.skillId))
  const notes = db
    .select({
      entity: sql<EntryEntity>`'student_note'`.as('entry_entity'),
      id: studentNotes.id,
      studentId: studentNotes.studentId,
      classId: studentNotes.classId,
      date: sql<string>`${studentNotes.notedOn}::text`.as('entry_date'),
      title: sql<string>`${studentNotes.kind}`.as('entry_title'),
      refId: sql<string | null>`null::text`.as('entry_ref_id'),
      value: sql<number | null>`null::int`.as('entry_value'),
      scale: sql<GradingScale | null>`null::text`.as('entry_scale'),
      detail: sql<string | null>`${studentNotes.body}`.as('entry_detail'),
      createdBy: studentNotes.createdBy,
      createdAt: studentNotes.createdAt,
      updatedBy: studentNotes.updatedBy,
      updatedAt: studentNotes.updatedAt,
    })
    .from(studentNotes)
  const entries = unionAll(points, grades, notes).as('entries')
  const creator = alias(staff, 'creator')
  const updater = alias(staff, 'updater')

  const conditions: (SQL | undefined)[] = [
    filter.classId ? eq(entries.classId, filter.classId) : undefined,
    filter.classIds ? inArray(entries.classId, filter.classIds) : undefined,
    filter.studentId ? eq(entries.studentId, filter.studentId) : undefined,
    filter.from ? gte(entries.date, filter.from) : undefined,
    filter.to ? lte(entries.date, filter.to) : undefined,
    filter.types ? inArray(entries.entity, filter.types) : undefined,
    filter.recordedBy ? eq(entries.createdBy, filter.recordedBy) : undefined,
  ]
  return db
    .select({
      entity: entries.entity,
      id: entries.id,
      student_id: entries.studentId,
      student_first_name: students.firstName,
      student_last_name: students.lastName,
      class_id: entries.classId,
      class_name: classes.name,
      date: entries.date,
      title: entries.title,
      ref_id: entries.refId,
      value: entries.value,
      scale: entries.scale,
      detail: entries.detail,
      created_by: entries.createdBy,
      created_by_name: sql<string>`${creator.firstName} || ' ' || ${creator.lastName}`,
      created_at: entries.createdAt,
      updated_by: entries.updatedBy,
      updated_by_name: sql<
        string | null
      >`${updater.firstName} || ' ' || ${updater.lastName}`,
      updated_at: entries.updatedAt,
    })
    .from(entries)
    .innerJoin(students, eq(students.id, entries.studentId))
    .innerJoin(classes, eq(classes.id, entries.classId))
    .innerJoin(creator, eq(creator.id, entries.createdBy))
    .leftJoin(updater, eq(updater.id, entries.updatedBy))
    .where(and(...conditions))
    .orderBy(desc(entries.date), desc(entries.createdAt), desc(entries.id))
    .limit(filter.limit ?? 50)
    .offset(filter.offset ?? 0)
}

/** Who owns an entry, where and when: what the permission checks need. */
export type EntryMeta = {
  entity: EntryEntity
  id: string
  student_id: string
  class_id: string
  date: string
  created_by: string
  created_at: string
}

export async function getEntryMeta(
  entity: EntryEntity,
  id: string,
): Promise<EntryMeta | null> {
  const table = {
    behaviour_point: {
      t: behaviourPoints,
      date: behaviourPoints.occurredOn,
    },
    skill_grade: { t: skillGrades, date: skillGrades.assessedOn },
    student_note: { t: studentNotes, date: studentNotes.notedOn },
  }[entity]
  const [row] = await db
    .select({
      id: table.t.id,
      student_id: table.t.studentId,
      class_id: table.t.classId,
      date: table.date,
      created_by: table.t.createdBy,
      created_at: table.t.createdAt,
    })
    .from(table.t)
    .where(eq(table.t.id, id))
  return row ? { entity, ...row } : null
}

/** One audit entry in an entry's history, newest first. */
export type HistoryEntry = {
  id: string
  action: string
  details: Record<string, unknown> | null
  staff_id: string | null
  staff_name: string | null
  created_at: string | null
}

export async function getEntryHistory(
  entity: string,
  entityId: string,
): Promise<HistoryEntry[]> {
  return db
    .select({
      id: auditLog.id,
      action: auditLog.action,
      details: auditLog.details,
      staff_id: auditLog.staffId,
      staff_name: sql<
        string | null
      >`${staff.firstName} || ' ' || ${staff.lastName}`,
      created_at: auditLog.createdAt,
    })
    .from(auditLog)
    .leftJoin(staff, eq(staff.id, auditLog.staffId))
    .where(and(eq(auditLog.entity, entity), eq(auditLog.entityId, entityId)))
    .orderBy(desc(auditLog.createdAt), desc(auditLog.id))
}
