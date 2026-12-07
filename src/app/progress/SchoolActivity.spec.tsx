import { render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import {
  getBehaviourCategories,
  getFeedRecorders,
  getProgressClass,
  getProgressFeed,
  getProgressSkills,
} from '@/db'

import { timelineEntry } from './_components/fixtures'
import SchoolActivity from './SchoolActivity'
import type { SchoolFeed } from './schoolFeed'

vi.mock('@/db', () => ({
  getBehaviourCategories: vi.fn(),
  getFeedRecorders: vi.fn(),
  getProgressClass: vi.fn(),
  getProgressFeed: vi.fn(),
  getProgressSkills: vi.fn(),
}))
vi.mock('./actions', () => ({}))
const timelineProps = vi.fn()
vi.mock('./_components/Timeline', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./_components/Timeline')>()
  return {
    default: (props: React.ComponentProps<typeof actual.default>) => {
      timelineProps(props)
      return <actual.default {...props} />
    },
  }
})
vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }),
}))
vi.mock('next/link', () => ({
  default: ({
    children,
    href,
  }: {
    children: React.ReactNode
    href: string
  }) => <a href={href}>{children}</a>,
}))

const YEAR = {
  id: 'y1',
  code: '2026-27',
  start_date: '2026-09-01',
  end_date: '2027-08-31',
}
const FEED: SchoolFeed = {
  years: [YEAR] as never,
  year: YEAR as never,
  classes: [{ id: 'c1', name: 'Alpha' }],
  page: 2,
  from: '2026-09-01',
  to: '2026-12-06',
  filter: { classIds: ['c1'], from: '2026-09-01', to: '2026-12-06' },
}

beforeEach(() => {
  vi.clearAllMocks()
  vi.mocked(getProgressFeed).mockResolvedValue(
    Array.from({ length: 51 }, (_, i) => timelineEntry({ id: `e${i}` })),
  )
  vi.mocked(getFeedRecorders).mockResolvedValue([
    { id: 'me', first_name: 'Tom', last_name: 'Teacher' },
  ])
  vi.mocked(getBehaviourCategories).mockResolvedValue([])
  vi.mocked(getProgressSkills).mockResolvedValue([])
  vi.mocked(getProgressClass).mockResolvedValue(null)
})

describe('SchoolActivity', () => {
  it('pages the school feed, filters by class and links to the CSV', async () => {
    render(
      await SchoolActivity({
        actor: { staffId: 'me', role: 'headteacher' },
        currentYearId: 'y1',
        today: '2026-12-06',
        query: { class: 'c1', type: 'skill_grade' },
        feed: FEED,
      }),
    )
    expect(getProgressFeed).toHaveBeenCalledWith({
      classIds: ['c1'],
      from: '2026-09-01',
      to: '2026-12-06',
      limit: 51,
      offset: 50,
    })
    expect(getFeedRecorders).toHaveBeenCalledWith()
    expect(timelineProps).toHaveBeenCalledTimes(1)
    expect(timelineProps.mock.calls[0][0]).not.toHaveProperty('classId')
    expect(screen.getAllByText('Eleni P')).toHaveLength(50)
    expect(screen.getByLabelText('Class')).toBeTruthy()
    expect(screen.queryByLabelText('Student')).toBeNull()
    expect(screen.getByText('Download CSV').getAttribute('href')).toBe(
      '/progress/export?year=y1&from=2026-09-01&to=2026-12-06&type=skill_grade&class=c1',
    )
    expect(screen.getByText('Older →').getAttribute('href')).toBe(
      '?class=c1&type=skill_grade&view=activity&year=y1&page=3',
    )
    expect(screen.getByText('← Newer').getAttribute('href')).toBe(
      '?class=c1&type=skill_grade&view=activity&year=y1',
    )
  })
})
