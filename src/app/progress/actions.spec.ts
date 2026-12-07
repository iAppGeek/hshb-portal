import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { getActor, type Actor } from '@/auth/require'
import {
  addNote,
  addTarget,
  awardPoints,
  getTargetById,
  setTargetStatus,
  deleteGrade,
  deletePoints,
  getCurrentAcademicYear,
  getEntryHistory,
  getEntryMeta,
  getProgressClass,
  getStudentInClass,
  logAuditEvent,
  recordGrade,
  updatePoint,
  type PointRow,
  type ProgressClass,
} from '@/db'

import {
  addNoteAction,
  addTargetAction,
  awardPointsAction,
  setTargetStatusAction,
  deleteEntryAction,
  getEntryHistoryAction,
  recordGradeAction,
  undoEntriesAction,
  updatePointAction,
} from './actions'

vi.mock('@/auth/require', () => ({ getActor: vi.fn() }))
vi.mock('@/db', () => ({
  addNote: vi.fn(),
  addTarget: vi.fn(),
  deleteTarget: vi.fn(),
  getTargetById: vi.fn(),
  setTargetStatus: vi.fn(),
  updateTarget: vi.fn(),
  awardPoints: vi.fn(),
  deleteGrade: vi.fn(),
  deleteNote: vi.fn(),
  deletePoint: vi.fn(),
  deletePoints: vi.fn(),
  getCurrentAcademicYear: vi.fn(),
  getEntryHistory: vi.fn(),
  getEntryMeta: vi.fn(),
  getProgressClass: vi.fn(),
  getStudentInClass: vi.fn(),
  recordGrade: vi.fn(),
  updateGrade: vi.fn(),
  updateNote: vi.fn(),
  updatePoint: vi.fn(),
  logAuditEvent: vi.fn(),
}))

const ME = '00000000-0000-4000-8000-000000000001'
const OTHER = '00000000-0000-4000-8000-000000000002'
const CLASS_ID = '00000000-0000-4000-8000-000000000010'
const STUDENT = '00000000-0000-4000-8000-000000000020'
const STUDENT_2 = '00000000-0000-4000-8000-000000000021'
const CATEGORY = '00000000-0000-4000-8000-000000000030'
const SKILL = '00000000-0000-4000-8000-000000000031'
const POINT_ID = '00000000-0000-4000-8000-000000000040'
const POINT_ID_2 = '00000000-0000-4000-8000-000000000041'
const YEAR = '00000000-0000-4000-8000-000000000050'
const NOW = new Date('2026-12-05T10:02:00Z')

function actorAs(role: Actor['role'], staffId = ME): Actor {
  return { staffId, role, name: null, email: '' }
}

const CLASS: ProgressClass = {
  id: CLASS_ID,
  name: 'Alpha',
  year_group: 'Year 1',
  teacher_id: ME,
  active: true,
  academic_year_id: YEAR,
  grading_scale: 'expectations',
  year: { code: '2026-27', start_date: '2026-09-01', end_date: '2027-08-31' },
}

function point(overrides: Partial<PointRow> = {}): PointRow {
  return {
    id: POINT_ID,
    student_id: STUDENT,
    class_id: CLASS_ID,
    occurred_on: '2026-12-05',
    category_id: CATEGORY,
    value: 1,
    note: null,
    source: 'portal',
    created_by: ME,
    updated_by: null,
    created_at: '2026-12-05T10:00:00.000Z',
    updated_at: '2026-12-05T10:00:00.000Z',
    ...overrides,
  }
}

function form(fields: Record<string, string | string[]>): FormData {
  const fd = new FormData()
  for (const [k, v] of Object.entries(fields)) {
    if (Array.isArray(v)) v.forEach((x) => fd.append(k, x))
    else fd.set(k, v)
  }
  return fd
}

const AWARD = {
  class_id: CLASS_ID,
  student_ids: [STUDENT, STUDENT_2],
  occurred_on: '2026-12-05',
  category_id: CATEGORY,
  note: '',
}

