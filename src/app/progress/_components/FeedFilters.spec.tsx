import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'

import FeedFilters from './FeedFilters'

describe('FeedFilters', () => {
  it('is a GET form keeping the tab, with the chosen values', () => {
    const { container } = render(
      <FeedFilters
        action="/progress/c1"
        keep={{ tab: 'activity' }}
        values={{ type: 'student_note', by: 's1' }}
        students={[{ id: 'st', first_name: 'Eleni', last_name: 'P' }]}
        recorders={[{ id: 's1', first_name: 'Tom', last_name: 'Teacher' }]}
      />,
    )
    const form = container.querySelector('form')!
    expect(form.getAttribute('method')).toBe('get')
    expect(form.getAttribute('action')).toBe('/progress/c1')
    expect(
      (container.querySelector('input[name="tab"]') as HTMLInputElement).value,
    ).toBe('activity')
    expect((screen.getByLabelText('Type') as HTMLSelectElement).value).toBe(
      'student_note',
    )
    expect(
      (screen.getByLabelText('Recorded by') as HTMLSelectElement).value,
    ).toBe('s1')
    expect(screen.getByRole('option', { name: 'P, Eleni' })).toBeTruthy()
    expect(screen.queryByLabelText('Class')).toBeNull()
  })

  it('offers a class filter when given classes', () => {
    render(
      <FeedFilters
        action="/progress"
        keep={{ view: 'activity' }}
        values={{}}
        recorders={[]}
        classes={[{ id: 'c1', name: 'Alpha' }]}
      />,
    )
    expect(screen.getByRole('option', { name: 'Alpha' })).toBeTruthy()
    expect(screen.queryByLabelText('Student')).toBeNull()
  })
})
