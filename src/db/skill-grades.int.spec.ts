import { eq } from 'drizzle-orm'
import { afterAll, describe, expect, it } from 'vitest'

import { asDbError } from '@/lib/db-error'

import { db } from './client'
import { classes, skillGrades } from './schema'
import {
  deleteGrade,
  getGradeById,
  getLatestGrades,
  recordGrade,
  updateGrade,
} from './skill-grades'
import { resetDatabase, SEED } from './test-db'

afterAll(resetDatabase)

const GRADE = {
  class_id: SEED.classes.alpha,
  student_id: SEED.students.alice,
  skill_id: SEED.skills.speaking,
  assessed_on: '2026-10-24',
  grade: 3,
  comment: null,
  created_by: SEED.staff.teacher,
}

describe('recordGrade', () => {
  it('records on the class scale, keeping the scale on the row', async () => {
    const row = await recordGrade(GRADE)
    expect(row).toMatchObject({
      scale: 'expectations',
      grade: 3,
      created_by: SEED.staff.teacher,
      updated_by: null,
    })
  })

  it('uses the class scale for attainment and expectations for effort', async () => {
    await db
      .update(classes)
      .set({ gradingScale: 'gcse' })
      .where(eq(classes.id, SEED.classes.alpha))
    const attainment = await recordGrade({
      ...GRADE,
      skill_id: SEED.skills.reading,
      grade: 7,
    })
    expect(attainment).toMatchObject({ scale: 'gcse', grade: 7 })
    const effort = await recordGrade({
      ...GRADE,
      skill_id: SEED.skills.effort,
      grade: 3,
    })
    expect(effort.scale).toBe('expectations')
    await expect(
      recordGrade({ ...GRADE, skill_id: SEED.skills.effort, grade: 7 }),
    ).rejects.toThrow("7 isn't a grade on this skill's scale.")
    await db
      .update(classes)
      .set({ gradingScale: 'expectations' })
      .where(eq(classes.id, SEED.classes.alpha))
  })

  it('rejects a grade off the scale, and a student not in the class', async () => {
    await expect(recordGrade({ ...GRADE, grade: 4 })).rejects.toThrow(
      "4 isn't a grade on this skill's scale.",
    )
    await expect(
      recordGrade({ ...GRADE, student_id: SEED.students.carol }),
    ).rejects.toThrow("Carol Student wasn't in Alpha on 24 Oct 2026.")
  })

  it('has the database refuse a grade off its scale', async () => {
    const err = await db
      .insert(skillGrades)
      .values({
        studentId: SEED.students.alice,
        classId: SEED.classes.alpha,
        skillId: SEED.skills.speaking,
        assessedOn: '2026-10-24',
        scale: 'a_level',
        grade: 7,
        createdBy: SEED.staff.admin,
      })
      .catch((e: unknown) => e)
    expect(asDbError(err)?.code).toBe('23514')
  })
})

describe('updateGrade and deleteGrade', () => {
  it('updates on the row’s own scale and returns before and after', async () => {
    const created = await recordGrade({ ...GRADE, assessed_on: '2026-11-07' })
    const { before, after } = await updateGrade(created.id, {
      assessed_on: '2026-11-14',
      grade: 1,
      comment: 'Quieter this week',
      updated_by: SEED.staff.headteacher,
    })
    expect(before).toEqual(created)
    expect(after).toMatchObject({
      assessed_on: '2026-11-14',
      grade: 1,
      comment: 'Quieter this week',
      updated_by: SEED.staff.headteacher,
    })
    await expect(
      updateGrade(created.id, {
        assessed_on: '2026-11-14',
        grade: 9,
        comment: null,
        updated_by: SEED.staff.admin,
      }),
    ).rejects.toThrow("9 isn't a grade on this skill's scale.")
    expect(await deleteGrade(created.id)).toEqual(after)
    expect(await getGradeById(created.id)).toBeNull()
  })
})

describe('getLatestGrades', () => {
  it('gives the latest grade per skill with the previous one and the trend', async () => {
    const latest = await getLatestGrades(
      SEED.students.alice,
      '2026-09-01',
      '2027-08-31',
    )
    const speaking = latest.find((g) => g.skill_id === SEED.skills.speaking)
    // Seeded 2 on 19 Sept, then 3 on 24 Oct (the update above was deleted).
    expect(speaking).toMatchObject({
      skill_name: 'Speaking',
      skill_kind: 'attainment',
      scale: 'expectations',
      grade: 3,
      label: 'Exceeds expectations',
      assessed_on: '2026-10-24',
      previous: 2,
      history: [2, 3],
    })
    const reading = latest.find((g) => g.skill_id === SEED.skills.reading)
    expect(reading).toMatchObject({
      scale: 'gcse',
      grade: 7,
      previous: null,
      history: [7],
    })
    expect(latest.map((g) => g.skill_name)).toEqual([
      'Speaking',
      'Reading',
      'Effort',
    ])
  })

  it('leaves out grades outside the range', async () => {
    const early = await getLatestGrades(
      SEED.students.alice,
      '2026-09-01',
      '2026-09-30',
    )
    expect(early).toHaveLength(1)
    expect(early[0]).toMatchObject({ grade: 2, previous: null, history: [2] })
  })
})
