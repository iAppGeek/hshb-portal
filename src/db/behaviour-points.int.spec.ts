import { afterAll, describe, expect, it } from 'vitest'

import { addDays } from '@/lib/compliance'
import { todayInSchoolTz } from '@/lib/datetime'
import { asDbError } from '@/lib/db-error'

import {
  awardPoints,
  deletePoint,
  deletePoints,
  getPointById,
  getPointTotalsForDate,
  getStudentPointSummary,
  updatePoint,
} from './behaviour-points'
import { db } from './client'
import { setBehaviourCategoryActive } from './progress-settings'
import { behaviourPoints } from './schema'
import { resetDatabase, SEED } from './test-db'

afterAll(resetDatabase)

const AWARD = {
  class_id: SEED.classes.alpha,
  student_ids: [SEED.students.alice, SEED.students.bob],
  occurred_on: '2026-10-03',
  category_id: SEED.categories.kindness,
  note: null,
  created_by: SEED.staff.teacher,
}

describe('awardPoints', () => {
  it('gives each student one point with the category’s sign', async () => {
    const rows = await awardPoints(AWARD)
    expect(rows).toHaveLength(2)
    expect(rows.map((r) => r.student_id).sort()).toEqual(
      [SEED.students.alice, SEED.students.bob].sort(),
    )
    expect(rows[0]).toMatchObject({
      class_id: SEED.classes.alpha,
      value: 1,
      source: 'portal',
      created_by: SEED.staff.teacher,
      updated_by: null,
    })

    const [negative] = await awardPoints({
      ...AWARD,
      student_ids: [SEED.students.bob],
      category_id: SEED.categories.offTask,
      note: 'Phone out',
    })
    expect(negative).toMatchObject({ value: -1, note: 'Phone out' })
  })

  it('adds a student only once however often they are listed', async () => {
    const rows = await awardPoints({
      ...AWARD,
      occurred_on: '2026-10-10',
      student_ids: [SEED.students.alice, SEED.students.alice],
    })
    expect(rows).toHaveLength(1)
  })

  it('writes nothing when one student was not in the class', async () => {
    const err = await awardPoints({
      ...AWARD,
      occurred_on: '2026-10-17',
      student_ids: [SEED.students.alice, SEED.students.carol],
    }).catch((e: unknown) => e)
    expect((err as Error).message).toBe(
      "Carol Student wasn't in Alpha on 17 Oct 2026.",
    )
    expect(
      await getPointTotalsForDate(SEED.classes.alpha, '2026-10-17'),
    ).toEqual([])
  })

  it('rejects future dates, archived categories and unknown classes', async () => {
    await expect(
      awardPoints({ ...AWARD, occurred_on: addDays(todayInSchoolTz(), 1) }),
    ).rejects.toThrow("Choose a date in 2026-27 that isn't in the future.")

    await setBehaviourCategoryActive(
      SEED.categories.effort,
      false,
      SEED.staff.admin,
    )
    await expect(
      awardPoints({ ...AWARD, category_id: SEED.categories.effort }),
    ).rejects.toThrow('That category is no longer in use. Choose another.')
    await setBehaviourCategoryActive(
      SEED.categories.effort,
      true,
      SEED.staff.admin,
    )

    await expect(
      awardPoints({
        ...AWARD,
        class_id: '10000000-0000-0000-0000-0000000000ff',
      }),
    ).rejects.toThrow('That class no longer exists.')
  })

  it('has the database refuse a portal point other than ±1', async () => {
    const err = await db
      .insert(behaviourPoints)
      .values({
        studentId: SEED.students.alice,
        classId: SEED.classes.alpha,
        occurredOn: '2026-10-03',
        categoryId: SEED.categories.effort,
        value: 2,
        createdBy: SEED.staff.admin,
      })
      .catch((e: unknown) => e)
    expect(asDbError(err)?.code).toBe('23514')
  })
})

describe('getPointTotalsForDate', () => {
  it('sums positive and negative points per student for the day', async () => {
    const totals = await getPointTotalsForDate(SEED.classes.alpha, '2026-10-03')
    expect(
      totals.sort((a, b) => a.student_id.localeCompare(b.student_id)),
    ).toEqual([
      { student_id: SEED.students.alice, positive: 1, negative: 0 },
      { student_id: SEED.students.bob, positive: 1, negative: 1 },
    ])
  })
})

describe('updatePoint and deletePoint', () => {
  it('returns the row before and after, resigning a new category', async () => {
    const [point] = await awardPoints({
      ...AWARD,
      student_ids: [SEED.students.alice],
      occurred_on: '2026-11-07',
    })
    const { before, after } = await updatePoint(point.id, {
      occurred_on: '2026-11-14',
      category_id: SEED.categories.offTask,
      note: 'Changed',
      updated_by: SEED.staff.admin,
    })
    expect(before).toEqual(point)
    expect(after).toMatchObject({
      occurred_on: '2026-11-14',
      category_id: SEED.categories.offTask,
      value: -1,
      note: 'Changed',
      created_by: SEED.staff.teacher,
      updated_by: SEED.staff.admin,
    })
    expect(new Date(after.updated_at) >= new Date(before.updated_at)).toBe(true)

    expect(await deletePoint(point.id)).toEqual(after)
    expect(await getPointById(point.id)).toBeNull()
    await expect(deletePoint(point.id)).rejects.toThrow(
      'That point no longer exists.',
    )
  })

  it('checks a moved date against the student’s enrolment', async () => {
    await expect(
      updatePoint(SEED.point, {
        occurred_on: '2026-08-15',
        category_id: SEED.categories.effort,
        note: null,
        updated_by: SEED.staff.admin,
      }),
    ).rejects.toThrow("Choose a date in 2026-27 that isn't in the future.")
  })
})

describe('deletePoints', () => {
  it('deletes all the points or none', async () => {
    const rows = await awardPoints({ ...AWARD, occurred_on: '2026-11-21' })
    const ids = rows.map((r) => r.id)
    await expect(
      deletePoints([...ids, 'a2000000-0000-0000-0000-0000000000ff']),
    ).rejects.toThrow('That point no longer exists.')
    expect(await getPointById(ids[0])).not.toBeNull()
    expect((await deletePoints(ids)).map((r) => r.id).sort()).toEqual(
      [...ids].sort(),
    )
    expect(await getPointById(ids[0])).toBeNull()
  })
})

describe('getStudentPointSummary', () => {
  it('counts a student’s points per category in the range', async () => {
    const summary = await getStudentPointSummary(
      SEED.students.bob,
      '2026-10-01',
      '2026-10-31',
    )
    expect(summary).toEqual([
      {
        category_id: SEED.categories.kindness,
        name: 'Kindness',
        kind: 'positive',
        count: 1,
      },
      {
        category_id: SEED.categories.offTask,
        name: 'Off task',
        kind: 'negative',
        count: 1,
      },
    ])
    expect(
      await getStudentPointSummary(
        SEED.students.bob,
        '2027-01-01',
        '2027-01-31',
      ),
    ).toEqual([])
  })
})
