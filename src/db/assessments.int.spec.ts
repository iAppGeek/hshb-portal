import { afterAll, describe, expect, it } from 'vitest'

import { asDbError } from '@/lib/db-error'

import {
  createAssessment,
  deleteAssessment,
  getAssessmentSheet,
  getAssessmentsForClass,
  saveAssessmentResults,
  updateAssessment,
} from './assessments'
import { db } from './client'
import { assessmentResults } from './schema'
import { resetDatabase, SEED } from './test-db'

afterAll(resetDatabase)

const TEST = {
  class_id: SEED.classes.alpha,
  held_on: '2026-10-03',
  title: 'Unit 1',
  kind: 'class_test' as const,
  max_mark: 20,
  created_by: SEED.staff.teacher,
}

describe('tests and their marks', () => {
  it('saves marks, reports only real changes, and averages in SQL', async () => {
    const test = await createAssessment(TEST)
    expect(
      (await getAssessmentSheet(test.id))?.students.map((s) => s.first_name),
    ).toEqual(['Alice', 'Bob'])

    const first = await saveAssessmentResults(
      test.id,
      [
        {
          student_id: SEED.students.alice,
          mark: 18,
          absent: false,
          comment: null,
        },
        {
          student_id: SEED.students.bob,
          mark: 13.5,
          absent: false,
          comment: 'Rushed',
        },
      ],
      SEED.staff.teacher,
    )
    expect(first.created.map((r) => r.mark).sort()).toEqual([13.5, 18])

    const listed = (await getAssessmentsForClass(SEED.classes.alpha)).find(
      (a) => a.id === test.id,
    )
    // (18 + 13.5) / 2 = 15.75 of 20 → 79%
    expect(listed).toMatchObject({ marked: 2, absent: 0, average_percent: 79 })

    const second = await saveAssessmentResults(
      test.id,
      [
        {
          student_id: SEED.students.alice,
          mark: 18,
          absent: false,
          comment: null,
        },
        {
          student_id: SEED.students.bob,
          mark: null,
          absent: true,
          comment: null,
        },
      ],
      SEED.staff.admin,
    )
    expect(second.created).toEqual([])
    expect(second.updated).toHaveLength(1)
    expect(second.updated[0].after).toMatchObject({ absent: true, mark: null })

    const cleared = await saveAssessmentResults(
      test.id,
      [
        {
          student_id: SEED.students.bob,
          mark: null,
          absent: false,
          comment: null,
        },
      ],
      SEED.staff.admin,
    )
    expect(cleared.deleted).toHaveLength(1)
  })

  it('rejects marks off the scale and a future test date', async () => {
    const test = await createAssessment({ ...TEST, title: 'Unit 2' })
    await expect(
      saveAssessmentResults(
        test.id,
        [
          {
            student_id: SEED.students.alice,
            mark: 21,
            absent: false,
            comment: null,
          },
        ],
        SEED.staff.teacher,
      ),
    ).rejects.toThrow('Marks must be between 0 and 20.')
    await expect(
      saveAssessmentResults(
        test.id,
        [
          {
            student_id: SEED.students.alice,
            mark: 5,
            absent: true,
            comment: null,
          },
        ],
        SEED.staff.teacher,
      ),
    ).rejects.toThrow('An absent student can’t have a mark.')
    await expect(
      saveAssessmentResults(
        test.id,
        [
          {
            student_id: SEED.students.carol,
            mark: 5,
            absent: false,
            comment: null,
          },
        ],
        SEED.staff.teacher,
      ),
    ).rejects.toThrow('A student on this sheet wasn’t in the class.')
    await expect(
      createAssessment({ ...TEST, held_on: '2027-06-01' }),
    ).rejects.toThrow("Choose a date in 2026-27 that isn't in the future.")
  })

  it("won't lower the maximum below a mark given", async () => {
    const test = await createAssessment({ ...TEST, title: 'Unit 3' })
    await saveAssessmentResults(
      test.id,
      [
        {
          student_id: SEED.students.alice,
          mark: 15,
          absent: false,
          comment: null,
        },
      ],
      SEED.staff.teacher,
    )
    await expect(
      updateAssessment(test.id, {
        ...TEST,
        max_mark: 10,
        updated_by: SEED.staff.admin,
      }),
    ).rejects.toThrow(
      "A student already has 15, so the maximum mark can't be less than that.",
    )
    const { after } = await updateAssessment(test.id, {
      ...TEST,
      title: 'Unit 3b',
      max_mark: 30,
      updated_by: SEED.staff.admin,
    })
    expect(after).toMatchObject({ title: 'Unit 3b', max_mark: 30 })

    const removed = await deleteAssessment(test.id)
    expect(removed.results).toHaveLength(1)
  })

  it('has the database refuse a mark with absent', async () => {
    const test = await createAssessment({ ...TEST, title: 'Unit 4' })
    const err = await db
      .insert(assessmentResults)
      .values({
        assessmentId: test.id,
        studentId: SEED.students.alice,
        mark: 4,
        absent: true,
        createdBy: SEED.staff.admin,
      })
      .catch((e: unknown) => e)
    expect(asDbError(err)?.code).toBe('23514')
  })
})
