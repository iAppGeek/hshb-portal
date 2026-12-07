import { render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { requireSession } from '@/auth/require'
import {
  getCurrentAcademicYear,
  getHomeworkSheet,
  getProgressClass,
  type ProgressClass,
} from '@/db'

import HomeworkMarkingPage from './page'

vi.mock('@/auth/require', () => ({ requireSession: vi.fn() }))
vi.mock('@/db', () => ({
  getCurrentAcademicYear: vi.fn(),
  getHomeworkSheet: vi.fn(),
  getProgressClass: vi.fn(),
}))
vi.mock('../../../work-actions', () => ({ saveHomeworkMarksAction: vi.fn() }))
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
  params: Promise.resolve({ classId: 'c1', homeworkId: 'h1' }),
}

beforeEach(() => {
  vi.clearAllMocks()
  vi.mocked(requireSession).mockResolvedValue({
    staffId: 'me',
    role: 'teacher',
    name: null,
    email: '',
  })
  vi.mocked(getProgressClass).mockResolvedValue(CLASS)
  vi.mocked(getCurrentAcademicYear).mockResolvedValue({ id: 'y' } as never)
  vi.mocked(getHomeworkSheet).mockResolvedValue({
    homework: {
      id: 'h1',
      class_id: 'c1',
      title: 'Spelling p.12',
      description: 'Words 1–10',
      set_on: '2026-12-05',
      due_on: '2026-12-12',
    },
    students: [
      {
        id: 's1',
        first_name: 'Eleni',
        last_name: 'P',
        record: { status: 'late', note: null },
      },
    ],
  } as never)
})

describe('HomeworkMarkingPage', () => {
  it('shows the homework and its sheet', async () => {
    render(await HomeworkMarkingPage(props))
    expect(screen.getByText('Spelling p.12')).toBeTruthy()
    expect(screen.getByText('Words 1–10')).toBeTruthy()
    expect(screen.getByText('Late 1')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Save marks' })).toBeTruthy()
  })

  it('hides homework from another class', async () => {
    vi.mocked(getProgressClass).mockResolvedValue({ ...CLASS, id: 'c2' })
    await expect(HomeworkMarkingPage(props)).rejects.toThrow('NOT_FOUND')
  })
})
