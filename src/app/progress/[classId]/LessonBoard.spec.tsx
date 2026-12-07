import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { awardPointsAction, undoEntriesAction } from '../actions'

import LessonBoard, { type BoardStudent } from './LessonBoard'

vi.mock('../actions', () => ({
  awardPointsAction: vi.fn(),
  undoEntriesAction: vi.fn(),
  recordGradeAction: vi.fn(),
  addNoteAction: vi.fn(),
  addTargetAction: vi.fn(),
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

const STUDENTS: BoardStudent[] = [
  {
    id: 's1',
    first_name: 'Eleni',
    last_name: 'Papadopoulou',
    allergy: true,
    noPhoto: false,
    birthday: false,
  },
  {
    id: 's2',
    first_name: 'Nikos',
    last_name: 'Kostas',
    allergy: false,
    noPhoto: true,
    birthday: true,
  },
]

const CATEGORIES = [
  { id: 'kind', name: 'Kindness', kind: 'positive' as const },
  { id: 'off', name: 'Off task', kind: 'negative' as const },
]

function point(
  id: string,
  studentId: string,
  value: number,
): {
  id: string
  student_id: string
  class_id: string
  occurred_on: string
  category_id: string
  value: number
  note: null
  source: 'portal'
  created_by: string
  updated_by: null
  created_at: string
  updated_at: string
} {
  return {
    id,
    student_id: studentId,
    class_id: 'c1',
    occurred_on: '2026-12-05',
    category_id: value > 0 ? 'kind' : 'off',
    value,
    note: null,
    source: 'portal',
    created_by: 'me',
    updated_by: null,
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
  }
}

function renderBoard(canRecord = true): void {
  render(
    <LessonBoard
      classId="c1"
      date="2026-12-05"
      canRecord={canRecord}
      actor={{ staffId: 'me', role: 'teacher' }}
      students={STUDENTS}
      totals={{ s1: { positive: 2, negative: 0 } }}
      categories={CATEGORIES}
      skills={[]}
      classScale="expectations"
      entries={[]}
    />,
  )
}

function tile(name: string): HTMLElement {
  return screen.getByText(name).closest('button')!
}

beforeEach(() => {
  vi.clearAllMocks()
})

describe('LessonBoard', () => {
  it('shows each student with the day’s points and alert markers', () => {
    renderBoard()
    expect(within(tile('Eleni P.')).getByLabelText('2 positive')).toBeTruthy()
    expect(within(tile('Eleni P.')).getByText('allergy')).toBeTruthy()
    expect(within(tile('Nikos K.')).getByText('no photos')).toBeTruthy()
    expect(within(tile('Nikos K.')).getByText('birthday')).toBeTruthy()
  })

  it('awards a point from a tile, updates it, and offers Undo', async () => {
    vi.mocked(awardPointsAction).mockResolvedValue({
      data: [point('p1', 's1', 1)],
    })
    renderBoard()

    fireEvent.click(tile('Eleni P.'))
    fireEvent.change(screen.getByLabelText('Note (optional)'), {
      target: { value: 'Shared' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Kindness' }))

    expect(
      await screen.findByText(
        '+1 Kindness for Eleni P.',
        {},
        { timeout: 5000 },
      ),
    ).toBeTruthy()
    const fd = vi.mocked(awardPointsAction).mock.calls[0][0]
    expect(fd.getAll('student_ids')).toEqual(['s1'])
    expect(fd.get('category_id')).toBe('kind')
    expect(fd.get('note')).toBe('Shared')
    expect(fd.get('occurred_on')).toBe('2026-12-05')
    expect(within(tile('Eleni P.')).getByLabelText('3 positive')).toBeTruthy()
    expect(screen.queryByTestId('quick-entry')).toBeNull()

    vi.mocked(undoEntriesAction).mockResolvedValue({ data: { ids: ['p1'] } })
    // The toast can render while the award transition is still pending (its
    // button then reads "Undoing…"), so wait for the button to settle.
    fireEvent.click(
      await screen.findByRole('button', { name: 'Undo' }, { timeout: 5000 }),
    )
    await waitFor(() =>
      expect(
        within(tile('Eleni P.')).getByLabelText('2 positive'),
      ).toBeTruthy(),
    )
    expect(undoEntriesAction).toHaveBeenCalledWith('behaviour_point', ['p1'])
    expect(screen.queryByRole('status')).toBeNull()
  })

  it('gives several selected students a point at once', async () => {
    vi.mocked(awardPointsAction).mockResolvedValue({
      data: [point('p1', 's1', -1), point('p2', 's2', -1)],
    })
    renderBoard()

    fireEvent.click(screen.getByRole('button', { name: 'Select' }))
    fireEvent.click(tile('Eleni P.'))
    fireEvent.click(tile('Nikos K.'))
    expect(tile('Nikos K.').getAttribute('aria-pressed')).toBe('true')
    fireEvent.click(screen.getByRole('button', { name: 'Give points (2)' }))
    expect(screen.getByText('2 students')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Off task' }))

    expect(
      await screen.findByText(
        '−1 Off task for 2 students',
        {},
        { timeout: 5000 },
      ),
    ).toBeTruthy()
    expect(
      vi.mocked(awardPointsAction).mock.calls[0][0].getAll('student_ids'),
    ).toEqual(['s1', 's2'])
    expect(within(tile('Nikos K.')).getByLabelText('1 needs work')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Select' })).toBeTruthy()
  })

  it('awards the whole class', () => {
    vi.mocked(awardPointsAction).mockResolvedValue({ data: [] })
    renderBoard()
    fireEvent.click(screen.getByRole('button', { name: 'Whole class' }))
    expect(screen.getByText('2 students')).toBeTruthy()
  })

  it('shows an error the action returns, in the sheet', async () => {
    vi.mocked(awardPointsAction).mockResolvedValue({
      error: 'You can’t record progress for this class.',
    })
    renderBoard()
    fireEvent.click(tile('Eleni P.'))
    fireEvent.click(screen.getByRole('button', { name: 'Kindness' }))
    expect(
      await screen.findByText(
        'You can’t record progress for this class.',
        {},
        { timeout: 5000 },
      ),
    ).toBeTruthy()
  })

  it('offers no recording when view only', () => {
    renderBoard(false)
    expect(screen.queryByRole('button', { name: 'Select' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Whole class' })).toBeNull()
    fireEvent.click(tile('Eleni P.'))
    expect(screen.queryByRole('button', { name: 'Kindness' })).toBeNull()
    expect(screen.getByText('Nothing yet.')).toBeTruthy()
  })
})
