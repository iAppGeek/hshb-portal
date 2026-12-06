import { beforeEach, describe, expect, it, vi } from 'vitest'

import { getActor, type Actor } from '@/auth/require'
import {
  createReviewPeriod,
  deleteReviewPeriod,
  createBehaviourCategory,
  createProgressSkill,
  deleteBehaviourCategory,
  logAuditEvent,
  setProgressSkillActive,
  updateBehaviourCategory,
} from '@/db'
import { DbError } from '@/lib/db-error'

import {
  deleteReviewPeriodAction,
  saveReviewPeriodAction,
  deleteSettingAction,
  saveSettingAction,
  setSettingActiveAction,
} from './actions'

vi.mock('@/auth/require', () => ({ getActor: vi.fn() }))
vi.mock('@/db', () => ({
  createReviewPeriod: vi.fn(),
  updateReviewPeriod: vi.fn(),
  deleteReviewPeriod: vi.fn(),
  createBehaviourCategory: vi.fn(),
  updateBehaviourCategory: vi.fn(),
  setBehaviourCategoryActive: vi.fn(),
  deleteBehaviourCategory: vi.fn(),
  createProgressSkill: vi.fn(),
  updateProgressSkill: vi.fn(),
  setProgressSkillActive: vi.fn(),
  deleteProgressSkill: vi.fn(),
  logAuditEvent: vi.fn(),
}))

const STAFF_ID = '00000000-0000-4000-8000-000000000001'
const ID = '00000000-0000-4000-8000-0000000000a1'

function actorAs(role: Actor['role']): Actor {
  return { staffId: STAFF_ID, role, name: null, email: '' }
}

function form(fields: Record<string, string>): FormData {
  const fd = new FormData()
  for (const [k, v] of Object.entries(fields)) fd.set(k, v)
  return fd
}

function row(overrides: Record<string, unknown> = {}): {
  id: string
  name: string
  kind: 'positive' | 'negative'
  sort_order: number
  active: boolean
  created_by: string
  updated_by: string | null
  created_at: string
  updated_at: string
} {
  return {
    id: ID,
    name: 'Teamwork',
    kind: 'positive',
    sort_order: 3,
    active: true,
    created_by: STAFF_ID,
    updated_by: null,
    created_at: '2026-12-05T10:00:00Z',
    updated_at: '2026-12-05T10:00:00Z',
    ...overrides,
  }
}

const FIELDS = { name: 'Teamwork', kind: 'positive', sort_order: '3' }

beforeEach(() => {
  vi.clearAllMocks()
  vi.mocked(getActor).mockResolvedValue(actorAs('headteacher'))
})

describe('saveSettingAction', () => {
  it('refuses teachers and secretaries', async () => {
    for (const role of ['teacher', 'secretary'] as const) {
      vi.mocked(getActor).mockResolvedValue(actorAs(role))
      expect(await saveSettingAction('category', null, form(FIELDS))).toEqual({
        error: 'Not authorised',
      })
    }
    expect(createBehaviourCategory).not.toHaveBeenCalled()
  })

  it('adds a category and audits its values', async () => {
    vi.mocked(createBehaviourCategory).mockResolvedValue(row())

    const result = await saveSettingAction('category', null, form(FIELDS))

    expect(result).toMatchObject({ data: { created: { id: ID } } })
    expect(createBehaviourCategory).toHaveBeenCalledWith({
      name: 'Teamwork',
      kind: 'positive',
      sort_order: 3,
      created_by: STAFF_ID,
    })
    expect(logAuditEvent).toHaveBeenCalledWith({
      staffId: STAFF_ID,
      action: 'create',
      entity: 'behaviour_category',
      entityId: ID,
      details: {
        name: 'Teamwork',
        kind: 'positive',
        sort_order: 3,
        active: true,
      },
    })
  })

  it('adds a skill', async () => {
    vi.mocked(createProgressSkill).mockResolvedValue({
      ...row(),
      kind: 'effort',
    })
    await saveSettingAction('skill', null, form({ ...FIELDS, kind: 'effort' }))
    expect(logAuditEvent).toHaveBeenCalledWith(
      expect.objectContaining({ entity: 'progress_skill', action: 'create' }),
    )
  })

  it('audits only the fields an edit changed, and nothing when none did', async () => {
    vi.mocked(updateBehaviourCategory).mockResolvedValueOnce({
      before: row(),
      after: row({ name: 'Team work', updated_by: STAFF_ID }),
    })
    await saveSettingAction('category', ID, form(FIELDS))
    expect(updateBehaviourCategory).toHaveBeenCalledWith(ID, {
      name: 'Teamwork',
      kind: 'positive',
      sort_order: 3,
      updated_by: STAFF_ID,
    })
    expect(logAuditEvent).toHaveBeenCalledWith({
      staffId: STAFF_ID,
      action: 'update',
      entity: 'behaviour_category',
      entityId: ID,
      details: { changes: { name: { from: 'Teamwork', to: 'Team work' } } },
    })

    vi.mocked(logAuditEvent).mockClear()
    vi.mocked(updateBehaviourCategory).mockResolvedValueOnce({
      before: row(),
      after: row({ updated_by: STAFF_ID }),
    })
    await saveSettingAction('category', ID, form(FIELDS))
    expect(logAuditEvent).not.toHaveBeenCalled()
  })

  it('reports a rule the input broke', async () => {
    vi.mocked(createBehaviourCategory).mockRejectedValue(
      new DbError('A category called “Teamwork” already exists.'),
    )
    expect(await saveSettingAction('category', null, form(FIELDS))).toEqual({
      error: 'A category called “Teamwork” already exists.',
    })
    expect(logAuditEvent).not.toHaveBeenCalled()
  })

  it('rejects an invalid order', async () => {
    const result = await saveSettingAction(
      'category',
      null,
      form({ ...FIELDS, sort_order: '-1' }),
    )
    expect(result).toMatchObject({
      fieldErrors: { sort_order: 'Order must be 0 or more' },
    })
  })
})

