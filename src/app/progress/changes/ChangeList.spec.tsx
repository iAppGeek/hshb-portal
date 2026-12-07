import { render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'

import type { ProgressChange } from '@/db'

import ChangeList from './ChangeList'

vi.mock('next/link', () => ({
  default: ({
    children,
    href,
  }: {
    children: React.ReactNode
    href: string
  }) => <a href={href}>{children}</a>,
}))

function change(overrides: Partial<ProgressChange>): ProgressChange {
  return {
    id: 'a1',
    action: 'update',
    entity: 'behaviour_point',
    entity_id: 'p1',
    details: {
      student_id: 's1',
      class_id: 'c1',
      changes: { category_id: { from: 'cat1', to: 'cat2' } },
    },
    staff_id: 'me',
    staff_name: 'Tom Teacher',
    created_at: '2026-12-05T10:00:00.000Z',
    student_id: 's1',
    student_name: 'Eleni P',
    class_id: 'c1',
    class_name: 'Alpha',
    ...overrides,
  }
}

describe('ChangeList', () => {
  it('describes a change with its student, class, lines and who', () => {
    render(
      <ChangeList
        changes={[change({})]}
        names={{ cat1: 'Kindness', cat2: 'Off task' }}
      />,
    )
    expect(screen.getByText('Changed')).toBeTruthy()
    expect(screen.getByText('Eleni P').getAttribute('href')).toBe(
      '/progress/c1/students/s1',
    )
    expect(screen.getByText('Alpha')).toBeTruthy()
    expect(screen.getByText('Category: Kindness → Off task')).toBeTruthy()
    expect(screen.getByText(/Tom Teacher,/)).toBeTruthy()
  })

  it('shows a deleted entry, and a setting with no student or class', () => {
    render(
      <ChangeList
        changes={[
          change({
            id: 'a2',
            action: 'delete',
            entity: 'student_note',
            details: { body: 'Gone' },
            class_id: null,
            class_name: null,
            student_id: null,
            student_name: null,
          }),
          change({
            id: 'a3',
            action: 'create',
            entity: 'behaviour_category',
            details: { name: 'Teamwork' },
            student_id: null,
            student_name: null,
            class_id: null,
            class_name: null,
            staff_name: null,
          }),
        ]}
        names={{}}
      />,
    )
    expect(screen.getByText('Deleted')).toBeTruthy()
    expect(screen.getByText('Note: Gone')).toBeTruthy()
    expect(screen.getByText('Behaviour category')).toBeTruthy()
    expect(screen.getByText('Name: Teamwork')).toBeTruthy()
    expect(screen.getByText(/Unknown,/)).toBeTruthy()
  })

  it('does not link a student whose class was removed', () => {
    render(
      <ChangeList
        changes={[change({ class_id: null, class_name: null })]}
        names={{}}
      />,
    )
    expect(screen.getByText(/Eleni P/)).toBeTruthy()
    expect(screen.queryByRole('link')).toBeNull()
  })

  it('says so when nothing matches', () => {
    render(<ChangeList changes={[]} names={{}} />)
    expect(screen.getByText('No changes match these filters.')).toBeTruthy()
  })
})
