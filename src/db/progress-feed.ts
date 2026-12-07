import 'server-only'

import { and, desc, eq, gte, inArray, lte, sql, type SQL } from 'drizzle-orm'
import { alias, unionAll } from 'drizzle-orm/pg-core'

import {
  PROGRESS_ENTITIES,
  type EntryEntity,
  type GradingScale,
} from '@/lib/progress'

import { db } from './client'
import {
  assessmentResults,
  assessments,
  auditLog,
  behaviourCategories,
  behaviourPoints,
  classes,
  homework,
  homeworkRecords,
  progressSkills,
  skillGrades,
  staff,
  studentNotes,
  students,
  studentTargets,
} from './schema'

/**
 * One progress entry in the feed, whatever its table:
 *
 * | entity            | date     | title         | ref_id        | value | max   | status            | detail  |
 * | ----------------- | -------- | ------------- | ------------- | ----- | ----- | ----------------- | ------- |
 * | behaviour_point   | occurred | category      | category      | ±1    |       |                   | note    |
 * | skill_grade       | assessed | skill         | skill         | grade |       |                   | comment |
 * | student_note      | noted    | note kind     |               |       |       |                   | body    |
 * | student_target    | set      | 'target'      |               |       |       | open/achieved/... | body    |
 * | homework_record   | due      | homework      | homework      |       |       | completed/...     | note    |
 * | assessment_result | held     | test          | test          | mark  | max   | 'absent' or null  | comment |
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
  /** The category, skill, homework or test id; null for a note or target. */
  ref_id: string | null
  value: number | null
  /** A test's maximum mark. */
  max_value: number | null
  scale: GradingScale | null
  status: string | null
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
 * Every point, grade, note, target, homework mark and test mark matching the
 * filter, newest lesson date first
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
      value: sql<number | null>`${behaviourPoints.value}::float8`.as(
        'entry_value',
      ),
      maxValue: sql<number | null>`null::float8`.as('entry_max'),
      scale: sql<GradingScale | null>`null::text`.as('entry_scale'),
      status: sql<string | null>`null::text`.as('entry_status'),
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
      value: sql<number | null>`${skillGrades.grade}::float8`.as('entry_value'),
      maxValue: sql<number | null>`null::float8`.as('entry_max'),
      scale: sql<GradingScale | null>`${skillGrades.scale}`.as('entry_scale'),
      status: sql<string | null>`null::text`.as('entry_status'),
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
      value: sql<number | null>`null::float8`.as('entry_value'),
      maxValue: sql<number | null>`null::float8`.as('entry_max'),
      scale: sql<GradingScale | null>`null::text`.as('entry_scale'),
      status: sql<string | null>`null::text`.as('entry_status'),
      detail: sql<string | null>`${studentNotes.body}`.as('entry_detail'),
      createdBy: studentNotes.createdBy,
      createdAt: studentNotes.createdAt,
      updatedBy: studentNotes.updatedBy,
      updatedAt: studentNotes.updatedAt,
    })
    .from(studentNotes)
  const targets = db
    .select({
      entity: sql<EntryEntity>`'student_target'`.as('entry_entity'),
      id: studentTargets.id,
      studentId: studentTargets.studentId,
      classId: studentTargets.classId,
      date: sql<string>`${studentTargets.setOn}::text`.as('entry_date'),
      title: sql<string>`'target'`.as('entry_title'),
      refId: sql<string | null>`null::text`.as('entry_ref_id'),
      value: sql<number | null>`null::float8`.as('entry_value'),
      maxValue: sql<number | null>`null::float8`.as('entry_max'),
      scale: sql<GradingScale | null>`null::text`.as('entry_scale'),
      status: sql<string | null>`${studentTargets.status}`.as('entry_status'),
      detail: sql<string | null>`${studentTargets.body}`.as('entry_detail'),
      createdBy: studentTargets.createdBy,
      createdAt: studentTargets.createdAt,
      updatedBy: studentTargets.updatedBy,
      updatedAt: studentTargets.updatedAt,
    })
    .from(studentTargets)
  const homeworkMarks = db
    .select({
      entity: sql<EntryEntity>`'homework_record'`.as('entry_entity'),
      id: homeworkRecords.id,
      studentId: homeworkRecords.studentId,
      classId: homework.classId,
      date: sql<string>`${homework.dueOn}::text`.as('entry_date'),
      title: sql<string>`${homework.title}`.as('entry_title'),
      refId: sql<string | null>`${homework.id}::text`.as('entry_ref_id'),
      value: sql<number | null>`null::float8`.as('entry_value'),
      maxValue: sql<number | null>`null::float8`.as('entry_max'),
      scale: sql<GradingScale | null>`null::text`.as('entry_scale'),
      status: sql<string | null>`${homeworkRecords.status}`.as('entry_status'),
      detail: sql<string | null>`${homeworkRecords.note}`.as('entry_detail'),
      createdBy: homeworkRecords.createdBy,
      createdAt: homeworkRecords.createdAt,
      updatedBy: homeworkRecords.updatedBy,
      updatedAt: homeworkRecords.updatedAt,
    })
    .from(homeworkRecords)
    .innerJoin(homework, eq(homework.id, homeworkRecords.homeworkId))
  const testMarks = db
    .select({
      entity: sql<EntryEntity>`'assessment_result'`.as('entry_entity'),
      id: assessmentResults.id,
      studentId: assessmentResults.studentId,
      classId: assessments.classId,
      date: sql<string>`${assessments.heldOn}::text`.as('entry_date'),
      title: sql<string>`${assessments.title}`.as('entry_title'),
      refId: sql<string | null>`${assessments.id}::text`.as('entry_ref_id'),
      value: sql<number | null>`${assessmentResults.mark}::float8`.as(
        'entry_value',
      ),
      maxValue: sql<number | null>`${assessments.maxMark}::float8`.as(
        'entry_max',
      ),
      scale: sql<GradingScale | null>`null::text`.as('entry_scale'),
      status: sql<
        string | null
      >`case when ${assessmentResults.absent} then 'absent' end`.as(
        'entry_status',
      ),
      detail: sql<string | null>`${assessmentResults.comment}`.as(
        'entry_detail',
      ),
      createdBy: assessmentResults.createdBy,
      createdAt: assessmentResults.createdAt,
      updatedBy: assessmentResults.updatedBy,
      updatedAt: assessmentResults.updatedAt,
    })
    .from(assessmentResults)
    .innerJoin(assessments, eq(assessments.id, assessmentResults.assessmentId))
  const entries = unionAll(
    points,
    grades,
    notes,
    targets,
    homeworkMarks,
    testMarks,
  ).as('entries')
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
      max_value: entries.maxValue,
      scale: entries.scale,
      status: entries.status,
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
  const rows = await (() => {
    switch (entity) {
      case 'behaviour_point':
        return db
          .select({
            id: behaviourPoints.id,
            student_id: behaviourPoints.studentId,
            class_id: behaviourPoints.classId,
            date: behaviourPoints.occurredOn,
            created_by: behaviourPoints.createdBy,
            created_at: behaviourPoints.createdAt,
          })
          .from(behaviourPoints)
          .where(eq(behaviourPoints.id, id))
      case 'skill_grade':
        return db
          .select({
            id: skillGrades.id,
            student_id: skillGrades.studentId,
            class_id: skillGrades.classId,
            date: skillGrades.assessedOn,
            created_by: skillGrades.createdBy,
            created_at: skillGrades.createdAt,
          })
          .from(skillGrades)
          .where(eq(skillGrades.id, id))
      case 'student_note':
        return db
          .select({
            id: studentNotes.id,
            student_id: studentNotes.studentId,
            class_id: studentNotes.classId,
            date: studentNotes.notedOn,
            created_by: studentNotes.createdBy,
            created_at: studentNotes.createdAt,
          })
          .from(studentNotes)
          .where(eq(studentNotes.id, id))
      case 'student_target':
        return db
          .select({
            id: studentTargets.id,
            student_id: studentTargets.studentId,
            class_id: studentTargets.classId,
            date: studentTargets.setOn,
            created_by: studentTargets.createdBy,
            created_at: studentTargets.createdAt,
          })
          .from(studentTargets)
          .where(eq(studentTargets.id, id))
      case 'homework_record':
        return db
          .select({
            id: homeworkRecords.id,
            student_id: homeworkRecords.studentId,
            class_id: homework.classId,
            date: homework.dueOn,
            created_by: homeworkRecords.createdBy,
            created_at: homeworkRecords.createdAt,
          })
          .from(homeworkRecords)
          .innerJoin(homework, eq(homework.id, homeworkRecords.homeworkId))
          .where(eq(homeworkRecords.id, id))
      case 'assessment_result':
        return db
          .select({
            id: assessmentResults.id,
            student_id: assessmentResults.studentId,
            class_id: assessments.classId,
            date: assessments.heldOn,
            created_by: assessmentResults.createdBy,
            created_at: assessmentResults.createdAt,
          })
          .from(assessmentResults)
          .innerJoin(
            assessments,
            eq(assessments.id, assessmentResults.assessmentId),
          )
          .where(eq(assessmentResults.id, id))
    }
  })()
  const [row] = rows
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

