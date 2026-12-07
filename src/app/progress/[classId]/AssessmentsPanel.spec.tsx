import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { saveAssessmentAction } from '../work-actions'

import AssessmentsPanel, { type AssessmentListItem } from './AssessmentsPanel'

const refresh = vi.fn()
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh }) }))
vi.mock('next/link', () => ({
  default: ({
    children,
    href,
  }: {
    children: React.ReactNode
    href: string
  }) => <a href={href}>{children}</a>,
}))
vi.mock('../work-actions', () => ({
  saveAssessmentAction: vi.fn(),
  deleteAssessmentAction: vi.fn(),
}))

const TEST: AssessmentListItem = {
  id: 'a1',
  class_id: 'c1',
  title: 'Unit 1',
  kind: 'end_of_term',
  held_on: '2026-12-05',
  max_mark: 40,
  created_by: 'me',
  updated_by: null,
  created_at: '2026-12-05T10:00:00Z',
  updated_at: '2026-12-05T10:00:00Z',
  marked: 8,
  absent: 1,
  average_percent: 72,
  can_delete: false,
}
const RANGE = { min: '2026-09-01', max: '2026-12-05' }

beforeEach(() => {
  vi.clearAllMocks()
})

describe('AssessmentsPanel', () => {
  it('lists tests with their average and a link to the marks', () => {
    render(
      <AssessmentsPanel
        classId="c1"
        assessments={[TEST]}
        canRecord
        range={RANGE}
      />,
    )
    expect(screen.getByText('Average 72% (8 marked, 1 absent)')).toBeTruthy()
    expect(screen.getByText(/End of term · out of 40/)).toBeTruthy()
    expect(screen.getByText('Marks ▸').getAttribute('href')).toBe(
      '/progress/c1/assessments/a1',
    )
    expect(screen.queryByRole('button', { name: 'Delete Unit 1' })).toBeNull()
  })

  it('adds a test', async () => {
    vi.mocked(saveAssessmentAction).mockResolvedValue({ data: TEST })
    render(
      <AssessmentsPanel
        classId="c1"
        assessments={[]}
        canRecord
        range={RANGE}
      />,
    )
    expect(screen.getByText('No tests yet.')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'New test' }))
    fireEvent.submit(
      screen.getByRole('button', { name: 'Add test' }).closest('form')!,
    )
    await waitFor(() => expect(refresh).toHaveBeenCalled())
    expect(saveAssessmentAction).toHaveBeenCalledWith(
      'c1',
      null,
      expect.any(FormData),
    )
  })
})
