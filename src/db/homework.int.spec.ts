import { afterAll, describe, expect, it } from 'vitest'

import { addDays } from '@/lib/compliance'
import { todayInSchoolTz } from '@/lib/datetime'

import {
  deleteHomework,
  getHomeworkById,
  getHomeworkDue,
  getHomeworkForClass,
  getHomeworkSheet,
  saveHomeworkMarks,
  setHomework,
  updateHomework,
} from './homework'
import { resetDatabase, SEED } from './test-db'

afterAll(resetDatabase)

const HW = {
  class_id: SEED.classes.alpha,
  set_on: '2026-10-03',
  due_on: '2026-10-10',
  title: 'Spelling p.12',
  description: null,
  created_by: SEED.staff.teacher,
}

describe('setting homework', () => {
  it('sets, updates and finds homework due on a day', async () => {
    const hw = await setHomework(HW)
    expect(hw).toMatchObject({
      title: 'Spelling p.12',
      created_by: SEED.staff.teacher,
    })
    const { before, after } = await updateHomework(hw.id, {
      ...HW,
      title: 'Spelling p.13',
      updated_by: SEED.staff.admin,
    })
    expect(before.title).toBe('Spelling p.12')
    expect(after).toMatchObject({
      title: 'Spelling p.13',
      updated_by: SEED.staff.admin,
    })
    expect(
      (await getHomeworkDue(SEED.classes.alpha, '2026-10-10')).map((h) => h.id),
    ).toEqual([hw.id])
    expect(await getHomeworkDue(SEED.classes.beta, '2026-10-10')).toEqual([])
  })

  it('lets it fall due in the future but not be set there', async () => {
    const today = todayInSchoolTz()
    await expect(
      setHomework({ ...HW, set_on: today, due_on: addDays(today, 7) }),
    ).resolves.toMatchObject({ set_on: today })
    await expect(
      setHomework({
        ...HW,
        set_on: addDays(today, 1),
        due_on: addDays(today, 7),
      }),
    ).rejects.toThrow("Choose a set date in 2026-27 that isn't in the future.")
    await expect(setHomework({ ...HW, due_on: '2026-10-01' })).rejects.toThrow(
      'The due date can’t be before the set date.',
    )
    await expect(setHomework({ ...HW, due_on: '2027-09-10' })).rejects.toThrow(
      'The due date must be by the end of 2026-27',
    )
  })
})

describe('marking homework', () => {
  it('lists the class on the sheet, and reports only real changes', async () => {
    const hw = await setHomework({ ...HW, title: 'Reading log' })
    const sheet = await getHomeworkSheet(hw.id)
    expect(sheet?.students.map((s) => [s.first_name, s.record])).toEqual([
      ['Alice', null],
      ['Bob', null],
    ])

    const first = await saveHomeworkMarks(
      hw.id,
      [
        { student_id: SEED.students.alice, status: 'completed', note: null },
        {
          student_id: SEED.students.bob,
          status: 'not_completed',
          note: 'Forgot',
        },
      ],
      SEED.staff.teacher,
    )
    expect(first.created).toHaveLength(2)
    expect(first.updated).toEqual([])

    // The same sheet again changes nothing.
    const again = await saveHomeworkMarks(
      hw.id,
      [
        { student_id: SEED.students.alice, status: 'completed', note: null },
        {
          student_id: SEED.students.bob,
          status: 'not_completed',
          note: 'Forgot',
        },
      ],
      SEED.staff.teacher,
    )
    expect(again).toEqual({ created: [], updated: [], deleted: [] })

    const changed = await saveHomeworkMarks(
      hw.id,
      [
        { student_id: SEED.students.alice, status: null, note: null },
        { student_id: SEED.students.bob, status: 'late', note: 'Forgot' },
      ],
      SEED.staff.admin,
    )
    expect(changed.deleted.map((r) => r.student_id)).toEqual([
      SEED.students.alice,
    ])
    expect(changed.updated).toHaveLength(1)
    expect(changed.updated[0].before.status).toBe('not_completed')
    expect(changed.updated[0].after).toMatchObject({
      status: 'late',
      updated_by: SEED.staff.admin,
    })
  })

  it('refuses a student who was not in the class', async () => {
    const hw = await setHomework({ ...HW, title: 'Poem' })
    await expect(
      saveHomeworkMarks(
        hw.id,
        [{ student_id: SEED.students.carol, status: 'completed', note: null }],
        SEED.staff.teacher,
      ),
    ).rejects.toThrow('A student on this sheet wasn’t in the class.')
  })

  it('counts x of y done, leaving out Not assigned', async () => {
    const hw = await setHomework({
      ...HW,
      title: 'Counted',
      due_on: '2026-10-17',
    })
    await saveHomeworkMarks(
      hw.id,
      [
        { student_id: SEED.students.alice, status: 'late', note: null },
        { student_id: SEED.students.bob, status: 'not_assigned', note: null },
      ],
      SEED.staff.teacher,
    )
    const listed = (await getHomeworkForClass(SEED.classes.alpha)).find(
      (h) => h.id === hw.id,
    )
    expect(listed).toMatchObject({ done: 1, marked: 2, expected: 1 })
  })

  it('deletes homework with its marks', async () => {
    const hw = await setHomework({ ...HW, title: 'Gone' })
    await saveHomeworkMarks(
      hw.id,
      [{ student_id: SEED.students.alice, status: 'completed', note: null }],
      SEED.staff.teacher,
    )
    const removed = await deleteHomework(hw.id)
    expect(removed.homework.id).toBe(hw.id)
    expect(removed.records).toHaveLength(1)
    expect(await getHomeworkById(hw.id)).toBeNull()
    expect(await getHomeworkSheet(hw.id)).toBeNull()
  })
})