/**
 * The staff who have recorded anything in a class (or anywhere, without a
 * class), by name: the choices for the feed's "Recorded by" filter.
 */
export async function getFeedRecorders(
  classId?: string,
): Promise<{ id: string; first_name: string; last_name: string }[]> {
  const inClass = classId ? sql`= ${classId}` : sql`is not null`
  const rows = await db.execute<{
    id: string
    first_name: string
    last_name: string
  }>(sql`
    select s.id, s.first_name, s.last_name
    from staff s
    where s.id in (
      select created_by from behaviour_points where class_id ${inClass}
      union select created_by from skill_grades where class_id ${inClass}
      union select created_by from student_notes where class_id ${inClass}
      union select created_by from student_targets where class_id ${inClass}
      union select r.created_by from homework_records r
        join homework h on h.id = r.homework_id where h.class_id ${inClass}
      union select r.created_by from assessment_results r
        join assessments a on a.id = r.assessment_id where a.class_id ${inClass}
    )
    order by s.last_name, s.first_name, s.id`)
  return [...rows]
}

/** One row of the change log: an audit row of any progress table. */
export type ProgressChange = HistoryEntry & {
  entity: string
  entity_id: string | null
  student_name: string | null
  class_name: string | null
  /** The class and student ids the audit row carries, if any. */
  class_id: string | null
  student_id: string | null
}

