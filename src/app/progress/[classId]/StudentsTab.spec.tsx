import { render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import {
  getBehaviourCategories,
  getClassRosterOn,
  getHomeworkDue,
  getPointTotalsForDate,
  getProgressFeed,
  getProgressSkills,
  type ProgressClass,
} from '@/db'

import StudentsTab from './StudentsTab'

vi.mock('@/db', () => ({
  getBehaviourCategories: vi.fn(),
  getClassRosterOn: vi.fn(),
  getHomeworkDue: vi.fn(),
  getPointTotalsForDate: vi.fn(),
  getProgressFeed: vi.fn(),
  getProgressSkills: vi.fn(),
}))
vi.mock('../actions', () => ({
  awardPointsAction: vi.fn(),
  undoEntriesAction: vi.fn(),
  recordGradeAction: vi.fn(),
  addNoteAction: vi.fn(),
  addTargetAction: vi.fn(),
}))
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn() }),
  usePathname: () => '/progress/c1',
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
const RANGE = { min: '2026-09-01', max: '2026-12-05' }

async function renderTab(
  props: Partial<Parameters<typeof StudentsTab>[0]> = {},
): Promise<void> {
  render(
    await StudentsTab({
      cls: CLASS,
      actor: { staffId: 'me', role: 'teacher' },
      date: '2026-12-05',
      today: '2026-12-05',
      range: RANGE,
      canRecord: true,
      ...props,
    }),
  )
}

beforeEach(() => {
  vi.clearAllMocks()
  vi.mocked(getClassRosterOn).mockResolvedValue([
    {
      id: 's1',
      first_name: 'Eleni',
      last_name: 'Papadopoulou',
      date_of_birth: '2016-12-05',
      allergies: 'Nuts',
      photo_video_consent: true,
      may_leave_unaccompanied: false,
    },
  ])
  vi.mocked(getPointTotalsForDate).mockResolvedValue([
    { student_id: 's1', positive: 4, negative: 1 },
  ])
  vi.mocked(getBehaviourCategories).mockResolvedValue([])
  vi.mocked(getProgressSkills).mockResolvedValue([])
  vi.mocked(getProgressFeed).mockResolvedValue([])
  vi.mocked(getHomeworkDue).mockResolvedValue([])
})

describe('StudentsTab', () => {
  it("shows the day's alerts and tiles", async () => {
    await renderTab()
    expect(
      (screen.getByLabelText('Recording for') as HTMLInputElement).value,
    ).toBe('2026-12-05')
    expect(screen.queryByRole('note')).toBeNull()
    expect(screen.getByText('Allergies 1')).toBeTruthy()
    expect(screen.getByText('Birthdays 1')).toBeTruthy()
    expect(screen.getByLabelText('4 positive')).toBeTruthy()
    expect(getClassRosterOn).toHaveBeenCalledWith('c1', '2026-12-05')
    expect(getProgressFeed).toHaveBeenCalledWith(
      expect.objectContaining({
        classId: 'c1',
        from: '2026-12-05',
        to: '2026-12-05',
      }),
    )
  })

  it('warns when recording for a day other than today', async () => {
    await renderTab({ date: '2026-11-28' })
    expect(screen.getByRole('note').textContent).toContain(
      'Saturday 28 November',
    )
  })

  it('links homework due that day to its marking sheet', async () => {
    vi.mocked(getHomeworkDue).mockResolvedValue([
      { id: 'h1', title: 'Spelling p.12' } as never,
    ])
    await renderTab()
    expect(screen.getByText('“Spelling p.12”')).toBeTruthy()
    expect(screen.getByText('Mark it ▸').getAttribute('href')).toBe(
      '/progress/c1/homework/h1',
    )
  })

  it('is view only when the viewer cannot record', async () => {
    await renderTab({ canRecord: false, date: '2026-11-28' })
    expect(screen.getByText('View only')).toBeTruthy()
    expect(screen.queryByRole('note')).toBeNull()
    expect(screen.queryByRole('button', { name: 'Whole class' })).toBeNull()
  })
})
