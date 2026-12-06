import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'

import type { BoardEntry } from '../_components/entries'

import QuickEntrySheet from './QuickEntrySheet'

vi.mock('../actions', () => ({
  recordGradeAction: vi.fn(),
  addNoteAction: vi.fn(),
  addTargetAction: vi.fn(),
}))
vi.mock('next/link', () => ({
  default: ({
    children,
    href,
  }: {
    children: React.ReactNode
    href: string
  }) => <a href={href}>{children}</a>,
}))

const STUDENT = {
  id: 's1',
  first_name: 'Eleni',
  last_name: 'Papadopoulou',
  allergy: false,
  noPhoto: false,
  birthday: false,
}

function entry(overrides: Partial<BoardEntry>): BoardEntry {
  return {
    entity: 'behaviour_point',
    id: 'p1',
    student_id: 's1',
    class_id: 'c1',
    date: '2026-12-05',
    title: 'Kindness',
    value: 1,
    scale: null,
    detail: null,
    created_by: 'me',
    created_at: new Date().toISOString(),
    ...overrides,
  }
}

function renderSheet(
  props: Partial<Parameters<typeof QuickEntrySheet>[0]> = {},
): Parameters<typeof QuickEntrySheet>[0] {
  const all: Parameters<typeof QuickEntrySheet>[0] = {
    classId: 'c1',
    date: '2026-12-05',
    students: [STUDENT],
    canRecord: true,
    actor: { staffId: 'me', role: 'teacher' },
    categories: [{ id: 'k', name: 'Kindness', kind: 'positive' }],
    skills: [{ id: 'r', name: 'Reading', kind: 'attainment' }],
    classScale: 'expectations',
    entries: [],
    isPending: false,
    error: null,
    onAward: vi.fn(),
    onUndo: vi.fn(),
    onGraded: vi.fn(),
    onNoted: vi.fn(),
    onTargeted: vi.fn(),
    onClose: vi.fn(),
    ...props,
  }
  render(<QuickEntrySheet {...all} />)
  return all
}

describe('QuickEntrySheet', () => {
  it('links to the student’s page and the incident form', () => {
    renderSheet()
    expect(screen.getByText('Profile ▸').getAttribute('href')).toBe(
      '/progress/c1/students/s1',
    )
    expect(screen.getByText('Report incident ▸').getAttribute('href')).toBe(
      '/incidents/new?type=behaviour&studentId=s1',
    )
  })

  it('lists the student’s entries for the day, with Undo on mine', () => {
    const props = renderSheet({
      entries: [
        entry({ id: 'mine' }),
        entry({ id: 'theirs', created_by: 'other', title: 'Effort' }),
        entry({ id: 'else', student_id: 's2', title: 'Unkind' }),
      ],
    })
    expect(screen.getByText('+1 Effort')).toBeTruthy()
    expect(screen.queryByText('+1 Unkind')).toBeNull()
    const undo = screen.getAllByRole('button', { name: /^Undo/ })
    expect(undo).toHaveLength(1)
    fireEvent.click(undo[0])
    expect(props.onUndo).toHaveBeenCalledWith('behaviour_point', ['mine'])
  })

  it('opens the grade and note forms', () => {
    renderSheet()
    fireEvent.click(screen.getByRole('button', { name: 'Grade' }))
    expect(screen.getByRole('button', { name: 'Save grade' })).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
    fireEvent.click(screen.getByRole('button', { name: 'Note' }))
    expect(screen.getByRole('button', { name: 'Save note' })).toBeTruthy()
  })

  it('offers only points to a group', () => {
    renderSheet({
      students: [STUDENT, { ...STUDENT, id: 's2', first_name: 'Nikos' }],
    })
    expect(screen.getByText('2 students')).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Grade' })).toBeNull()
    expect(screen.queryByText('Recorded this day')).toBeNull()
  })
})
