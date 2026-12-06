import { act, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import UndoToast from './UndoToast'

beforeEach(() => {
  vi.useFakeTimers()
  vi.setSystemTime(new Date('2026-12-05T10:00:00Z'))
})

afterEach(() => {
  vi.useRealTimers()
})

describe('UndoToast', () => {
  it('offers Undo and closes itself after ten seconds', () => {
    const onUndo = vi.fn()
    const onClose = vi.fn()
    render(
      <UndoToast
        message="+1 Kindness for Eleni P."
        isPending={false}
        onUndo={onUndo}
        onClose={onClose}
      />,
    )
    expect(screen.getByRole('status').textContent).toContain(
      '+1 Kindness for Eleni P.',
    )
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }))
    expect(onUndo).toHaveBeenCalled()
    act(() => vi.advanceTimersByTime(9_999))
    expect(onClose).not.toHaveBeenCalled()
    act(() => vi.advanceTimersByTime(1))
    expect(onClose).toHaveBeenCalled()
  })

  it('can be dismissed', () => {
    const onClose = vi.fn()
    render(
      <UndoToast message="m" isPending onUndo={vi.fn()} onClose={onClose} />,
    )
    expect(
      (screen.getByRole('button', { name: 'Undoing…' }) as HTMLButtonElement)
        .disabled,
    ).toBe(true)
    fireEvent.click(screen.getByRole('button', { name: 'Dismiss' }))
    expect(onClose).toHaveBeenCalled()
  })
})
