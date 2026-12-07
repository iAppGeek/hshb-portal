import { beforeEach, describe, expect, it, vi } from 'vitest'

import { getAcademicYears, getClassesByAcademicYear } from '@/db'

import { resolveSchoolFeed } from './schoolFeed'

vi.mock('@/db', () => ({
  getAcademicYears: vi.fn(),
  getClassesByAcademicYear: vi.fn(),
}))

const NOW = {
  id: '05000000-0000-4000-8000-000000000001',
  code: '2026-27',
  start_date: '2026-09-01',
  end_date: '2027-08-31',
}
const PAST = {
  id: '05000000-0000-4000-8000-000000000002',
  code: '2025-26',
  start_date: '2025-09-01',
  end_date: '2026-08-31',
}
const ALPHA = '10000000-0000-0000-0000-000000000001'
const BETA = '10000000-0000-0000-0000-000000000002'

beforeEach(() => {
  vi.clearAllMocks()
  vi.mocked(getAcademicYears).mockResolvedValue([NOW, PAST] as never)
  vi.mocked(getClassesByAcademicYear).mockResolvedValue([
    { id: ALPHA, name: 'Alpha' },
    { id: BETA, name: 'Beta' },
  ] as never)
})

describe('resolveSchoolFeed', () => {
  it('reads every class of the current year so far by default', async () => {
    const feed = await resolveSchoolFeed({}, NOW.id, '2026-12-06')
    expect(feed.year).toBe(NOW)
    expect(feed.classes).toEqual([
      { id: ALPHA, name: 'Alpha' },
      { id: BETA, name: 'Beta' },
    ])
    expect(feed).toMatchObject({
      from: '2026-09-01',
      to: '2026-12-06',
      page: 1,
    })
    expect(feed.filter).toEqual({
      classIds: [ALPHA, BETA],
      studentId: undefined,
      types: undefined,
      from: '2026-09-01',
      to: '2026-12-06',
      recordedBy: undefined,
    })
  })

  it('uses the requested year, ending the default at the year’s end', async () => {
    await resolveSchoolFeed({ year: PAST.id }, NOW.id, '2026-12-06')
    expect(getClassesByAcademicYear).toHaveBeenCalledWith(PAST.id)
    const feed = await resolveSchoolFeed(
      { year: PAST.id },
      NOW.id,
      '2026-12-06',
    )
    expect(feed.to).toBe('2026-08-31')
  })

  it('narrows to one class of the year and takes the other filters', async () => {
    const feed = await resolveSchoolFeed(
      {
        class: BETA,
        type: 'student_note',
        from: '2026-10-01',
        to: '2026-10-31',
        page: '3',
      },
      NOW.id,
      '2026-12-06',
    )
    expect(feed.page).toBe(3)
    expect(feed.filter).toMatchObject({
      classIds: [BETA],
      types: ['student_note'],
      from: '2026-10-01',
      to: '2026-10-31',
    })
  })

  it('shows nothing for a class that is not in the year', async () => {
    const feed = await resolveSchoolFeed(
      { class: '10000000-0000-0000-0000-0000000000ff' },
      NOW.id,
      '2026-12-06',
    )
    expect(feed.filter.classIds).toEqual([])
  })
})
