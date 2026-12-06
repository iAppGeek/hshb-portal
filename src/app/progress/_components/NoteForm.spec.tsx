import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'

import NoteForm from './NoteForm'

describe('NoteForm', () => {
  it('submits a note and shows a returned error', async () => {
    const action = vi.fn().mockResolvedValue({ error: 'Too late' })
    const onCancel = vi.fn()
    render(
      <NoteForm
        classId="c"
        studentId="s"
        date="2026-12-05"
        action={action}
        onSaved={vi.fn()}
        onCancel={onCancel}
      />,
    )
    fireEvent.change(screen.getByLabelText(/Note/), {
      target: { value: 'Read well' },
    })
    fireEvent.submit(
      screen.getByRole('button', { name: 'Save note' }).closest('form')!,
    )
    expect(await screen.findByText('Too late')).toBeTruthy()
    const fd = action.mock.calls[0][0] as FormData
    expect(fd.get('kind')).toBe('general')
    expect(fd.get('noted_on')).toBe('2026-12-05')
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(onCancel).toHaveBeenCalled()
  })
})
