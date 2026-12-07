import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import {
  deleteEntryAction,
  getEntryHistoryAction,
  undoEntriesAction,
} from '../actions'

import { timelineEntry } from './fixtures'
import Timeline from './Timeline'

const refresh = vi.fn()
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh }) }))
vi.mock('../actions', () => ({
  deleteEntryAction: vi.fn(),
  getEntryHistoryAction: vi.fn(),
  undoEntriesAction: vi.fn(),
  updatePointAction: vi.fn(),
  updateGradeAction: vi.fn(),
  updateNoteAction: vi.fn(),
}))

const RANGE = { min: '2026-09-01', max: '2026-12-05' }

function renderTimeline(
  entries = [timelineEntry()],
  role: 'teacher' | 'admin' = 'teacher',
): void {
  render(
    <Timeline
      classId="c1"
      actor={{ staffId: 'me', role }}
      entries={entries}
      names={{ cat1: 'Kindness', cat2: 'Off task' }}
      categories={[
        { id: 'cat1', name: 'Kindness' },
        { id: 'cat2', name: 'Off task' },
      ]}
      dateRange={RANGE}
    />,
  )
}

beforeEach(() => {
  vi.clearAllMocks()
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date('2026-12-05T10:02:00Z'))
})

afterEach(() => {
  vi.useRealTimers()
})

describe('Timeline', () => {
  it('says so when there is nothing yet', () => {
    renderTimeline([])
    expect(screen.getByText('Nothing recorded yet.')).toBeTruthy()
  })

  it('shows who added and edited each entry, and its other class', () => {
    renderTimeline([
      timelineEntry({
        updated_by: 'adm',
        updated_by_name: 'Alice Admin',
        updated_at: '2026-12-07T09:10:00.000Z',
      }),
      timelineEntry({
        id: 'p2',
        class_id: 'c2',
        class_name: 'Beta',
        can_edit: false,
      }),
    ])
    expect(
      screen.getByText(
        'Added by Tom Teacher, 05/12/2026, 10:00 · Edited by Alice Admin, 07/12/2026, 09:10',
      ),
    ).toBeTruthy()
    expect(screen.getByText('Beta')).toBeTruthy()
    expect(screen.getAllByRole('button', { name: 'Edit' })).toHaveLength(1)
  })

  it('undoes a new entry and refreshes', async () => {
    vi.mocked(undoEntriesAction).mockResolvedValue({ data: { ids: ['p1'] } })
    renderTimeline()
    fireEvent.click(screen.getByRole('button', { name: 'Undo +1 Kindness' }))
    await waitFor(() => expect(refresh).toHaveBeenCalled())
    expect(undoEntriesAction).toHaveBeenCalledWith('behaviour_point', ['p1'])
  })

  it('deletes after confirming, and shows an error', async () => {
    vi.spyOn(window, 'confirm').mockReturnValue(true)
    vi.mocked(deleteEntryAction).mockResolvedValue({ error: 'Not allowed' })
    renderTimeline()
    fireEvent.click(screen.getByRole('button', { name: 'Delete' }))
    expect(await screen.findByText('Not allowed')).toBeTruthy()
    expect(deleteEntryAction).toHaveBeenCalledWith('behaviour_point', 'p1')
  })

  it('opens the edit form', () => {
    renderTimeline()
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }))
    expect((screen.getByLabelText(/Category/) as HTMLSelectElement).value).toBe(
      'cat1',
    )
  })

  it('loads the history once, with names and old → new values', async () => {
    vi.mocked(getEntryHistoryAction).mockResolvedValue({
      data: [
        {
          id: 'a2',
          action: 'update',
          details: { changes: { category_id: { from: 'cat1', to: 'cat2' } } },
          staff_id: 'adm',
          staff_name: 'Alice Admin',
          created_at: '2026-12-07T09:10:00.000Z',
        },
        {
          id: 'a1',
          action: 'create',
          details: { category_id: 'cat1', value: 1 },
          staff_id: 'me',
          staff_name: 'Tom Teacher',
          created_at: '2026-12-05T10:00:00.000Z',
        },
      ],
    })
    renderTimeline()
    fireEvent.click(screen.getByRole('button', { name: 'History' }))
    expect(
      await screen.findByText('Category: Kindness → Off task'),
    ).toBeTruthy()
    expect(
      screen.getByText('Changed by Alice Admin, 07/12/2026, 09:10'),
    ).toBeTruthy()
    // The entry's own line and its first history row.
    expect(
      screen.getAllByText('Added by Tom Teacher, 05/12/2026, 10:00'),
    ).toHaveLength(2)
    expect(getEntryHistoryAction).toHaveBeenCalledWith(
      'behaviour_point',
      'p1',
      'c1',
    )
    fireEvent.click(screen.getByRole('button', { name: 'History' }))
    fireEvent.click(screen.getByRole('button', { name: 'History' }))
    expect(getEntryHistoryAction).toHaveBeenCalledTimes(1)
  })

  it('asks for an entry’s history in its own class when no class page is shown', async () => {
    vi.mocked(getEntryHistoryAction).mockResolvedValue({ data: [] })
    render(
      <Timeline
        actor={{ staffId: 'me', role: 'admin' }}
        entries={[timelineEntry({ class_id: 'c2', class_name: 'Beta' })]}
        names={{}}
        categories={[]}
        dateRange={null}
      />,
    )
    expect(screen.getByText('Beta')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'History' }))
    await waitFor(() =>
      expect(getEntryHistoryAction).toHaveBeenCalledWith(
        'behaviour_point',
        'p1',
        'c2',
      ),
    )
  })
})
