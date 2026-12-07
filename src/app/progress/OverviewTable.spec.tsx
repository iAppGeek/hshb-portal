import { render, screen, within } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'

import type { ProgressOverviewRow } from '@/db'

import OverviewTable from './OverviewTable'

vi.mock('next/link', () => ({
  default: ({
    children,
    href,
  }: {
    children: React.ReactNode
    href: string
  }) => <a href={href}>{children}</a>,
}))

function row(overrides: Partial<ProgressOverviewRow>): ProgressOverviewRow {
  return {
    class_id: 'a',
    class_name: 'Alpha',
    year_group: 'Year 1',
    teacher: { first_name: 'Tom', last_name: 'Teacher', display_name: null },
    active: true,
    students: 2,
    positive: 5,
    negative: 1,
    homework_set: 3,
    homework_marked: 2,
    tests: 1,
    graded_percent: 50,
    last_entry_at: '2026-12-05T10:30:00.000Z',
    ...overrides,
  }
}

describe('OverviewTable', () => {
  it('shows a class’s counts and links to it', () => {
    render(<OverviewTable rows={[row({})]} />)
    const cells = within(screen.getAllByRole('row')[1])
    expect(cells.getByText('Alpha').getAttribute('href')).toBe('/progress/a')
    expect(cells.getByText('Tom Teacher')).toBeTruthy()
    expect(cells.getByText('+5')).toBeTruthy()
    expect(cells.getByText('−1')).toBeTruthy()
    expect(cells.getByText('2 marked of 3 set')).toBeTruthy()
    expect(cells.getByText('50%')).toBeTruthy()
    expect(cells.getByText(/5 Dec 2026|05\/12\/2026|Dec/)).toBeTruthy()
  })

  it('prefers the teacher’s display name', () => {
    render(
      <OverviewTable
        rows={[
          row({
            teacher: {
              first_name: 'Thomas',
              last_name: 'Teacher',
              display_name: 'Mr T',
            },
          }),
        ]}
      />,
    )
    expect(screen.getByText('Mr T')).toBeTruthy()
  })

  it('shows dashes for a class with nothing recorded', () => {
    render(
      <OverviewTable
        rows={[
          row({
            teacher: null,
            active: false,
            students: 0,
            homework_set: 0,
            graded_percent: null,
            last_entry_at: null,
          }),
        ]}
      />,
    )
    const cells = within(screen.getAllByRole('row')[1])
    expect(cells.getByText('(completed)')).toBeTruthy()
    expect(cells.getAllByText('—')).toHaveLength(4)
  })

  it('says so when there are no classes', () => {
    render(<OverviewTable rows={[]} />)
    expect(screen.getByText('No classes to show.')).toBeTruthy()
  })
})
