import 'server-only'

import { and, asc, desc, eq, gte, lte, sql } from 'drizzle-orm'

import { DbError } from '@/lib/db-error'
import {
  gradeLabel,
  isValidGrade,
  scaleForSkill,
  type GradingScale,
  type SkillKind,
} from '@/lib/progress'

import { toSnake, type Snake } from './casing'
import { db, type Tx } from './client'
import type { Change } from './progress-settings'
import { assertRecordable, getProgressClass } from './progress-rules'
import { progressSkills, skillGrades, type SkillGrade } from './schema'

export type GradeRow = Snake<SkillGrade>

function assertGrade(scale: GradingScale, grade: number): void {
  if (!isValidGrade(scale, grade))
    throw new DbError(`${grade} isn't a grade on this skill's scale.`)
}

async function findGrade(tx: Tx, id: string): Promise<GradeRow> {
  const [row] = await tx
    .select()
    .from(skillGrades)
    .where(eq(skillGrades.id, id))
    .for('update')
  if (!row) throw new DbError('That grade no longer exists.')
  return toSnake(row)
}

/**
 * The grade goes on the scale the skill and class call for (effort is always
 * on the expectations scale), and the row keeps that scale.
 */
export async function recordGrade(data: {
  class_id: string
  student_id: string
  skill_id: string
  assessed_on: string
  grade: number
  comment: string | null
  created_by: string
}): Promise<GradeRow> {
  return db.transaction(async (tx) => {
    const cls = await getProgressClass(data.class_id, tx)
    if (!cls) throw new DbError('That class no longer exists.')
    await assertRecordable(tx, cls, [data.student_id], data.assessed_on)
    const [skill] = await tx
      .select({ kind: progressSkills.kind, active: progressSkills.active })
      .from(progressSkills)
      .where(eq(progressSkills.id, data.skill_id))
    if (!skill?.active)
      throw new DbError('That skill is no longer in use. Choose another.')
    const scale = scaleForSkill(skill.kind, cls.grading_scale)
    assertGrade(scale, data.grade)
    const [row] = await tx
      .insert(skillGrades)
      .values({
        studentId: data.student_id,
        classId: data.class_id,
        skillId: data.skill_id,
        assessedOn: data.assessed_on,
        scale,
        grade: data.grade,
        comment: data.comment,
        createdBy: data.created_by,
      })
      .returning()
    return toSnake(row!)
  })
}

export async function getGradeById(id: string): Promise<GradeRow | null> {
  const [row] = await db
    .select()
    .from(skillGrades)
    .where(eq(skillGrades.id, id))
  return row ? toSnake(row) : null
}

/** A grade's student, class, skill and scale are fixed. */
export async function updateGrade(
  id: string,
  data: {
    assessed_on: string
    grade: number
    comment: string | null
    updated_by: string
  },
): Promise<Change<GradeRow>> {
  return db.transaction(async (tx) => {
    const before = await findGrade(tx, id)
    if (data.assessed_on !== before.assessed_on) {
      const cls = await getProgressClass(before.class_id, tx)
      if (!cls) throw new DbError('That class no longer exists.')
      await assertRecordable(tx, cls, [before.student_id], data.assessed_on)
    }
    assertGrade(before.scale, data.grade)
    const [after] = await tx
      .update(skillGrades)
      .set({
        assessedOn: data.assessed_on,
        grade: data.grade,
        comment: data.comment,
        updatedBy: data.updated_by,
      })
      .where(eq(skillGrades.id, id))
      .returning()
    return { before, after: toSnake(after!) }
  })
}

export async function deleteGrade(id: string): Promise<GradeRow> {
  return db.transaction(async (tx) => {
    const before = await findGrade(tx, id)
    await tx.delete(skillGrades).where(eq(skillGrades.id, id))
    return before
  })
}

/** A student's grade in one skill, with how it compares to the one before. */
export type SkillGradeSummary = {
  skill_id: string
  skill_name: string
  skill_kind: SkillKind
  scale: GradingScale
  grade: number
  label: string
  assessed_on: string
  /** The grade before it on the same scale, if any. */
  previous: number | null
  /** Every grade on the same scale in the range, oldest first, for a trend. */
  history: number[]
}

/**
 * The latest grade per skill for a student between `from` and `to`, across
 * all their classes, with the previous grade and the trend on the same scale.
 * Aggregated in SQL: one row per skill.
 */
export async function getLatestGrades(
  studentId: string,
  from: string,
  to: string,
): Promise<SkillGradeSummary[]> {
  const inRange = and(
    eq(skillGrades.studentId, studentId),
    gte(skillGrades.assessedOn, from),
    lte(skillGrades.assessedOn, to),
  )
  const latest = db
    .selectDistinctOn([skillGrades.skillId], {
      skillId: skillGrades.skillId,
      scale: skillGrades.scale,
      grade: skillGrades.grade,
      assessedOn: skillGrades.assessedOn,
    })
    .from(skillGrades)
    .where(inRange)
    .orderBy(
      skillGrades.skillId,
      desc(skillGrades.assessedOn),
      desc(skillGrades.createdAt),
    )
    .as('latest')

  const history = sql<number[]>`(
    select coalesce(array_agg(g.grade order by g.assessed_on, g.created_at), '{}')
    from ${skillGrades} g
    where g.student_id = ${studentId} and g.skill_id = ${latest.skillId}
      and g.scale = ${latest.scale}
      and g.assessed_on between ${from} and ${to}
  )`

  const rows = await db
    .select({
      skill_id: latest.skillId,
      skill_name: progressSkills.name,
      skill_kind: progressSkills.kind,
      scale: latest.scale,
      grade: latest.grade,
      assessed_on: latest.assessedOn,
      history,
    })
    .from(latest)
    .innerJoin(progressSkills, eq(progressSkills.id, latest.skillId))
    .orderBy(asc(progressSkills.sortOrder), asc(progressSkills.name))

  return rows.map((row) => ({
    ...row,
    label: gradeLabel(row.scale, row.grade),
    previous:
      row.history.length > 1 ? row.history[row.history.length - 2] : null,
  }))
}