beforeEach(() => {
  vi.clearAllMocks()
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(NOW)
  vi.mocked(getActor).mockResolvedValue(actorAs('teacher'))
  vi.mocked(getCurrentAcademicYear).mockResolvedValue({ id: YEAR } as never)
  vi.mocked(getProgressClass).mockResolvedValue(CLASS)
})

afterEach(() => {
  vi.useRealTimers()
})

describe('awardPointsAction', () => {
  it('refuses the secretary', async () => {
    vi.mocked(getActor).mockResolvedValue(actorAs('secretary'))
    expect(await awardPointsAction(form(AWARD))).toEqual({
      error: 'Not authorised',
    })
    expect(awardPoints).not.toHaveBeenCalled()
  })

  it("refuses a teacher in another teacher's class, whatever the id says", async () => {
    vi.mocked(getProgressClass).mockResolvedValue({
      ...CLASS,
      teacher_id: OTHER,
    })
    expect(await awardPointsAction(form(AWARD))).toEqual({
      error: 'You can’t record progress for this class.',
    })
    expect(awardPoints).not.toHaveBeenCalled()
  })

  it('refuses a teacher once their class has closed', async () => {
    vi.mocked(getProgressClass).mockResolvedValue({ ...CLASS, active: false })
    expect(await awardPointsAction(form(AWARD))).toEqual({
      error: 'You can’t record progress for this class.',
    })
  })

  it('awards every selected student and audits one entry per point', async () => {
    const rows = [point(), point({ id: POINT_ID_2, student_id: STUDENT_2 })]
    vi.mocked(awardPoints).mockResolvedValue(rows)

    const result = await awardPointsAction(form(AWARD))

    expect(result).toEqual({ data: rows })
    expect(awardPoints).toHaveBeenCalledWith({
      class_id: CLASS_ID,
      student_ids: [STUDENT, STUDENT_2],
      occurred_on: '2026-12-05',
      category_id: CATEGORY,
      note: null,
      created_by: ME,
    })
    expect(vi.mocked(logAuditEvent).mock.calls.map(([e]) => e)).toEqual([
      {
        staffId: ME,
        action: 'create',
        entity: 'behaviour_point',
        entityId: POINT_ID,
        details: expect.objectContaining({ student_id: STUDENT, value: 1 }),
      },
      {
        staffId: ME,
        action: 'create',
        entity: 'behaviour_point',
        entityId: POINT_ID_2,
        details: expect.objectContaining({ student_id: STUDENT_2 }),
      },
    ])
  })

  it('lets admin record in a past-year class', async () => {
    vi.mocked(getActor).mockResolvedValue(actorAs('admin', OTHER))
    vi.mocked(getProgressClass).mockResolvedValue({
      ...CLASS,
      academic_year_id: 'old-year',
      active: false,
    })
    vi.mocked(awardPoints).mockResolvedValue([point({ created_by: OTHER })])
    expect(await awardPointsAction(form(AWARD))).toMatchObject({
      data: [{ id: POINT_ID }],
    })
  })
})

describe('recordGradeAction and addNoteAction', () => {
  it('records a grade and audits it', async () => {
    vi.mocked(recordGrade).mockResolvedValue({ id: 'g1', grade: 2 } as never)
    const result = await recordGradeAction(
      form({
        class_id: CLASS_ID,
        student_id: STUDENT,
        skill_id: SKILL,
        assessed_on: '2026-12-05',
        grade: '2',
        comment: 'Good',
      }),
    )
    expect(result).toEqual({ data: { id: 'g1', grade: 2 } })
    expect(recordGrade).toHaveBeenCalledWith(
      expect.objectContaining({ grade: 2, comment: 'Good', created_by: ME }),
    )
    expect(logAuditEvent).toHaveBeenCalledWith(
      expect.objectContaining({ entity: 'skill_grade', entityId: 'g1' }),
    )
  })

  it('needs a note body', async () => {
    const result = await addNoteAction(
      form({
        class_id: CLASS_ID,
        student_id: STUDENT,
        noted_on: '2026-12-05',
        kind: 'concern',
        body: '  ',
      }),
    )
    expect(result).toMatchObject({ fieldErrors: { body: 'Required' } })
    expect(addNote).not.toHaveBeenCalled()
  })
})

