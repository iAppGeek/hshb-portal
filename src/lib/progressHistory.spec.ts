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

describe('historyLines for homework and tests', () => {
  it('names a homework mark’s status and note', () => {
    expect(
      historyLines(
        'create',
        {
          student_id: 's',
          homework_id: 'h',
          status: 'not_completed',
          note: 'Away',
        },
        {},
        null,
        'homework_record',
      ),
    ).toEqual(['Status: Not completed', 'Note: Away'])
    expect(
      historyLines(
        'update',
        { changes: { status: { from: 'late', to: 'completed' } } },
        {},
        null,
        'homework_record',
      ),
    ).toEqual(['Status: Late → Completed'])
  })

  it('describes homework itself', () => {
    expect(
      historyLines(
        'create',
        {
          class_id: 'c',
          title: 'Spelling',
          description: null,
          set_on: '2026-12-05',
          due_on: '2026-12-12',
        },
        {},
        null,
        'homework',
      ),
    ).toEqual([
      'Title: Spelling',
      'Description: —',
      'Set on: 5 Dec 2026',
      'Due on: 12 Dec 2026',
    ])
  })

  it('describes a test and its marks', () => {
    expect(
      historyLines(
        'create',
        {
          title: 'Unit 1',
          held_on: '2026-12-05',
          kind: 'end_of_term',
          max_mark: '40',
        },
        {},
        null,
        'assessment',
      ),
    ).toEqual([
      'Title: Unit 1',
      'Date: 5 Dec 2026',
      'Type: End of term',
      'Out of: 40',
    ])
    expect(
      historyLines(
        'update',
        {
          changes: {
            mark: { from: '18', to: '20' },
            absent: { from: true, to: false },
          },
        },
        {},
        null,
        'assessment_result',
      ),
    ).toEqual(['Mark: 18 → 20', 'Absent: Yes → No'])
  })
})

describe('historyLines for targets and settings', () => {
  it('labels a target’s body and status', () => {
    expect(
      historyLines(
        'create',
        {
          set_on: '2026-12-05',
          body: 'Speak up',
          status: 'open',
          closed_on: null,
        },
        {},
        null,
        'student_target',
      ),
    ).toEqual([
      'Set on: 5 Dec 2026',
      'Target: Speak up',
      'Status: Open',
      'Closed on: —',
    ])
    expect(
      historyLines(
        'update',
        {
          changes: {
            status: { from: 'open', to: 'achieved' },
            closed_on: { from: null, to: '2026-12-06' },
          },
        },
        {},
        null,
        'student_target',
      ),
    ).toEqual(['Status: Open → Achieved', 'Closed on: — → 6 Dec 2026'])
  })

  it('describes a review period and a setting', () => {
    expect(
      historyLines(
        'create',
        {
          academic_year_id: 'y',
          name: 'Autumn',
          start_date: '2026-09-01',
          end_date: '2026-12-18',
        },
        {},
        null,
        'review_period',
      ),
    ).toEqual(['Name: Autumn', 'Starts: 1 Sept 2026', 'Ends: 18 Dec 2026'])
    expect(
      historyLines(
        'update',
        {
          changes: {
            active: { from: true, to: false },
            sort_order: { from: 1, to: 4 },
          },
        },
        {},
        null,
        'behaviour_category',
      ),
    ).toEqual(['Status: Active → Archived', 'Order: 1 → 4'])
    expect(
      historyLines(
        'create',
        { name: 'Teamwork', kind: 'positive', sort_order: 2, active: true },
        {},
        null,
        'behaviour_category',
      ),
    ).toEqual([
      'Name: Teamwork',
      'Kind: Positive',
      'Order: 2',
      'Status: Active',
    ])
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
