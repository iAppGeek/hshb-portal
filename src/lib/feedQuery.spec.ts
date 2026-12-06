import { describe, expect, it } from 'vitest'

import { feedPageHref, parseFeedQuery } from './feedQuery'

const ID = '30000000-0000-0000-0000-000000000001'

describe('parseFeedQuery', () => {
  it('keeps known types, ids and dates', () => {
    expect(
      parseFeedQuery({
        type: 'skill_grade',
        student: ID,
        class: ID,
        from: '2026-09-01',
        to: '2026-12-31',
        by: ID,
        page: '3',
      }),
    ).toEqual({
      types: ['skill_grade'],
      studentId: ID,
      classId: ID,
      from: '2026-09-01',
      to: '2026-12-31',
      recordedBy: ID,
      page: 3,
    })
  })

  it('drops anything else', () => {
    expect(
      parseFeedQuery({
        type: 'students',
        student: "x' or 1=1",
        from: 'yesterday',
        page: '-2',
      }),
    ).toEqual({
      types: undefined,
      studentId: undefined,
      classId: undefined,
      from: undefined,
      to: undefined,
      recordedBy: undefined,
      page: 1,
    })
  })
})

describe('feedPageHref', () => {
  it('keeps the filters and sets the page', () => {
    expect(
      feedPageHref({ tab: 'activity', type: 'skill_grade', page: '2' }, 3),
    ).toBe('?tab=activity&type=skill_grade&page=3')
    expect(feedPageHref({ tab: 'activity', student: '' }, 1)).toBe(
      '?tab=activity',
    )
  })
})
