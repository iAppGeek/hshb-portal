import { afterAll, describe, expect, it } from 'vitest'

import { todayInSchoolTz } from '@/lib/datetime'

import {
  addTarget,
  deleteTarget,
  getOpenTargets,
  getTargetById,
  setTargetStatus,
  updateTarget,
} from './student-targets'
import { resetDatabase, SEED } from './test-db'

afterAll(resetDatabase)

const TARGET = {
  class_id: SEED.classes.alpha,
  student_id: SEED.students.alice,
  set_on: '2026-10-03',
  body: 'Read aloud each lesson',
  created_by: SEED.staff.teacher,
}

describe('student targets', () => {
  it('adds an open target and closes it today', async () => {
    const target = await addTarget(TARGET)
    expect(target).toMatchObject({ status: 'open', closed_on: null })
    expect(
      (await getOpenTargets(SEED.students.alice)).map((t) => t.id),
    ).toEqual([target.id])

    const { before, after } = await setTargetStatus(
      target.id,
      'achieved',
      SEED.staff.admin,
    )
    expect(before.status).toBe('open')
    expect(after).toMatchObject({
      status: 'achieved',
      closed_on: todayInSchoolTz(),
      updated_by: SEED.staff.admin,
    })
    expect(await getOpenTargets(SEED.students.alice)).toEqual([])

    const reopened = await setTargetStatus(
      target.id,
      'open',
      SEED.staff.teacher,
    )
    expect(reopened.after).toMatchObject({ status: 'open', closed_on: null })
  })

  it('updates the wording and date, and deletes', async () => {
    const target = await addTarget({ ...TARGET, body: 'Old' })
    const { after } = await updateTarget(target.id, {
      set_on: '2026-10-10',
      body: 'New',
      updated_by: SEED.staff.teacher,
    })
    expect(after).toMatchObject({ set_on: '2026-10-10', body: 'New' })
    expect(await deleteTarget(target.id)).toEqual(after)
    expect(await getTargetById(target.id)).toBeNull()
  })

  it('checks the student was in the class that day', async () => {
    await expect(
      addTarget({ ...TARGET, student_id: SEED.students.carol }),
    ).rejects.toThrow("Carol Student wasn't in Alpha on 3 Oct 2026.")
  })
})
