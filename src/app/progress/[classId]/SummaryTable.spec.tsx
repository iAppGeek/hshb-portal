import { fireEvent, render, screen, within } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'

import type { ClassSummaryRow } from '@/db'

import SummaryTable from './SummaryTable'

vi.mock('next/link', () => ({
  default: ({
    children,
    href,
  }: {
    children: React.ReactNode
    href: string
  }) => <a href={href}>{children}</a>,
}))

function row(overrides: Partial<ClassSummaryRow>): ClassSummaryRow {
  return {
    student_id: 's1',
    first_name: 'Eleni',
    last_name: 'Alpha',
    positive: 0,
    negative: 0,
    top_category: null,
    homework_done: 0,
    homework_counted: 0,
    grades: [],
    last_test_percent: null,
    open_targets: 0,
    last_note: null,
    ...overrides,
  }
}

const ROWS = [
  row({
    positive: 5,
    negative: 1,
    top_category: 'Kindness',
    homework_done: 3,
    homework_counted: 4,
    grades: [{ skill_id: 'r', grade: 3, scale: 'expectations', previous: 2 }],
    last_test_percent: 80,
    open_targets: 2,
    last_note: 'Lovely reading',
  }),
  row({
    student_id: 's2',
    first_name: 'Nikos',
    last_name: 'Beta',
    positive: 9,
  }),
]

function names(): string[] {
  return screen
    .getAllByRole('row')
    .slice(1)
    .map((r) => within(r).getAllByRole('cell')[0].textContent ?? '')
}

describe('SummaryTable', () => {
  it('shows each student’s summary, with the grade trend', () => {
    render(
      <SummaryTable
        classId="c1"
        rows={ROWS}
        skills={[{ id: 'r', name: 'Reading' }]}
      />,
    )
    expect(screen.getByText('75% (3/4)')).toBeTruthy()
    expect(screen.getByText('Exceeds expectations')).toBeTruthy()
    expect(screen.getByLabelText('up')).toBeTruthy()
    expect(screen.getByText('80%')).toBeTruthy()
    expect(screen.getByText('Lovely reading')).toBeTruthy()
    expect(screen.getByText('Alpha, Eleni').getAttribute('href')).toBe(
      '/progress/c1/students/s1',
    )
  })

  it('sorts by a column, highest first, and back', () => {
    render(<SummaryTable classId="c1" rows={ROWS} skills={[]} />)
    expect(names()).toEqual(['Alpha, Eleni', 'Beta, Nikos'])
    fireEvent.click(screen.getByRole('button', { name: '+' }))
    expect(names()).toEqual(['Beta, Nikos', 'Alpha, Eleni'])
    fireEvent.click(screen.getByRole('button', { name: '+ ↓' }))
    expect(names()).toEqual(['Alpha, Eleni', 'Beta, Nikos'])
  })

  it('says when nobody was in the class', () => {
    render(<SummaryTable classId="c1" rows={[]} skills={[]} />)
    expect(
      screen.getByText('No students were in this class in this period.'),
    ).toBeTruthy()
  })
})
