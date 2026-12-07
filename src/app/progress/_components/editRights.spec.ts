import { describe, expect, it, vi } from 'vitest'

import { getProgressClass, type ProgressClass } from '@/db'

import { withEditRights } from './editRights'
import { timelineEntry } from './fixtures'

vi.mock('@/db', () => ({ getProgressClass: vi.fn() }))

const CLASS: ProgressClass = {
  id: 'c1',
  name: 'Alpha',
  year_group: 'Year 1',
  teacher_id: 'me',
  active: true,
  academic_year_id: 'y',
  grading_scale: 'expectations',
  year: { code: '2026-27', start_date: '2026-09-01', end_date: '2027-08-31' },
}

describe('withEditRights', () => {
  it('lets a teacher change only their own entries in their own class', async () => {
    vi.mocked(getProgressClass).mockResolvedValue({
      ...CLASS,
      id: 'c2',
      teacher_id: 'other',
    })
    const result = await withEditRights(
      [
        timelineEntry({ id: 'mine' }),
        timelineEntry({ id: 'theirs', created_by: 'other' }),
        timelineEntry({ id: 'elsewhere', class_id: 'c2' }),
        timelineEntry({ id: 'sheet', entity: 'homework_record' }),
      ],
      { staffId: 'me', role: 'teacher' },
      'y',
      '2026-12-06',
      [CLASS],
    )
    expect(result.map((e) => [e.id, e.can_edit])).toEqual([
      ['mine', true],
      ['theirs', false],
      ['elsewhere', false],
      ['sheet', false],
    ])
    expect(getProgressClass).toHaveBeenCalledTimes(1)
    expect(getProgressClass).toHaveBeenCalledWith('c2')
  })
})
