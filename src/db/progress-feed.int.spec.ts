import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { todayInSchoolTz } from '@/lib/datetime'

import { logAuditEvent } from './audit-log'
import { awardPoints, updatePoint } from './behaviour-points'
import {
  getEntryHistory,
  getEntryMeta,
  getFeedRecorders,
  getProgressChanges,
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

describe('getProgressChanges', () => {
  const CHANGE = '99000000-0000-4000-8000-000000000001'
  const SETTING = '99000000-0000-4000-8000-000000000002'
  const OTHER = '99000000-0000-4000-8000-000000000003'

  beforeAll(async () => {
    logAuditEvent({
      staffId: SEED.staff.teacher,
      action: 'update',
      entity: 'behaviour_point',
      entityId: CHANGE,
      details: {
        student_id: SEED.students.alice,
        class_id: SEED.classes.alpha,
        changes: { note: { from: 'a', to: 'b' } },
      },
    })
    await new Promise((resolve) => setTimeout(resolve, 30))
    logAuditEvent({
      staffId: SEED.staff.admin,
      action: 'create',
      entity: 'behaviour_category',
      entityId: SETTING,
      details: { name: 'Teamwork' },
    })
    await new Promise((resolve) => setTimeout(resolve, 30))
    logAuditEvent({
      staffId: SEED.staff.teacher2,
      action: 'delete',
      entity: 'student_note',
      entityId: CHANGE,
      details: {
        student_id: SEED.students.carol,
        class_id: SEED.classes.beta,
        body: 'Gone',
      },
    })
    // Not a progress table, so never in the log.
    logAuditEvent({
      staffId: SEED.staff.admin,
      action: 'update',
      entity: 'student',
      entityId: OTHER,
      details: { student_id: SEED.students.alice },
    })
    await new Promise((resolve) => setTimeout(resolve, 150))
  })

  it('reads progress audit rows newest first, with who, student and class', async () => {
    const rows = await getProgressChanges({ limit: 3 })
    expect(rows.map((r) => [r.entity, r.action, r.staff_name])).toEqual([
      ['student_note', 'delete', 'Sarah Teacher'],
      ['behaviour_category', 'create', 'Alice Admin'],
      ['behaviour_point', 'update', 'Tom Teacher'],
    ])
    expect(rows[0]).toMatchObject({
      student_name: 'Carol Student',
      class_name: 'Beta',
      student_id: SEED.students.carol,
      class_id: SEED.classes.beta,
      entity_id: CHANGE,
    })
    expect(rows[1]).toMatchObject({ student_name: null, class_name: null })
    const all = await getProgressChanges({ limit: 100 })
    expect(all.some((r) => r.entity === 'student')).toBe(false)
  })

  it('filters by staff, class, student, type and action', async () => {
    const entities = async (
      filter: Parameters<typeof getProgressChanges>[0],
    ): Promise<string[]> =>
      (await getProgressChanges({ ...filter, limit: 100 }))
        .filter((r) => [CHANGE, SETTING].includes(r.entity_id ?? ''))
        .map((r) => r.entity)

    expect(await entities({ staffId: SEED.staff.admin })).toEqual([
      'behaviour_category',
    ])
    expect(await entities({ classId: SEED.classes.alpha })).toEqual([
      'behaviour_point',
    ])
    expect(await entities({ studentId: SEED.students.carol })).toEqual([
      'student_note',
    ])
    expect(await entities({ entity: 'behaviour_category' })).toEqual([
      'behaviour_category',
    ])
    expect(await entities({ action: 'delete' })).toEqual(['student_note'])
    expect(await entities({ entity: 'student' })).toEqual([])
    // A non-progress entity never reaches the log, even when asked for.
    expect(await getProgressChanges({ entity: 'student', limit: 100 })).toEqual(
      [],
    )
  })

  it('finds a homework mark by its class when the audit row carries it', async () => {
    const MARK = '99000000-0000-4000-8000-000000000010'
    logAuditEvent({
      staffId: SEED.staff.teacher,
      action: 'create',
      entity: 'homework_record',
      entityId: MARK,
      details: {
        student_id: SEED.students.alice,
        class_id: SEED.classes.alpha,
        status: 'late',
      },
    })
    await new Promise((resolve) => setTimeout(resolve, 100))
    const alpha = await getProgressChanges({
      classId: SEED.classes.alpha,
      entity: 'homework_record',
    })
    expect(alpha.map((r) => r.entity_id)).toContain(MARK)
    expect(alpha.find((r) => r.entity_id === MARK)).toMatchObject({
      class_name: 'Alpha',
      student_name: 'Alice Student',
    })
    const beta = await getProgressChanges({ classId: SEED.classes.beta })
    expect(beta.map((r) => r.entity_id)).not.toContain(MARK)
  })

  it('filters by school-day dates and pages', async () => {
    const today = todayInSchoolTz()
    const inRange = await getProgressChanges({
      from: today,
      to: today,
      entity: 'behaviour_category',
    })
    expect(inRange.map((r) => r.entity_id)).toContain(SETTING)
    expect(
      await getProgressChanges({ from: '2000-01-01', to: '2000-01-02' }),
    ).toEqual([])
    expect(await getProgressChanges({ from: '2999-01-01' })).toEqual([])
    const first = await getProgressChanges({ limit: 1 })
    const second = await getProgressChanges({ limit: 1, offset: 1 })
    expect(first[0].id).not.toBe(second[0].id)
  })
})
