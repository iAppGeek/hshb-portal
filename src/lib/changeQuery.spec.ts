import { describe, expect, it } from 'vitest'

import { parseChangeQuery } from './changeQuery'

const ID = '10000000-0000-0000-0000-000000000001'

describe('parseChangeQuery', () => {
  it('reads every known filter', () => {
    expect(
      parseChangeQuery({
        by: ID,
        class: ID,
        student: ID,
        type: 'behaviour_category',
        action: 'delete',
        from: '2026-10-01',
        to: '2026-10-31',
        page: '3',
      }),
    ).toEqual({
      staffId: ID,
      classId: ID,
      studentId: ID,
      entity: 'behaviour_category',
      action: 'delete',
      from: '2026-10-01',
      to: '2026-10-31',
      page: 3,
    })
  })

  it('drops anything unknown or malformed', () => {
    expect(
      parseChangeQuery({
        by: 'x',
        class: "1' or 1=1",
        student: 'x',
        type: 'students',
        action: 'drop',
        from: 'yesterday',
        to: '2026-1-1',
        page: '-2',
      }),
    ).toEqual({
      staffId: undefined,
      classId: undefined,
      studentId: undefined,
      entity: undefined,
      action: undefined,
      from: undefined,
      to: undefined,
      page: 1,
    })
  })

  it('starts on page 1', () => {
    expect(parseChangeQuery({}).page).toBe(1)
  })
})
