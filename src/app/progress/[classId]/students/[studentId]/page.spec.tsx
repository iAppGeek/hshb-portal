import { render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { requireSession, type Actor } from '@/auth/require'
import {
  getBehaviourCategories,
  getCurrentAcademicYear,
  getLatestGrades,
  getOpenTargets,
  getProgressClass,
  getProgressFeed,
  getProgressSkills,
  getStudentInClass,
  getStudentPointSummary,
  type ProgressClass,
} from '@/db'

import { timelineEntry } from '../../../_components/fixtures'

import StudentProgressPage from './page'

vi.mock('@/auth/require', () => ({ requireSession: vi.fn() }))
vi.mock('@/db', () => ({
  getBehaviourCategories: vi.fn(),
  getCurrentAcademicYear: vi.fn(),
  getLatestGrades: vi.fn(),
  getOpenTargets: vi.fn(),
  getProgressClass: vi.fn(),
  getProgressFeed: vi.fn(),
  getProgressSkills: vi.fn(),
  getStudentInClass: vi.fn(),
  getStudentPointSummary: vi.fn(),
}))
vi.mock('../../../actions', () => ({}))
vi.mock('next/navigation', () => ({
  notFound: vi.fn(() => {
    throw new Error('NOT_FOUND')
  }),
  useRouter: () => ({ refresh: vi.fn() }),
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

const YEAR = 'year-now'
const CLASS: ProgressClass = {
  id: 'c1',
  name: 'Alpha',
  year_group: 'Year 1',
  teacher_id: 'me',
  active: true,
  academic_year_id: YEAR,
  grading_scale: 'expectations',
  year: { code: '2026-27', start_date: '2026-09-01', end_date: '2027-08-31' },
}
const OTHER_CLASS: ProgressClass = {
  ...CLASS,
  id: 'c2',
  name: 'Beta',
  teacher_id: 'someone',
}

function as(role: Actor['role'], staffId = 'me'): void {
  vi.mocked(requireSession).mockResolvedValue({
    staffId,
    role,
    name: null,
    email: '',
  })
}

function props(page?: string): Parameters<typeof StudentProgressPage>[0] {
  return {
    params: Promise.resolve({ classId: 'c1', studentId: 's1' }),
    searchParams: Promise.resolve(page ? { page } : {}),
  }
}

beforeEach(() => {
  vi.clearAllMocks()
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date('2026-12-05T12:00:00Z'))
  as('teacher')
  vi.mocked(getCurrentAcademicYear).mockResolvedValue({ id: YEAR } as never)
  vi.mocked(getProgressClass).mockImplementation(async (id) =>
    id === 'c2' ? OTHER_CLASS : CLASS,
  )
  vi.mocked(getStudentInClass).mockResolvedValue({
    id: 's1',
    first_name: 'Eleni',
    last_name: 'Papadopoulou',
    date_of_birth: null,
    allergies: 'Nuts',
    photo_video_consent: true,
    may_leave_unaccompanied: false,
  })
  vi.mocked(getStudentPointSummary).mockResolvedValue([
    { category_id: 'k', name: 'Kindness', kind: 'positive', count: 3 },
    { category_id: 'o', name: 'Off task', kind: 'negative', count: 1 },
  ])
  vi.mocked(getLatestGrades).mockResolvedValue([
    {
      skill_id: 'r',
      skill_name: 'Reading',
      skill_kind: 'attainment',
      scale: 'expectations',
      grade: 3,
      label: 'Exceeds expectations',
      assessed_on: '2026-11-01',
      previous: 2,
      history: [1, 2, 3],
    },
  ])
  vi.mocked(getProgressFeed).mockImplementation(async (filter) =>
    filter?.types
      ? [
          timelineEntry({
            entity: 'student_note',
            title: 'achievement',
            detail: 'Read aloud',
          }),
        ]
      : [
          timelineEntry({ id: 'mine' }),
          timelineEntry({
            id: 'other-class',
            class_id: 'c2',
            class_name: 'Beta',
            created_by: 'someone',
          }),
        ],
  )
  vi.mocked(getOpenTargets).mockResolvedValue([
    {
      id: 't1',
      student_id: 's1',
      class_id: 'c1',
      set_on: '2026-10-03',
      body: 'Speak up in class',
      status: 'open',
      closed_on: null,
      created_by: 'me',
      updated_by: null,
      created_at: '2026-10-03T10:00:00Z',
      updated_at: '2026-10-03T10:00:00Z',
    },
  ])
  vi.mocked(getBehaviourCategories).mockResolvedValue([])
  vi.mocked(getProgressSkills).mockResolvedValue([])
})

afterEach(() => {
  vi.useRealTimers()
})

describe('StudentProgressPage', () => {
  it('summarises the year and lists the timeline across classes', async () => {
    render(await StudentProgressPage(props()))
    expect(screen.getByText('Eleni Papadopoulou')).toBeTruthy()
    expect(screen.getByText('Allergy: Nuts')).toBeTruthy()
    expect(screen.getByText('+3')).toBeTruthy()
    expect(screen.getByText('−1')).toBeTruthy()
    expect(screen.getByText('Exceeds expectations')).toBeTruthy()
    expect(screen.getByLabelText('up')).toBeTruthy()
    expect(screen.getByText('This year: 1 → 2 → 3')).toBeTruthy()
    expect(screen.getByText('Read aloud')).toBeTruthy()
    expect(screen.getByText('Speak up in class')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Achieved' })).toBeTruthy()
    expect(screen.getByText('Full record ▸').getAttribute('href')).toBe(
      '/students/s1',
    )
    expect(screen.getByText('Report incident ▸').getAttribute('href')).toBe(
      '/incidents/new?type=behaviour&studentId=s1',
    )
    expect(getProgressFeed).toHaveBeenCalledWith(
      expect.objectContaining({
        studentId: 's1',
        from: '2026-09-01',
        to: '2026-12-05',
        limit: 31,
        offset: 0,
      }),
    )
    // The teacher may change their own entry, not the other class's.
    expect(screen.getAllByRole('button', { name: 'Delete' })).toHaveLength(1)
    expect(screen.getByRole('tab', { name: 'Grade' })).toBeTruthy()
  })

  it('pages the timeline', async () => {
    render(await StudentProgressPage(props('3')))
    expect(getProgressFeed).toHaveBeenCalledWith(
      expect.objectContaining({ offset: 60 }),
    )
    expect(screen.getByText('← Newer').getAttribute('href')).toBe('?page=2')
  })

  it('hides a student who was never in the class', async () => {
    vi.mocked(getStudentInClass).mockResolvedValue(null)
    await expect(StudentProgressPage(props())).rejects.toThrow('NOT_FOUND')
  })

  it("hides another teacher's class", async () => {
    as('teacher', 'stranger')
    await expect(StudentProgressPage(props())).rejects.toThrow('NOT_FOUND')
  })

  it('has no Add section for the secretary', async () => {
    as('secretary', 'sec')
    render(await StudentProgressPage(props()))
    expect(screen.queryByRole('tab', { name: 'Grade' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Delete' })).toBeNull()
  })
})
