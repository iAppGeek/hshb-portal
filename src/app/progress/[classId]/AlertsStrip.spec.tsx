import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'

import AlertsStrip from './AlertsStrip'

const EMPTY = { allergies: [], noPhotos: [], leavesAlone: [], birthdays: [] }

describe('AlertsStrip', () => {
  it('shows nothing when there is nothing to know', () => {
    const { container } = render(<AlertsStrip alerts={EMPTY} />)
    expect(container.innerHTML).toBe('')
  })

  it('shows a count for each alert, expanding to names', () => {
    render(
      <AlertsStrip
        alerts={{
          ...EMPTY,
          allergies: [{ id: 'a', name: 'Eleni P', allergy: 'Nuts' }],
          leavesAlone: [
            { id: 'b', name: 'Nikos K' },
            { id: 'c', name: 'Maria S' },
          ],
          birthdays: [
            { id: 'd', name: 'Kostas T', on: '2026-12-05', today: true },
            { id: 'e', name: 'Anna Z', on: '2026-12-03', today: false },
          ],
        }}
      />,
    )
    expect(screen.getByText('Allergies 1')).toBeTruthy()
    expect(screen.getByText('Nuts', { exact: false })).toBeTruthy()
    expect(screen.getByText('Leaves alone 2')).toBeTruthy()
    expect(screen.queryByText(/No photos/)).toBeNull()
    expect(screen.getByText('today', { exact: false })).toBeTruthy()
    expect(screen.getByText('Thursday 3 Dec', { exact: false })).toBeTruthy()
  })
})
