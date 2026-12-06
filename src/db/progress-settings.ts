import 'server-only'

import { asc, count, eq } from 'drizzle-orm'

import { asDbError, DbError } from '@/lib/db-error'
import type { BehaviourKind, SkillKind } from '@/lib/progress'

import { toCamel, toSnake, type Snake } from './casing'
import { db, type Tx } from './client'
import {
  academicYears,
  behaviourCategories,
  reviewPeriods,
  behaviourPoints,
  progressSkills,
  skillGrades,
  type BehaviourCategory,
  type ProgressSkill,
  type ReviewPeriod,
} from './schema'

export type BehaviourCategoryRow = Snake<BehaviourCategory>
export type ProgressSkillRow = Snake<ProgressSkill>
export type ReviewPeriodRow = Snake<ReviewPeriod>

/** A settings row before and after a change, for the audit entry. */
export type Change<T> = { before: T; after: T }

type SettingInput<K> = { name: string; kind: K; sort_order: number }

/** An archived row with the name is restored, not added again. */
function assertNotArchived(
  noun: string,
  name: string,
  existing: { active: boolean } | undefined,
): void {
  if (existing && !existing.active)
    throw new DbError(
      `An archived ${noun} is called “${name}”. Restore it instead of adding it again.`,
    )
}

/** The unique name index has a message of its own. */
function rethrowDuplicateName(
  noun: string,
  name: string,
): (err: unknown) => never {
  return (err: unknown): never => {
    if (asDbError(err)?.code === '23505')
      throw new DbError(`A ${noun} called “${name}” already exists.`)
    throw err
  }
}

// ─── Behaviour categories ───────────────────────────────────────────────────

export async function getBehaviourCategories(
  options: { activeOnly?: boolean } = {},
): Promise<BehaviourCategoryRow[]> {
  const rows = await db
    .select()
    .from(behaviourCategories)
    .where(
      options.activeOnly ? eq(behaviourCategories.active, true) : undefined,
    )
    .orderBy(asc(behaviourCategories.sortOrder), asc(behaviourCategories.name))
  return toSnake(rows)
}

async function findCategory(tx: Tx, id: string): Promise<BehaviourCategoryRow> {
  const [row] = await tx
    .select()
    .from(behaviourCategories)
    .where(eq(behaviourCategories.id, id))
    .for('update')
  if (!row) throw new DbError('That category no longer exists.')
  return toSnake(row)
}

async function categoryInUse(tx: Tx, id: string): Promise<boolean> {
  const [{ n }] = await tx
    .select({ n: count() })
    .from(behaviourPoints)
    .where(eq(behaviourPoints.categoryId, id))
  return n > 0
}

export async function createBehaviourCategory(
  data: SettingInput<BehaviourKind> & { created_by: string },
): Promise<BehaviourCategoryRow> {
  const [existing] = await db
    .select({ active: behaviourCategories.active })
    .from(behaviourCategories)
    .where(eq(behaviourCategories.name, data.name))
  assertNotArchived('category', data.name, existing)
  const [row] = await db
    .insert(behaviourCategories)
    .values(toCamel(data))
    .returning()
    .catch(rethrowDuplicateName('category', data.name))
  return toSnake(row!)
}

/** A category's kind is fixed once it has points, so their sign stays right. */
export async function updateBehaviourCategory(
  id: string,
  data: SettingInput<BehaviourKind> & { updated_by: string },
): Promise<Change<BehaviourCategoryRow>> {
  return db
    .transaction(async (tx) => {
      const before = await findCategory(tx, id)
      if (data.kind !== before.kind && (await categoryInUse(tx, id))) {
        throw new DbError(
          'This category already has points, so it can’t change between positive and negative. Archive it and add a new one instead.',
        )
      }
      const [after] = await tx
        .update(behaviourCategories)
        .set(toCamel(data))
        .where(eq(behaviourCategories.id, id))
        .returning()
      return { before, after: toSnake(after!) }
    })
    .catch(rethrowDuplicateName('category', data.name))
}

/** Archive (inactive) or restore (active). Archived categories keep their points. */
export async function setBehaviourCategoryActive(
  id: string,
  active: boolean,
  updatedBy: string,
): Promise<Change<BehaviourCategoryRow>> {
  return db.transaction(async (tx) => {
    const before = await findCategory(tx, id)
    const [after] = await tx
      .update(behaviourCategories)
      .set({ active, updatedBy })
      .where(eq(behaviourCategories.id, id))
      .returning()
    return { before, after: toSnake(after!) }
  })
}

/** Only a category with no points can be deleted; one in use is archived. */
export async function deleteBehaviourCategory(
  id: string,
): Promise<BehaviourCategoryRow> {
  return db.transaction(async (tx) => {
    const before = await findCategory(tx, id)
    if (await categoryInUse(tx, id)) {
      throw new DbError(
        'This category already has points, so it can only be archived.',
      )
    }
    await tx.delete(behaviourCategories).where(eq(behaviourCategories.id, id))
    return before
  })
}

// ─── Skills ─────────────────────────────────────────────────────────────────

export async function getProgressSkills(
  options: { activeOnly?: boolean } = {},
): Promise<ProgressSkillRow[]> {
  const rows = await db
    .select()
    .from(progressSkills)
    .where(options.activeOnly ? eq(progressSkills.active, true) : undefined)
    .orderBy(asc(progressSkills.sortOrder), asc(progressSkills.name))
  return toSnake(rows)
}

