import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen } from '@testing-library/react'

vi.mock('@/auth', () => ({
  auth: vi.fn(),
}))

vi.mock('next/navigation', async (importOriginal) => ({
  ...(await importOriginal<typeof import('next/navigation')>()),
  redirect: vi.fn().mockImplementation((url: string) => {
    throw new Error(`NEXT_REDIRECT:${url}`)
  }),
}))

vi.mock('@/db', () => ({
  getAllClasses: vi.fn(),
  getClassesByTeacher: vi.fn(),
}))

vi.mock('../LessonPlanForm', () => ({
  default: ({
    submitLabel,
    defaultClassId,
    defaultDate,
  }: {
    submitLabel: string
    defaultClassId?: string
    defaultDate?: string
  }) => (
    <div>
      LessonPlanForm {submitLabel} {defaultClassId ?? 'no class'}{' '}
      {defaultDate ?? 'no date'}
    </div>
  ),
}))

vi.mock('../actions', () => ({ saveLessonPlanAction: vi.fn() }))

import { auth } from '@/auth'
import { getAllClasses, getClassesByTeacher } from '@/db'

import AddLessonPlanPage from './page'

beforeEach(() => {
  vi.clearAllMocks()
})

const mockClass = {
  id: 'class-1',
  name: 'Year 1A',
  year_group: 'Year 1',
}

describe('AddLessonPlanPage', () => {
  it('redirects to /login when not authenticated', async () => {
    vi.mocked(auth).mockResolvedValue(null as any)

    await expect(
      AddLessonPlanPage({ searchParams: Promise.resolve({}) }),
    ).rejects.toThrow('NEXT_REDIRECT:/login')
  })

  it('redirects to /lesson-plans for secretary role', async () => {
    vi.mocked(auth).mockResolvedValue({
      user: { role: 'secretary', staffId: 'staff-4' },
    } as any)

    await expect(
      AddLessonPlanPage({ searchParams: Promise.resolve({}) }),
    ).rejects.toThrow('NEXT_REDIRECT:/lesson-plans')
  })

  it('renders LessonPlanForm for admin with all classes', async () => {
    vi.mocked(auth).mockResolvedValue({
      user: { role: 'admin', staffId: 'staff-1' },
    } as any)
    vi.mocked(getAllClasses).mockResolvedValue([mockClass] as any)

    render(await AddLessonPlanPage({ searchParams: Promise.resolve({}) }))
    expect(
      screen.getByText('LessonPlanForm Add Lesson Plan no class no date'),
    ).toBeTruthy()
    expect(getAllClasses).toHaveBeenCalled()
    expect(getClassesByTeacher).not.toHaveBeenCalled()
  })

  it('scopes classes for teacher role', async () => {
    vi.mocked(auth).mockResolvedValue({
      user: { role: 'teacher', staffId: 'staff-3' },
    } as any)
    vi.mocked(getClassesByTeacher).mockResolvedValue([mockClass] as any)

    render(await AddLessonPlanPage({ searchParams: Promise.resolve({}) }))
    expect(getClassesByTeacher).toHaveBeenCalledWith('staff-3')
    expect(getAllClasses).not.toHaveBeenCalled()
  })

  it('renders LessonPlanForm for headteacher with all classes', async () => {
    vi.mocked(auth).mockResolvedValue({
      user: { role: 'headteacher', staffId: 'staff-2' },
    } as any)
    vi.mocked(getAllClasses).mockResolvedValue([mockClass] as any)

    render(await AddLessonPlanPage({ searchParams: Promise.resolve({}) }))
    expect(
      screen.getByText('LessonPlanForm Add Lesson Plan no class no date'),
    ).toBeTruthy()
    expect(getAllClasses).toHaveBeenCalled()
  })

  it('passes the class and date from the query to the form', async () => {
    vi.mocked(auth).mockResolvedValue({
      user: { role: 'admin', staffId: 'staff-1' },
    } as any)
    vi.mocked(getAllClasses).mockResolvedValue([mockClass] as any)

    render(
      await AddLessonPlanPage({
        searchParams: Promise.resolve({
          classId: 'class-1',
          date: '2026-10-05',
        }),
      }),
    )
    expect(
      screen.getByText('LessonPlanForm Add Lesson Plan class-1 2026-10-05'),
    ).toBeTruthy()
  })

  it('ignores a malformed date', async () => {
    vi.mocked(auth).mockResolvedValue({
      user: { role: 'admin', staffId: 'staff-1' },
    } as any)
    vi.mocked(getAllClasses).mockResolvedValue([mockClass] as any)

    render(
      await AddLessonPlanPage({
        searchParams: Promise.resolve({ date: 'tomorrow' }),
      }),
    )
    expect(
      screen.getByText('LessonPlanForm Add Lesson Plan no class no date'),
    ).toBeTruthy()
  })
})
