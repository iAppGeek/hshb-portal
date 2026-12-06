import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import SettingsList, { type SettingRow } from './SettingsList'

const refresh = vi.fn()
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh }) }))

const KINDS = [
  { value: 'positive', label: 'Positive' },
  { value: 'negative', label: 'Needs work' },
]

const ROWS: SettingRow[] = [
  { id: 'a', name: 'Effort', kind: 'positive', sort_order: 1, active: true },
  { id: 'b', name: 'Unkind', kind: 'negative', sort_order: 2, active: false },
]

function renderList(
  overrides: Partial<Parameters<typeof SettingsList>[0]> = {},
): {
  save: ReturnType<typeof vi.fn>
  setActive: ReturnType<typeof vi.fn>
  remove: ReturnType<typeof vi.fn>
} {
  const save = vi.fn().mockResolvedValue({ data: {} })
  const setActive = vi.fn().mockResolvedValue({ data: {} })
  const remove = vi.fn().mockResolvedValue({ data: {} })
  render(
    <SettingsList
      noun="category"
      rows={ROWS}
      kinds={KINDS}
      save={save}
      setActive={setActive}
      remove={remove}
      {...overrides}
    />,
  )
  return { save, setActive, remove }
}

beforeEach(() => {
  vi.clearAllMocks()
})

describe('SettingsList', () => {
  it('lists each row with its type, and marks archived ones', () => {
    renderList()
    expect(screen.getByText('Effort')).toBeTruthy()
    expect(screen.getByText('Needs work')).toBeTruthy()
    expect(screen.getByText('Archived')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Archive Effort' })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Restore Unkind' })).toBeTruthy()
  })

  it('archives a row and refreshes', async () => {
    const { setActive } = renderList()
    fireEvent.click(screen.getByRole('button', { name: 'Archive Effort' }))
    await waitFor(() => expect(refresh).toHaveBeenCalled())
    expect(setActive).toHaveBeenCalledWith('a', false)
  })

  it('shows why a delete failed', async () => {
    vi.spyOn(window, 'confirm').mockReturnValue(true)
    const remove = vi.fn().mockResolvedValue({
      error: 'This category already has points, so it can only be archived.',
    })
    renderList({ remove })
    fireEvent.click(screen.getByRole('button', { name: 'Delete Effort' }))
    expect(
      await screen.findByText(
        'This category already has points, so it can only be archived.',
      ),
    ).toBeTruthy()
    expect(refresh).not.toHaveBeenCalled()
  })

  it('does not delete when the confirmation is cancelled', () => {
    vi.spyOn(window, 'confirm').mockReturnValue(false)
    const { remove } = renderList()
    fireEvent.click(screen.getByRole('button', { name: 'Delete Effort' }))
    expect(remove).not.toHaveBeenCalled()
  })

  it('adds a row with the next order, then closes the form', async () => {
    const { save } = renderList()
    fireEvent.click(screen.getByRole('button', { name: 'Add category' }))
    expect((screen.getByLabelText(/Order/) as HTMLInputElement).value).toBe('3')
    fireEvent.change(screen.getByLabelText(/Name/), {
      target: { value: 'Teamwork' },
    })
    fireEvent.submit(
      screen.getByRole('button', { name: 'Add' }).closest('form')!,
    )
    await waitFor(() => expect(refresh).toHaveBeenCalled())
    expect(save).toHaveBeenCalledWith(null, expect.any(FormData))
    expect(screen.queryByLabelText(/Name/)).toBeNull()
  })

  it('edits a row in place', async () => {
    const { save } = renderList()
    fireEvent.click(screen.getByRole('button', { name: 'Edit Effort' }))
    expect((screen.getByLabelText(/Name/) as HTMLInputElement).value).toBe(
      'Effort',
    )
    fireEvent.submit(
      screen.getByRole('button', { name: 'Save' }).closest('form')!,
    )
    await waitFor(() =>
      expect(save).toHaveBeenCalledWith('a', expect.any(FormData)),
    )
  })
})
