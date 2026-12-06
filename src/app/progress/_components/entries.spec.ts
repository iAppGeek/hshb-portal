import { describe, expect, it } from 'vitest'

import { entryHeadline, gradeEntry, noteEntry, pointEntry } from './entries'

const BASE = {
  id: 'e1',
  student_id: 's1',
  class_id: 'c1',
  created_by: 'staff',
  created_at: '2026-12-05T10:00:00Z',
}

describe('board entries', () => {
  it('builds and describes a point', () => {
    const plus = pointEntry(
      { ...BASE, occurred_on: '2026-12-05', value: 1, note: 'Shared' },
      'Kindness',
    )
    expect(plus).toMatchObject({
      entity: 'behaviour_point',
      date: '2026-12-05',
      title: 'Kindness',
      detail: 'Shared',
    })
    expect(entryHeadline(plus)).toBe('+1 Kindness')
    expect(entryHeadline({ ...plus, value: -1, title: 'Off task' })).toBe(
      '−1 Off task',
    )
  })

  it('builds and describes a grade on its scale', () => {
    const grade = gradeEntry(
      {
        ...BASE,
        assessed_on: '2026-12-05',
        scale: 'a_level',
        grade: 6,
        comment: null,
      },
      'Writing',
    )
    expect(grade).toMatchObject({ entity: 'skill_grade', value: 6 })
    expect(entryHeadline(grade)).toBe('Writing: A*')
  })

  it('builds and describes a note', () => {
    const note = noteEntry({
      ...BASE,
      noted_on: '2026-12-05',
      kind: 'handover',
      body: 'Ready',
    })
    expect(note).toMatchObject({ entity: 'student_note', detail: 'Ready' })
    expect(entryHeadline(note)).toBe('Handover note')
  })
})