describe('updatePointAction', () => {
  const FIELDS = { occurred_on: '2026-12-05', category_id: CATEGORY, note: 'x' }

  it("refuses a teacher changing someone else's point", async () => {
    vi.mocked(getEntryMeta).mockResolvedValue({
      entity: 'behaviour_point',
      id: POINT_ID,
      student_id: STUDENT,
      class_id: CLASS_ID,
      date: '2026-12-05',
      created_by: OTHER,
      created_at: '2026-12-05T10:00:00Z',
    })
    expect(await updatePointAction(POINT_ID, form(FIELDS))).toEqual({
      error:
        'You can only change your own entries in your own class, up to 14 days after the lesson.',
    })
    expect(updatePoint).not.toHaveBeenCalled()
  })

  it('refuses a teacher more than 14 days after the lesson', async () => {
    vi.mocked(getEntryMeta).mockResolvedValue({
      entity: 'behaviour_point',
      id: POINT_ID,
      student_id: STUDENT,
      class_id: CLASS_ID,
      date: '2026-11-20',
      created_by: ME,
      created_at: '2026-11-20T10:00:00Z',
    })
    expect(await updatePointAction(POINT_ID, form(FIELDS))).toMatchObject({
      error: expect.stringContaining('14 days'),
    })
  })

  it('saves, audits the change and returns the new row', async () => {
    vi.mocked(getActor).mockResolvedValue(actorAs('headteacher', OTHER))
    vi.mocked(getEntryMeta).mockResolvedValue({
      entity: 'behaviour_point',
      id: POINT_ID,
      student_id: STUDENT,
      class_id: CLASS_ID,
      date: '2026-09-05',
      created_by: ME,
      created_at: '2026-09-05T10:00:00Z',
    })
    const after = point({ note: 'x', updated_by: OTHER })
    vi.mocked(updatePoint).mockResolvedValue({ before: point(), after })

    expect(await updatePointAction(POINT_ID, form(FIELDS))).toEqual({
      data: after,
    })
    expect(logAuditEvent).toHaveBeenCalledWith({
      staffId: OTHER,
      action: 'update',
      entity: 'behaviour_point',
      entityId: POINT_ID,
      details: {
        student_id: STUDENT,
        class_id: CLASS_ID,
        changes: { note: { from: null, to: 'x' } },
      },
    })
  })

  it('writes no audit entry when nothing changed', async () => {
    vi.mocked(getEntryMeta).mockResolvedValue({
      entity: 'behaviour_point',
      id: POINT_ID,
      student_id: STUDENT,
      class_id: CLASS_ID,
      date: '2026-12-05',
      created_by: ME,
      created_at: '2026-12-05T10:00:00Z',
    })
    vi.mocked(updatePoint).mockResolvedValue({
      before: point(),
      after: point({ updated_by: ME, updated_at: '2026-12-05T10:01:00Z' }),
    })
    await updatePointAction(POINT_ID, form(FIELDS))
    expect(logAuditEvent).not.toHaveBeenCalled()
  })
})

describe('deleteEntryAction', () => {
  it('deletes an own grade and audits the row as it was', async () => {
    vi.mocked(getEntryMeta).mockResolvedValue({
      entity: 'skill_grade',
      id: 'g1',
      student_id: STUDENT,
      class_id: CLASS_ID,
      date: '2026-12-05',
      created_by: ME,
      created_at: '2026-12-05T10:00:00Z',
    })
    vi.mocked(deleteGrade).mockResolvedValue({
      id: 'g1',
      grade: 2,
      created_by: ME,
    } as never)
    expect(await deleteEntryAction('skill_grade', 'g1')).toEqual({
      data: { id: 'g1' },
    })
    expect(logAuditEvent).toHaveBeenCalledWith({
      staffId: ME,
      action: 'delete',
      entity: 'skill_grade',
      entityId: 'g1',
      details: { grade: 2 },
    })
  })

  it('rejects an unknown kind of entry', async () => {
    expect(await deleteEntryAction('students', 'x')).toEqual({
      error: 'Unknown kind of entry.',
    })
  })

  it('reports an entry that has gone', async () => {
    vi.mocked(getEntryMeta).mockResolvedValue(null)
    expect(await deleteEntryAction('student_note', 'n1')).toEqual({
      error: 'That entry no longer exists.',
    })
  })
})

