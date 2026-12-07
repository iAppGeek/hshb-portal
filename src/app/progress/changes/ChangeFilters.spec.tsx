import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'

import ChangeFilters from './ChangeFilters'

describe('ChangeFilters', () => {
  it('is a GET form with every filter and the chosen values', () => {
    const { container } = render(
      <ChangeFilters
        values={{
          by: 's1',
          student: 'st1',
          type: 'behaviour_category',
          action: 'delete',
        }}
        staff={[{ id: 's1', first_name: 'Tom', last_name: 'Teacher' }]}
        classes={[{ id: 'c1', name: 'Alpha', year: '2025-26' }]}
        students={[{ id: 'st1', first_name: 'Eleni', last_name: 'P' }]}
      />,
    )
    const form = container.querySelector('form')!
    expect(form.getAttribute('method')).toBe('get')
    expect(form.getAttribute('action')).toBe('/progress/changes')
    expect((screen.getByLabelText('Staff') as HTMLSelectElement).value).toBe(
      's1',
    )
    expect((screen.getByLabelText('Student') as HTMLSelectElement).value).toBe(
      'st1',
    )
    expect(screen.getByRole('option', { name: 'P, Eleni' })).toBeTruthy()
    expect((screen.getByLabelText('Type') as HTMLSelectElement).value).toBe(
      'behaviour_category',
    )
    expect((screen.getByLabelText('Action') as HTMLSelectElement).value).toBe(
      'delete',
    )
    expect(
      screen.getByRole('option', { name: 'Behaviour category' }),
    ).toBeTruthy()
    expect(screen.getByRole('option', { name: 'Test marks' })).toBeTruthy()
    expect(screen.getByRole('option', { name: 'Alpha (2025-26)' })).toBeTruthy()
    expect(screen.getByLabelText('From')).toBeTruthy()
    expect(screen.getByLabelText('To')).toBeTruthy()
  })
})
