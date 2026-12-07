import { beforeEach, describe, expect, it, vi } from 'vitest'

import { getActor, type Actor } from '@/auth/require'
import {
  createAssessment,
  deleteHomework,
  getAssessmentById,
  getCurrentAcademicYear,
  getHomeworkById,
  getProgressClass,
  logAuditEvent,
  saveAssessmentResults,
  saveHomeworkMarks,
  setHomework,
  updateHomework,
  type HomeworkRow,
  type ProgressClass,
} from '@/db'

import {
  deleteHomeworkAction,
  saveAssessmentAction,
  saveAssessmentResultsAction,
  saveHomeworkAction,
  saveHomeworkMarksAction,
} from './work-actions'

vi.mock('@/auth/require', () => ({ getActor: vi.fn() }))
vi.mock('@/db', () => ({
  createAssessment: vi.fn(),
  deleteAssessment: vi.fn(),
  deleteHomework: vi.fn(),
  getAssessmentById: vi.fn(),
  getCurrentAcademicYear: vi.fn(),
  getHomeworkById: vi.fn(),
  getProgressClass: vi.fn(),
  saveAssessmentResults: vi.fn(),
  saveHomeworkMarks: vi.fn(),
  setHomework: vi.fn(),
  updateAssessment: vi.fn(),
  updateHomework: vi.fn(),
  logAuditEvent: vi.fn(),
}))

const ME = '00000000-0000-4000-8000-000000000001'
const OTHER = '00000000-0000-4000-8000-000000000002'
const CLASS_ID = '00000000-0000-4000-8000-000000000010'
const STUDENT = '00000000-0000-4000-8000-000000000020'
const HW_ID = '00000000-0000-4000-8000-000000000030'
const YEAR = 'year-now'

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

const HW: HomeworkRow = {
  id: HW_ID,
  class_id: CLASS_ID,
  set_on: '2026-12-05',
  due_on: '2026-12-12',
  title: 'Spelling',
  description: null,
  created_by: OTHER,
  updated_by: null,
  created_at: '2026-12-05T10:00:00Z',
  updated_at: '2026-12-05T10:00:00Z',
}

function actorAs(role: Actor['role'], staffId = ME): Actor {
  return { staffId, role, name: null, email: '' }
}

function form(fields: Record<string, string>): FormData {
  const fd = new FormData()
  for (const [k, v] of Object.entries(fields)) fd.set(k, v)
  return fd
}

beforeEach(() => {
  vi.clearAllMocks()
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date('2026-12-06T12:00:00Z'))
  vi.mocked(getActor).mockResolvedValue(actorAs('teacher'))
  vi.mocked(getCurrentAcademicYear).mockResolvedValue({ id: YEAR } as never)
  vi.mocked(getProgressClass).mockResolvedValue(CLASS)
  vi.mocked(getHomeworkById).mockResolvedValue(HW)
})

describe('saveHomeworkAction', () => {
  const FIELDS = {
    title: 'Spelling',
    description: '',
    set_on: '2026-12-05',
    due_on: '2026-12-12',
  }

  it('sets homework for the class and audits it', async () => {
    vi.mocked(setHomework).mockResolvedValue(HW)
    expect(await saveHomeworkAction(CLASS_ID, null, form(FIELDS))).toEqual({
      data: HW,
    })
    expect(setHomework).toHaveBeenCalledWith({
      ...FIELDS,
      description: null,
      class_id: CLASS_ID,
      created_by: ME,
    })
    expect(logAuditEvent).toHaveBeenCalledWith(
      expect.objectContaining({ entity: 'homework', action: 'create' }),
    )
  })

  it('lets the class teacher change homework someone else set', async () => {
    vi.mocked(updateHomework).mockResolvedValue({
      before: HW,
      after: { ...HW, title: 'Reading', updated_by: ME },
    })
    expect(
      await saveHomeworkAction(
        CLASS_ID,
        HW_ID,
        form({ ...FIELDS, title: 'Reading' }),
      ),
    ).toMatchObject({ data: { title: 'Reading' } })
  })

  it("refuses another teacher's class", async () => {
    vi.mocked(getProgressClass).mockResolvedValue({
      ...CLASS,
      teacher_id: OTHER,
    })
    expect(await saveHomeworkAction(CLASS_ID, null, form(FIELDS))).toEqual({
      error: 'You can’t record progress for this class.',
    })
  })
})