async function findSkill(tx: Tx, id: string): Promise<ProgressSkillRow> {
  const [row] = await tx
    .select()
    .from(progressSkills)
    .where(eq(progressSkills.id, id))
    .for('update')
  if (!row) throw new DbError('That skill no longer exists.')
  return toSnake(row)
}

async function skillInUse(tx: Tx, id: string): Promise<boolean> {
  const [{ n }] = await tx
    .select({ n: count() })
    .from(skillGrades)
    .where(eq(skillGrades.skillId, id))
  return n > 0
}

export async function createProgressSkill(
  data: SettingInput<SkillKind> & { created_by: string },
): Promise<ProgressSkillRow> {
  const [existing] = await db
    .select({ active: progressSkills.active })
    .from(progressSkills)
    .where(eq(progressSkills.name, data.name))
  assertNotArchived('skill', data.name, existing)
  const [row] = await db
    .insert(progressSkills)
    .values(toCamel(data))
    .returning()
    .catch(rethrowDuplicateName('skill', data.name))
  return toSnake(row!)
}

/** A skill's kind is fixed once graded: it decides which scale the grades are on. */
export async function updateProgressSkill(
  id: string,
  data: SettingInput<SkillKind> & { updated_by: string },
): Promise<Change<ProgressSkillRow>> {
  return db
    .transaction(async (tx) => {
      const before = await findSkill(tx, id)
      if (data.kind !== before.kind && (await skillInUse(tx, id))) {
        throw new DbError(
          'This skill already has grades, so it can’t change between attainment and effort. Archive it and add a new one instead.',
        )
      }
      const [after] = await tx
        .update(progressSkills)
        .set(toCamel(data))
        .where(eq(progressSkills.id, id))
        .returning()
      return { before, after: toSnake(after!) }
    })
    .catch(rethrowDuplicateName('skill', data.name))
}

export async function setProgressSkillActive(
  id: string,
  active: boolean,
  updatedBy: string,
): Promise<Change<ProgressSkillRow>> {
  return db.transaction(async (tx) => {
    const before = await findSkill(tx, id)
    const [after] = await tx
      .update(progressSkills)
      .set({ active, updatedBy })
      .where(eq(progressSkills.id, id))
      .returning()
    return { before, after: toSnake(after!) }
  })
}

export async function deleteProgressSkill(
  id: string,
): Promise<ProgressSkillRow> {
  return db.transaction(async (tx) => {
    const before = await findSkill(tx, id)
    if (await skillInUse(tx, id)) {
      throw new DbError(
        'This skill already has grades, so it can only be archived.',
      )
    }
    await tx.delete(progressSkills).where(eq(progressSkills.id, id))
    return before
  })
}

// ─── Review periods ─────────────────────────────────────────────────────────

type PeriodInput = { name: string; start_date: string; end_date: string }

/** A year's review periods, in date order. */
export async function getReviewPeriods(
  academicYearId: string,
): Promise<ReviewPeriodRow[]> {
  const rows = await db
    .select()
    .from(reviewPeriods)
    .where(eq(reviewPeriods.academicYearId, academicYearId))
    .orderBy(asc(reviewPeriods.startDate), asc(reviewPeriods.name))
  return toSnake(rows)
}

/** A period runs forwards and sits inside its academic year. */
async function assertPeriodDates(
  tx: Tx,
  academicYearId: string,
  data: PeriodInput,
): Promise<void> {
  if (data.end_date < data.start_date)
    throw new DbError('The end date can’t be before the start date.')
  const [year] = await tx
    .select({
      code: academicYears.code,
      start: academicYears.startDate,
      end: academicYears.endDate,
    })
    .from(academicYears)
    .where(eq(academicYears.id, academicYearId))
  if (!year) throw new DbError('That academic year no longer exists.')
  if (data.start_date < year.start || data.end_date > year.end)
    throw new DbError(`A review period must fall within ${year.code}.`)
}

async function findPeriod(tx: Tx, id: string): Promise<ReviewPeriodRow> {
  const [row] = await tx
    .select()
    .from(reviewPeriods)
    .where(eq(reviewPeriods.id, id))
    .for('update')
  if (!row) throw new DbError('That review period no longer exists.')
  return toSnake(row)
}

export async function createReviewPeriod(
  data: PeriodInput & { academic_year_id: string; created_by: string },
): Promise<ReviewPeriodRow> {
  return db
    .transaction(async (tx) => {
      await assertPeriodDates(tx, data.academic_year_id, data)
      const [row] = await tx
        .insert(reviewPeriods)
        .values(toCamel(data))
        .returning()
      return toSnake(row!)
    })
    .catch(rethrowDuplicateName('review period', data.name))
}

export async function updateReviewPeriod(
  id: string,
  data: PeriodInput & { updated_by: string },
): Promise<Change<ReviewPeriodRow>> {
  return db
    .transaction(async (tx) => {
      const before = await findPeriod(tx, id)
      await assertPeriodDates(tx, before.academic_year_id, data)
      const [after] = await tx
        .update(reviewPeriods)
        .set(toCamel(data))
        .where(eq(reviewPeriods.id, id))
        .returning()
      return { before, after: toSnake(after!) }
    })
    .catch(rethrowDuplicateName('review period', data.name))
}

/** Periods are only date shortcuts, so deleting one loses no entries. */
export async function deleteReviewPeriod(id: string): Promise<ReviewPeriodRow> {
  return db.transaction(async (tx) => {
    const before = await findPeriod(tx, id)
    await tx.delete(reviewPeriods).where(eq(reviewPeriods.id, id))
    return before
  })
}
