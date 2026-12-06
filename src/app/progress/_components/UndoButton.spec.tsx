import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'

import UndoButton from './UndoButton'

describe('UndoButton', () => {
  it('counts down the time left to undo', () => {
    const onUndo = vi.fn()
    render(
      <UndoButton
        createdAt="2026-12-05T10:00:00Z"
        now={new Date('2026-12-05T10:01:48Z')}
        label="+1 Kindness"
        onUndo={onUndo}
      />,
    )
    const button = screen.getByRole('button', { name: 'Undo +1 Kindness' })
    expect(button.textContent).toBe('Undo 3:12')
    fireEvent.click(button)
    expect(onUndo).toHaveBeenCalled()
  })

  it('disappears once five minutes have passed', () => {
    const { container } = render(
      <UndoButton
        createdAt="2026-12-05T10:00:00Z"
        now={new Date('2026-12-05T10:05:00Z')}
        label="x"
        onUndo={vi.fn()}
      />,
    )
    expect(container.innerHTML).toBe('')
  })
})