describe('undoEntriesAction', () => {
  function meta(createdBy: string, createdAt: string): void {
    vi.mocked(getEntryMeta).mockImplementation(async (_e, id) => ({
      entity: 'behaviour_point',
      id,
      student_id: STUDENT,
      class_id: CLASS_ID,
      date: '2026-12-05',
      created_by: createdBy,
      created_at: createdAt,
    }))
  }

  it('undoes a whole-class award within five minutes, audited as undo', async () => {
    meta(ME, '2026-12-05T10:00:00Z')
    vi.mocked(deletePoints).mockResolvedValue([
      point(),
      point({ id: POINT_ID_2, student_id: STUDENT_2 }),
    ])

    const result = await undoEntriesAction('behaviour_point', [
      POINT_ID,
      POINT_ID_2,
    ])

    expect(result).toEqual({ data: { ids: [POINT_ID, POINT_ID_2] } })
    expect(deletePoints).toHaveBeenCalledWith([POINT_ID, POINT_ID_2])
    expect(vi.mocked(logAuditEvent).mock.calls.map(([e]) => e)).toEqual([
      expect.objectContaining({
        action: 'delete',
        entityId: POINT_ID,
        details: expect.objectContaining({ undo: true }),
      }),
      expect.objectContaining({
        action: 'delete',
        entityId: POINT_ID_2,
        details: expect.objectContaining({ undo: true }),
      }),
    ])
  })

  it('works for the creator even after the class closed', async () => {
    meta(ME, '2026-12-05T10:00:00Z')
    vi.mocked(getProgressClass).mockResolvedValue({ ...CLASS, active: false })
    vi.mocked(deletePoints).mockResolvedValue([point()])
    expect(await undoEntriesAction('behaviour_point', [POINT_ID])).toEqual({
      data: { ids: [POINT_ID] },
    })
  })

  it('refuses after five minutes, and for another teacher', async () => {
    meta(ME, '2026-12-05T09:56:00Z')
    expect(await undoEntriesAction('behaviour_point', [POINT_ID])).toEqual({
      error: 'This can no longer be undone.',
    })
    meta(OTHER, '2026-12-05T10:00:00Z')
    expect(await undoEntriesAction('behaviour_point', [POINT_ID])).toEqual({
      error: 'This can no longer be undone.',
    })
    expect(deletePoints).not.toHaveBeenCalled()
  })

  it('lets the headteacher undo a teacher’s new point', async () => {
    vi.mocked(getActor).mockResolvedValue(actorAs('headteacher', OTHER))
    meta(ME, '2026-12-05T10:00:00Z')
    vi.mocked(deletePoints).mockResolvedValue([point()])
    expect(await undoEntriesAction('behaviour_point', [POINT_ID])).toEqual({
      data: { ids: [POINT_ID] },
    })
  })

  it('needs ids, and undoes grades one at a time', async () => {
    expect(await undoEntriesAction('behaviour_point', [])).toEqual({
      error: 'Nothing to undo.',
    })
    meta(ME, '2026-12-05T10:00:00Z')
    expect(
      await undoEntriesAction('skill_grade', [POINT_ID, POINT_ID_2]),
    ).toEqual({ error: 'Nothing to undo.' })
  })
})