describe('setSettingActiveAction', () => {
  it('archives and audits the change', async () => {
    vi.mocked(setProgressSkillActive).mockResolvedValue({
      before: { ...row(), kind: 'attainment' },
      after: { ...row({ active: false }), kind: 'attainment' },
    })
    await setSettingActiveAction('skill', ID, false)
    expect(setProgressSkillActive).toHaveBeenCalledWith(ID, false, STAFF_ID)
    expect(logAuditEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'update',
        entity: 'progress_skill',
        details: { changes: { active: { from: true, to: false } } },
      }),
    )
  })
})

describe('deleteSettingAction', () => {
  it('deletes and audits the row as it was', async () => {
    vi.mocked(deleteBehaviourCategory).mockResolvedValue(row())
    await deleteSettingAction('category', ID)
    expect(logAuditEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'delete',
        entity: 'behaviour_category',
        entityId: ID,
        details: expect.objectContaining({ name: 'Teamwork' }),
      }),
    )
  })

  it('refuses a teacher', async () => {
    vi.mocked(getActor).mockResolvedValue(actorAs('teacher'))
    expect(await deleteSettingAction('category', ID)).toEqual({
      error: 'Not authorised',
    })
    expect(deleteBehaviourCategory).not.toHaveBeenCalled()
  })
})

describe('review periods', () => {
  it('adds a period to the year and audits it', async () => {
    vi.mocked(createReviewPeriod).mockResolvedValue({
      id: 'p1',
      academic_year_id: 'y1',
      name: 'Autumn',
      start_date: '2026-09-01',
      end_date: '2026-12-18',
      created_by: STAFF_ID,
      updated_by: null,
      created_at: '2026-12-05T10:00:00Z',
      updated_at: '2026-12-05T10:00:00Z',
    })
    await saveReviewPeriodAction(
      'y1',
      null,
      form({
        name: 'Autumn',
        start_date: '2026-09-01',
        end_date: '2026-12-18',
      }),
    )
    expect(createReviewPeriod).toHaveBeenCalledWith({
      name: 'Autumn',
      start_date: '2026-09-01',
      end_date: '2026-12-18',
      academic_year_id: 'y1',
      created_by: STAFF_ID,
    })
    expect(logAuditEvent).toHaveBeenCalledWith(
      expect.objectContaining({ entity: 'review_period', action: 'create' }),
    )
  })

  it('refuses a teacher, and deletes for the headteacher', async () => {
    vi.mocked(getActor).mockResolvedValue(actorAs('teacher'))
    expect(await deleteReviewPeriodAction('p1')).toEqual({
      error: 'Not authorised',
    })
    vi.mocked(getActor).mockResolvedValue(actorAs('headteacher'))
    vi.mocked(deleteReviewPeriod).mockResolvedValue({ id: 'p1' } as never)
    await deleteReviewPeriodAction('p1')
    expect(logAuditEvent).toHaveBeenCalledWith(
      expect.objectContaining({ entity: 'review_period', action: 'delete' }),
    )
  })
})