export type ChangeFilter = {
  staffId?: string
  classId?: string
  studentId?: string
  entity?: string
  action?: string
  /** Calendar dates in the school's time zone, both inclusive. */
  from?: string
  to?: string
  limit?: number
  offset?: number
}

/**
 * Everything written to any progress table (entries, homework and tests,
 * and the settings), newest first, including what was later deleted. Read
 * from the audit log, so it names who and when but not the row's current
 * state. Paged with `limit`/`offset`.
 */
export async function getProgressChanges(
  filter: ChangeFilter = {},
): Promise<ProgressChange[]> {
  const entities = Object.values(PROGRESS_ENTITIES)
  const conditions: (SQL | undefined)[] = [
    // Always limited to progress tables, whatever entity is asked for.
    inArray(auditLog.entity, entities),
    filter.entity ? eq(auditLog.entity, filter.entity) : undefined,
    filter.staffId ? eq(auditLog.staffId, filter.staffId) : undefined,
    filter.action ? eq(auditLog.action, filter.action) : undefined,
    filter.classId
      ? sql`${auditLog.details}->>'class_id' = ${filter.classId}`
      : undefined,
    filter.studentId
      ? sql`${auditLog.details}->>'student_id' = ${filter.studentId}`
      : undefined,
    filter.from
      ? sql`(${auditLog.createdAt} at time zone 'Europe/London')::date >= ${filter.from}::date`
      : undefined,
    filter.to
      ? sql`(${auditLog.createdAt} at time zone 'Europe/London')::date <= ${filter.to}::date`
      : undefined,
  ]
  const rows = await db
    .select({
      id: auditLog.id,
      action: auditLog.action,
      entity: auditLog.entity,
      entity_id: auditLog.entityId,
      details: auditLog.details,
      staff_id: auditLog.staffId,
      staff_name: sql<
        string | null
      >`${staff.firstName} || ' ' || ${staff.lastName}`,
      created_at: auditLog.createdAt,
      student_id: sql<string | null>`${students.id}`,
      student_name: sql<
        string | null
      >`${students.firstName} || ' ' || ${students.lastName}`,
      class_id: sql<string | null>`${classes.id}`,
      class_name: classes.name,
    })
    .from(auditLog)
    .leftJoin(staff, eq(staff.id, auditLog.staffId))
    .leftJoin(
      students,
      sql`${students.id}::text = ${auditLog.details}->>'student_id'`,
    )
    .leftJoin(
      classes,
      sql`${classes.id}::text = ${auditLog.details}->>'class_id'`,
    )
    .where(and(...conditions))
    .orderBy(desc(auditLog.createdAt), desc(auditLog.id))
    .limit(filter.limit ?? 50)
    .offset(filter.offset ?? 0)
  return rows
}