describe('deleteHomeworkAction', () => {
  it('refuses a teacher deleting homework someone else set', async () => {
    expect(await deleteHomeworkAction(HW_ID)).toEqual({
      error:
        'You can only delete what you set in your own class, up to 14 days after it.',
    })
    expect(deleteHomework).not.toHaveBeenCalled()
  })

  it('audits the homework and every mark it took with it', async () => {
    vi.mocked(getActor).mockResolvedValue(actorAs('headteacher', OTHER))
    vi.mocked(deleteHomework).mockResolvedValue({
      homework: HW,
      records: [{ id: 'r1', student_id: STUDENT } as never],
    })
    expect(await deleteHomeworkAction(HW_ID)).toEqual({ data: { id: HW_ID } })
    expect(
      vi.mocked(logAuditEvent).mock.calls.map(([e]) => [e.entity, e.action]),
    ).toEqual([
      ['homework_record', 'delete'],
      ['homework', 'delete'],
    ])
    expect(vi.mocked(logAuditEvent).mock.calls[0][0].details).toMatchObject({
      class_id: CLASS_ID,
    })
  })
})

describe('saveHomeworkMarksAction', () => {
  it('saves the sheet and audits one row per changed mark', async () => {
    vi.mocked(saveHomeworkMarks).mockResolvedValue({
      created: [
        { id: 'r1', student_id: STUDENT, status: 'completed' } as never,
      ],
      updated: [
        {
          before: { id: 'r2', student_id: STUDENT, status: 'late' } as never,
          after: {
            id: 'r2',
            student_id: STUDENT,
            status: 'completed',
          } as never,
        },
      ],
      deleted: [],
    })
    const result = await saveHomeworkMarksAction(HW_ID, [
      { student_id: STUDENT, status: 'completed', note: '' },
    ])
    expect(result).toEqual({ data: { changed: 2 } })
    expect(saveHomeworkMarks).toHaveBeenCalledWith(
      HW_ID,
      [{ student_id: STUDENT, status: 'completed', note: null }],
      ME,
    )
    expect(
      vi.mocked(logAuditEvent).mock.calls.map(([e]) => [e.entityId, e.action]),
    ).toEqual([
      ['r1', 'create'],
      ['r2', 'update'],
    ])
    // The class goes on each row, so the change log can filter by it.
    for (const [e] of vi.mocked(logAuditEvent).mock.calls)
      expect(e.details).toMatchObject({ class_id: CLASS_ID })
  })

  it('writes nothing when nothing changed', async () => {
    vi.mocked(saveHomeworkMarks).mockResolvedValue({
      created: [],
      updated: [],
      deleted: [],
    })
    expect(await saveHomeworkMarksAction(HW_ID, [])).toEqual({
      data: { changed: 0 },
    })
    expect(logAuditEvent).not.toHaveBeenCalled()
  })

  it('rejects a malformed sheet', async () => {
    expect(
      await saveHomeworkMarksAction(HW_ID, [
        { student_id: STUDENT, status: 'brilliant', note: null },
      ]),
    ).toMatchObject({ error: expect.any(String) })
    expect(saveHomeworkMarks).not.toHaveBeenCalled()
  })

  it('refuses the secretary', async () => {
    vi.mocked(getActor).mockResolvedValue(actorAs('secretary'))
    expect(await saveHomeworkMarksAction(HW_ID, [])).toEqual({
      error: 'Not authorised',
    })
  })
})

describe('tests', () => {
  it('adds a test with a numeric maximum', async () => {
    vi.mocked(createAssessment).mockResolvedValue({ id: 'a1' } as never)
    await saveAssessmentAction(
      CLASS_ID,
      null,
      form({
        title: 'Unit 1',
        held_on: '2026-12-05',
        kind: 'class_test',
        max_mark: '20',
      }),
    )
    expect(createAssessment).toHaveBeenCalledWith(
      expect.objectContaining({ max_mark: 20, kind: 'class_test' }),
    )
  })

  it('saves marks for the class', async () => {
    vi.mocked(getAssessmentById).mockResolvedValue({
      id: 'a1',
      class_id: CLASS_ID,
    } as never)
    vi.mocked(saveAssessmentResults).mockResolvedValue({
      created: [{ id: 'x', student_id: STUDENT, mark: 18 } as never],
      updated: [],
      deleted: [],
    })
    expect(
      await saveAssessmentResultsAction('a1', [
        { student_id: STUDENT, mark: 18, absent: false, comment: '' },
      ]),
    ).toEqual({ data: { changed: 1 } })
    expect(logAuditEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        entity: 'assessment_result',
        entityId: 'x',
        details: expect.objectContaining({ class_id: CLASS_ID }),
      }),
    )
  })
})
