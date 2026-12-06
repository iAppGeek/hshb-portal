import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { logAuditEvent } from './audit-log'
import { awardPoints, updatePoint } from './behaviour-points'
import {
  getEntryHistory,
  getEntryMeta,
  getFeedRecorders,
  getProgressFeed,
} from './progress-feed'
import { recordGrade } from './skill-grades'
import { addNote } from './student-notes'
import { resetDatabase, SEED } from './test-db'

let pointId: string
let noteId: string

beforeAll(async () => {
  const [point] = await awardPoints({
    class_id: SEED.classes.alpha,
    student_ids: [SEED.students.bob],
    occurred_on: '2026-10-03',
    category_id: SEED.categories.offTask,
    note: 'Chatting',
    created_by: SEED.staff.teacher,
  })
  pointId = point.id
  await updatePoint(point.id, {
    occurred_on: '2026-10-03',
    category_id: SEED.categories.offTask,
    note: 'Chatting again',
    updated_by: SEED.staff.admin,
  })
  await recordGrade({
    class_id: SEED.classes.alpha,
    student_id: SEED.students.alice,
    skill_id: SEED.skills.reading,
    assessed_on: '2026-10-10',
    grade: 3,
    comment: 'Fluent',
    created_by: SEED.staff.headteacher,
  })
  const note = await addNote({
    class_id: SEED.classes.beta,
    student_id: SEED.students.carol,
    noted_on: '2026-10-10',
    kind: 'concern',
    body: 'Tired',
    created_by: SEED.staff.teacher2,
  })
  noteId = note.id
})

afterAll(resetDatabase)

describe('getProgressFeed', () => {
  it('lists every entry in one shape, newest lesson date first', async () => {
    const feed = await getProgressFeed()
    expect(feed.map((e) => [e.entity, e.date, e.title])).toEqual([
      // Same date: the later-entered one first.
      ['student_note', '2026-10-10', 'concern'],
      ['skill_grade', '2026-10-10', 'Reading'],
      ['behaviour_point', '2026-10-03', 'Off task'],
      ['skill_grade', '2026-09-19', 'Speaking'],
      ['behaviour_point', '2026-09-12', 'Effort'],
    ])
    expect(feed.find((e) => e.id === pointId)).toEqual({
      entity: 'behaviour_point',
      id: pointId,
      student_id: SEED.students.bob,
      student_first_name: 'Bob',
      student_last_name: 'Student',
      class_id: SEED.classes.alpha,
      class_name: 'Alpha',
      date: '2026-10-03',
      title: 'Off task',
      ref_id: SEED.categories.offTask,
      value: -1,
      max_value: null,
      scale: null,
      status: null,
      detail: 'Chatting again',
      created_by: SEED.staff.teacher,
      created_by_name: 'Tom Teacher',
      created_at: expect.any(String),
      updated_by: SEED.staff.admin,
      updated_by_name: 'Alice Admin',
      updated_at: expect.any(String),
    })
    const grade = feed.find((e) => e.entity === 'skill_grade')
    expect(grade).toMatchObject({
      value: 3,
      scale: 'expectations',
      detail: 'Fluent',
      updated_by: null,
      updated_by_name: null,
    })
  })

  it('filters by class, classes, student, dates, type and who recorded', async () => {
    const ids = async (
      filter: Parameters<typeof getProgressFeed>[0],
    ): Promise<string[]> => (await getProgressFeed(filter)).map((e) => e.title)

    expect(await ids({ classId: SEED.classes.beta })).toEqual(['concern'])
    expect(await ids({ classIds: [SEED.classes.beta] })).toEqual(['concern'])
    expect(await ids({ classIds: [] })).toEqual([])
    expect(await ids({ studentId: SEED.students.alice })).toEqual([
      'Reading',
      'Speaking',
      'Effort',
    ])
    expect(await ids({ from: '2026-10-01', to: '2026-10-05' })).toEqual([
      'Off task',
    ])
    expect(await ids({ types: ['skill_grade'] })).toEqual([
      'Reading',
      'Speaking',
    ])
    expect(await ids({ types: [] })).toEqual([])
    expect(await ids({ recordedBy: SEED.staff.teacher })).toEqual([
      'Off task',
      'Speaking',
      'Effort',
    ])
  })

  it('pages with limit and offset', async () => {
    const first = await getProgressFeed({ limit: 2 })
    const second = await getProgressFeed({ limit: 2, offset: 2 })
    expect(first.map((e) => e.title)).toEqual(['concern', 'Reading'])
    expect(second.map((e) => e.title)).toEqual(['Off task', 'Speaking'])
  })
})

describe('getEntryMeta', () => {
  it('reads who owns an entry and its lesson date', async () => {
    expect(await getEntryMeta('student_note', noteId)).toEqual({
      entity: 'student_note',
      id: noteId,
      student_id: SEED.students.carol,
      class_id: SEED.classes.beta,
      date: '2026-10-10',
      created_by: SEED.staff.teacher2,
      created_at: expect.any(String),
    })
    expect(await getEntryMeta('skill_grade', noteId)).toBeNull()
  })
})

describe('getEntryHistory', () => {
  it('lists an entry’s audit rows newest first, with who', async () => {
    logAuditEvent({
      staffId: SEED.staff.teacher,
      action: 'create',
      entity: 'behaviour_point',
      entityId: pointId,
      details: { note: 'Chatting' },
    })
    await new Promise((resolve) => setTimeout(resolve, 50))
    logAuditEvent({
      staffId: SEED.staff.admin,
      action: 'update',
      entity: 'behaviour_point',
      entityId: pointId,
      details: { note: { from: 'Chatting', to: 'Chatting again' } },
    })
    await new Promise((resolve) => setTimeout(resolve, 100))

    const history = await getEntryHistory('behaviour_point', pointId)
    expect(history.map((h) => [h.action, h.staff_name, h.details])).toEqual([
      [
        'update',
        'Alice Admin',
        { note: { from: 'Chatting', to: 'Chatting again' } },
      ],
      ['create', 'Tom Teacher', { note: 'Chatting' }],
    ])
    expect(await getEntryHistory('skill_grade', pointId)).toEqual([])
  })
})

describe('getFeedRecorders', () => {
  it('lists who recorded anything in a class, or anywhere', async () => {
    expect(
      (await getFeedRecorders(SEED.classes.alpha)).map((s) => s.first_name),
      // The admin only changed an entry, so isn't listed.
    ).toEqual(['Helen', 'Tom'])
    expect(
      (await getFeedRecorders(SEED.classes.beta)).map((s) => s.first_name),
    ).toEqual(['Sarah'])
    expect((await getFeedRecorders()).map((s) => s.first_name)).toEqual([
      'Helen',
      'Sarah',
      'Tom',
    ])
  })
})