describe('getEntryHistoryAction', () => {
  const META = {
    entity: 'behaviour_point' as const,
    id: POINT_ID,
    student_id: STUDENT,
    class_id: 'another-class',
    date: '2026-12-05',
    created_by: OTHER,
    created_at: '2026-12-05T10:00:00Z',
  }

  it("lets a teacher read the history of their student's entry from another class", async () => {
    vi.mocked(getEntryMeta).mockResolvedValue(META)
    vi.mocked(getStudentInClass).mockResolvedValue({ id: STUDENT } as never)
    vi.mocked(getEntryHistory).mockResolvedValue([])
    expect(
      await getEntryHistoryAction('behaviour_point', POINT_ID, CLASS_ID),
    ).toEqual({ data: [] })
    expect(getEntryHistory).toHaveBeenCalledWith('behaviour_point', POINT_ID)
    expect(logAuditEvent).not.toHaveBeenCalled()
  })

  it('refuses when the student was never in the viewing class', async () => {
    vi.mocked(getEntryMeta).mockResolvedValue(META)
    vi.mocked(getStudentInClass).mockResolvedValue(null)
    expect(
      await getEntryHistoryAction('behaviour_point', POINT_ID, CLASS_ID),
    ).toEqual({ error: 'You can’t see this entry.' })
  })

  it("refuses a teacher viewing from someone else's class", async () => {
    vi.mocked(getEntryMeta).mockResolvedValue(META)
    vi.mocked(getProgressClass).mockResolvedValue({
      ...CLASS,
      teacher_id: OTHER,
    })
    vi.mocked(getStudentInClass).mockResolvedValue({ id: STUDENT } as never)
    expect(
      await getEntryHistoryAction('behaviour_point', POINT_ID, CLASS_ID),
    ).toEqual({ error: 'You can’t see this entry.' })
    expect(getEntryHistory).not.toHaveBeenCalled()
  })
})

describe('targets', () => {
  const TARGET = {
    id: 't1',
    student_id: STUDENT,
    class_id: CLASS_ID,
    set_on: '2026-09-05',
    body: 'Read aloud',
    status: 'open' as const,
    closed_on: null,
    created_by: OTHER,
    updated_by: null,
    created_at: '2026-09-05T10:00:00Z',
    updated_at: '2026-09-05T10:00:00Z',
  }

  it('adds a target and audits it', async () => {
    vi.mocked(addTarget).mockResolvedValue(TARGET)
    const result = await addTargetAction(
      form({
        class_id: CLASS_ID,
        student_id: STUDENT,
        set_on: '2026-12-05',
        body: 'Read aloud',
      }),
    )
    expect(result).toEqual({ data: TARGET })
    expect(logAuditEvent).toHaveBeenCalledWith(
      expect.objectContaining({ entity: 'student_target', action: 'create' }),
    )
  })

  it("lets the class teacher close someone else's target months later", async () => {
    vi.mocked(getTargetById).mockResolvedValue(TARGET)
    vi.mocked(setTargetStatus).mockResolvedValue({
      before: TARGET,
      after: { ...TARGET, status: 'achieved', closed_on: '2026-12-05' },
    })
    expect(await setTargetStatusAction('t1', 'achieved')).toMatchObject({
      data: { status: 'achieved' },
    })
    expect(setTargetStatus).toHaveBeenCalledWith('t1', 'achieved', ME)
    expect(logAuditEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'update',
        details: expect.objectContaining({
          changes: {
            status: { from: 'open', to: 'achieved' },
            closed_on: { from: null, to: '2026-12-05' },
          },
        }),
      }),
    )
  })

  it('refuses a teacher of another class, and an unknown status', async () => {
    vi.mocked(getTargetById).mockResolvedValue(TARGET)
    vi.mocked(getProgressClass).mockResolvedValue({
      ...CLASS,
      teacher_id: OTHER,
    })
    expect(await setTargetStatusAction('t1', 'achieved')).toEqual({
      error: 'You can’t record progress for this class.',
    })
    expect(await setTargetStatusAction('t1', 'finished' as never)).toEqual({
      error: 'Unknown target status.',
    })
    expect(setTargetStatus).not.toHaveBeenCalled()
  })

  it('sends homework and test marks to their marking sheet', async () => {
    expect(await deleteEntryAction('homework_record', 'h1')).toEqual({
      error: 'Change this on its marking sheet.',
    })
    expect(await undoEntriesAction('assessment_result', ['h1'])).toEqual({
      error: 'Change this on its marking sheet.',
    })
  })
})
