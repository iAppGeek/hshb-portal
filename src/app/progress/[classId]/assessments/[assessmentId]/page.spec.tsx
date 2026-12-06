import { render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { requireSession } from '@/auth/require'
import {
  getAssessmentSheet,
  getCurrentAcademicYear,
  getProgressClass,
  type ProgressClass,
} from '@/db'

import MarksPage from './page'

vi.mock('@/auth/require', () => ({ requireSession: vi.fn() }))
vi.mock('@/db', () => ({
  getAssessmentSheet: vi.fn(),
  getCurrentAcademicYear: vi.fn(),
  getProgressClass: vi.fn(),
}))
vi.mock('../../../work-actions', () => ({
  saveAssessmentResultsAction: vi.fn(),
}))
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

const CLASS: ProgressClass = {
  id: 'c1',
  name: 'Alpha',
  year_group: 'Year 1',
  teacher_id: 'me',
  active: true,
  academic_year_id: 'y',
  grading_scale: 'expectations',
  year: { code: '2026-27', start_date: '2026-09-01', end_date: '2099-08-31' },
}

const props = {
  params: Promise.resolve({ classId: 'c1', assessmentId: 'a1' }),
}

beforeEach(() => {
  vi.clearAllMocks()
  vi.mocked(requireSession).mockResolvedValue({
    staffId: 'sec',
    role: 'secretary',
    name: null,
    email: '',
  })
  vi.mocked(getProgressClass).mockResolvedValue(CLASS)
  vi.mocked(getCurrentAcademicYear).mockResolvedValue({ id: 'y' } as never)
  vi.mocked(getAssessmentSheet).mockResolvedValue({
    assessment: {
      id: 'a1',
      class_id: 'c1',
      title: 'Unit 1',
      kind: 'mock',
      held_on: '2026-12-05',
      max_mark: 40,
    },
    students: [
      {
        id: 's1',
        first_name: 'Eleni',
        last_name: 'P',
        result: { mark: 30, absent: false, comment: null },
      },
    ],
  } as never)
})

describe('MarksPage', () => {
  it('shows the marks read-only for the secretary', async () => {
    render(await MarksPage(props))
    expect(screen.getByText('Unit 1')).toBeTruthy()
    expect(screen.getByText(/Mock · out of 40/)).toBeTruthy()
    expect(
      (screen.getByLabelText('Mark for Eleni P') as HTMLInputElement).value,
    ).toBe('30')
    expect(screen.queryByRole('button', { name: 'Save marks' })).toBeNull()
  })

  it('hides a test that does not exist', async () => {
    vi.mocked(getAssessmentSheet).mockResolvedValue(null)
    await expect(MarksPage(props)).rejects.toThrow('NOT_FOUND')
  })
})
