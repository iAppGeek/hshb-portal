import { describe, expect, it } from 'vitest'

import { historyLines, historyVerb } from './progressHistory'

const NAMES = { cat1: 'Kindness', cat2: 'Off task', sk1: 'Reading' }

describe('historyLines', () => {
  it('describes an added point with names and dates', () => {
    expect(
      historyLines(
        'create',
        {
          student_id: 's',
          class_id: 'c',
          occurred_on: '2026-12-05',
          category_id: 'cat1',
          value: 1,
          note: null,
          source: 'portal',
        },
        NAMES,
      ),
    ).toEqual([
      'Date: 5 Dec 2026',
      'Category: Kindness',
      'Points: +1',
      'Note: —',
    ])
  })

  it('describes each changed field as old → new', () => {
    expect(
      historyLines(
        'update',
        {
          student_id: 's',
          changes: {
            category_id: { from: 'cat1', to: 'cat2' },
            value: { from: 1, to: -1 },
            note: { from: null, to: 'Shouting' },
          },
        },
        NAMES,
      ),
    ).toEqual([
      'Category: Kindness → Off task',
      'Points: +1 → −1',
      'Note: — → Shouting',
    ])
  })

  it('labels grades on the row’s scale, or the one given', () => {
    expect(
      historyLines(
        'delete',
        { skill_id: 'sk1', scale: 'a_level', grade: 5, undo: true },
        NAMES,
      ),
    ).toEqual(['Skill: Reading', 'Grade: A'])
    expect(
      historyLines(
        'update',
        { changes: { grade: { from: 1, to: 3 } } },
        NAMES,
        'expectations',
      ),
    ).toEqual(['Grade: Requires improvement → Exceeds expectations'])
  })

  it('names note kinds and copes with unknown ids and no details', () => {
    expect(
      historyLines('create', { kind: 'concern', body: 'Tired' }, {}),
    ).toEqual(['Kind: Concern', 'Note: Tired'])
    expect(historyLines('create', { category_id: 'gone' }, {})).toEqual([
      'Category: Unknown',
    ])
    expect(historyLines('create', null, {})).toEqual([])
  })
})

describe('historyLines for settings', () => {
  it('names an added or renamed setting', () => {
    expect(
      historyLines('create', { name: 'Teamwork', kind: 'positive' }, {}),
    ).toEqual(['Name: Teamwork', 'Kind: positive'])
    expect(
      historyLines('update', { changes: { name: { from: 'A', to: 'B' } } }, {}),
    ).toEqual(['Name: A → B'])
  })
})

describe('historyVerb', () => {
  it('names each action, telling an undo from a delete', () => {
    expect(historyVerb('create', {})).toBe('Added')
    expect(historyVerb('update', {})).toBe('Changed')
    expect(historyVerb('delete', {})).toBe('Deleted')
    expect(historyVerb('delete', { undo: true })).toBe('Undone')
  })
})
