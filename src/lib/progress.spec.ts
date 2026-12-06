import { describe, expect, it } from 'vitest'

import {
  choosePeriod,
  defaultGradingScale,
  gradeLabel,
  GRADING_SCALES,
  isRecordableDate,
  isValidGrade,
  pointValue,
  PROGRESS_ENTITIES,
  PROGRESS_ENTITY_LABELS,
  recordableRange,
  SCALE_GRADES,
  SCALE_RANGE,
  scaleForSkill,
  undoMsLeft,
  UNDO_WINDOW_MS,
  withinTeacherEditWindow,
} from './progress'

const YEAR = { start_date: '2026-09-01', end_date: '2027-07-31' }

describe('pointValue', () => {
  it('is +1 for positive and −1 for negative categories', () => {
    expect(pointValue('positive')).toBe(1)
    expect(pointValue('negative')).toBe(-1)
  })
})

describe('grading scales', () => {
  it('lists each scale lowest first, matching its range', () => {
    for (const scale of GRADING_SCALES) {
      const values = SCALE_GRADES[scale].map((g) => g.value)
      expect(values[0]).toBe(SCALE_RANGE[scale].min)
      expect(values.at(-1)).toBe(SCALE_RANGE[scale].max)
      expect(values).toEqual([...values].sort((a, b) => a - b))
    }
  })

  it('labels grades on each scale', () => {
    expect(gradeLabel('expectations', 2)).toBe('Meets expectations')
    expect(gradeLabel('gcse', 7)).toBe('7')
    expect(gradeLabel('a_level', 6)).toBe('A*')
    expect(gradeLabel('a_level', 0)).toBe('U')
    expect(gradeLabel('gcse', 42)).toBe('42')
  })

  it('accepts only whole grades within the scale', () => {
    expect(isValidGrade('expectations', 3)).toBe(true)
    expect(isValidGrade('expectations', 4)).toBe(false)
    expect(isValidGrade('expectations', 0)).toBe(false)
    expect(isValidGrade('gcse', 9)).toBe(true)
    expect(isValidGrade('gcse', 0)).toBe(false)
    expect(isValidGrade('a_level', 0)).toBe(true)
    expect(isValidGrade('a_level', 7)).toBe(false)
    expect(isValidGrade('gcse', 4.5)).toBe(false)
  })

  it('puts effort on the expectations scale in every class', () => {
    expect(scaleForSkill('effort', 'gcse')).toBe('expectations')
    expect(scaleForSkill('attainment', 'gcse')).toBe('gcse')
    expect(scaleForSkill('attainment', 'expectations')).toBe('expectations')
  })

  it('defaults a class scale from its stage', () => {
    expect(defaultGradingScale({ name: 'GCSE I' })).toBe('gcse')
    expect(defaultGradingScale({ name: 'A Level' })).toBe('a_level')
    expect(defaultGradingScale({ name: 'Year 4' })).toBe('expectations')
    expect(defaultGradingScale({ name: 'Adults', year_group: null })).toBe(
      'expectations',
    )
  })
})

describe('recordable dates', () => {
  it('runs from the year start to today during the year', () => {
    expect(recordableRange(YEAR, '2026-12-05')).toEqual({
      min: '2026-09-01',
      max: '2026-12-05',
    })
  })

  it('stops at the year end for a past year', () => {
    expect(recordableRange(YEAR, '2028-01-01')).toEqual({
      min: '2026-09-01',
      max: '2027-07-31',
    })
  })

  it('is empty for a year that has not started', () => {
    expect(recordableRange(YEAR, '2026-08-01')).toBeNull()
    expect(isRecordableDate('2026-08-01', YEAR, '2026-08-01')).toBe(false)
  })

  it('rejects future dates and dates outside the year', () => {
    expect(isRecordableDate('2026-12-05', YEAR, '2026-12-05')).toBe(true)
    expect(isRecordableDate('2026-09-01', YEAR, '2026-12-05')).toBe(true)
    expect(isRecordableDate('2026-12-06', YEAR, '2026-12-05')).toBe(false)
    expect(isRecordableDate('2026-08-31', YEAR, '2026-12-05')).toBe(false)
  })
})

describe('withinTeacherEditWindow', () => {
  it('allows edits up to 14 days after the lesson date', () => {
    expect(withinTeacherEditWindow('2026-12-01', '2026-12-15')).toBe(true)
    expect(withinTeacherEditWindow('2026-12-01', '2026-12-16')).toBe(false)
  })
})

describe('undoMsLeft', () => {
  const created = '2026-12-05T10:00:00.000Z'

  it('counts down from five minutes', () => {
    expect(undoMsLeft(created, new Date('2026-12-05T10:00:00.000Z'))).toBe(
      UNDO_WINDOW_MS,
    )
    expect(undoMsLeft(created, new Date('2026-12-05T10:04:00.000Z'))).toBe(
      60_000,
    )
  })

  it('is zero once the window has passed', () => {
    expect(undoMsLeft(created, new Date('2026-12-05T10:05:00.000Z'))).toBe(0)
    expect(undoMsLeft(created, new Date('2026-12-05T11:00:00.000Z'))).toBe(0)
  })
})

describe('choosePeriod', () => {
  const PERIODS = [
    {
      id: 'p1',
      name: 'Autumn review',
      start_date: '2026-09-01',
      end_date: '2026-12-18',
    },
  ]

  it('defaults to the year so far', () => {
    expect(
      choosePeriod({}, { ...YEAR, code: '2026-27' }, '2026-12-05', PERIODS),
    ).toEqual({
      key: 'year',
      from: '2026-09-01',
      to: '2026-12-05',
      label: '2026-27 so far',
    })
  })

  it('uses a review period by id', () => {
    expect(
      choosePeriod(
        { period: 'p1' },
        { ...YEAR, code: '2026-27' },
        '2026-12-05',
        PERIODS,
      ),
    ).toMatchObject({
      key: 'p1',
      from: '2026-09-01',
      to: '2026-12-18',
      label: 'Autumn review',
    })
  })

  it('keeps a custom range inside the year, and ignores a backwards one', () => {
    const y = { ...YEAR, code: '2026-27' }
    expect(
      choosePeriod(
        { period: 'custom', from: '2026-01-01', to: '2026-10-31' },
        y,
        '2026-12-05',
        [],
      ),
    ).toMatchObject({ key: 'custom', from: '2026-09-01', to: '2026-10-31' })
    expect(
      choosePeriod(
        { period: 'custom', from: '2026-11-01', to: '2026-10-01' },
        y,
        '2026-12-05',
        [],
      ).key,
    ).toBe('year')
    expect(choosePeriod({ period: 'nope' }, y, '2026-12-05', []).key).toBe(
      'year',
    )
  })

  it('stops at the year end for a past year', () => {
    expect(
      choosePeriod({}, { ...YEAR, code: '2026-27' }, '2028-01-01', []).to,
    ).toBe('2027-07-31')
  })
})

describe('PROGRESS_ENTITY_LABELS', () => {
  it('names every audited progress table', () => {
    expect(Object.keys(PROGRESS_ENTITY_LABELS).sort()).toEqual(
      Object.values(PROGRESS_ENTITIES).sort(),
    )
    expect(PROGRESS_ENTITY_LABELS.behaviour_category).toBe('Behaviour category')
  })
})
