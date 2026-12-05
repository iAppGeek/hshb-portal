import { describe, expect, it } from 'vitest'

import {
  countEmployedDays,
  employedOn,
  employmentNote,
  hasLeft,
  isPastRetention,
  retentionEndsOn,
  STAFF_RECORD_RETENTION_YEARS,
} from './staffLeavers'

describe('retentionEndsOn', () => {
  it('keeps records for six years', () => {
    expect(STAFF_RECORD_RETENTION_YEARS).toBe(6)
  })

  it('is the same calendar date six years after the leaving date', () => {
    expect(retentionEndsOn('2020-07-17')).toBe('2026-07-17')
    expect(retentionEndsOn('2019-12-31')).toBe('2025-12-31')
  })

  it('moves a 29 February leaving date to 1 March', () => {
    expect(retentionEndsOn('2024-02-29')).toBe('2030-03-01')
  })
})

describe('hasLeft', () => {
  it('is false with no leaving date', () => {
    expect(hasLeft(null, '2026-11-30')).toBe(false)
  })

  it('is false on and before the last working day, true after it', () => {
    expect(hasLeft('2026-11-30', '2026-11-29')).toBe(false)
    expect(hasLeft('2026-11-30', '2026-11-30')).toBe(false)
    expect(hasLeft('2026-11-30', '2026-12-01')).toBe(true)
  })
})

describe('employment days', () => {
  // Worked September to October, came back in December.
  const periods = [
    { started_on: '2026-09-01', left_on: '2026-10-31' },
    { started_on: '2026-12-01', left_on: null },
  ]

  it('covers the first and last days of each period, not the gap', () => {
    expect(employedOn(periods, '2026-08-31')).toBe(false)
    expect(employedOn(periods, '2026-09-01')).toBe(true)
    expect(employedOn(periods, '2026-10-31')).toBe(true)
    expect(employedOn(periods, '2026-11-15')).toBe(false)
    expect(employedOn(periods, '2026-12-01')).toBe(true)
    expect(employedOn(periods, '2030-01-01')).toBe(true)
  })

  it('counts only the dates they were employed on', () => {
    expect(
      countEmployedDays(periods, [
        '2026-08-31',
        '2026-09-07',
        '2026-11-16',
        '2026-12-07',
      ]),
    ).toBe(2)
    expect(countEmployedDays([], ['2026-09-07'])).toBe(0)
  })
})

describe('isPastRetention', () => {
  it('is false before the retention period ends and true from that day', () => {
    expect(isPastRetention('2020-07-17', '2026-07-16')).toBe(false)
    expect(isPastRetention('2020-07-17', '2026-07-17')).toBe(true)
  })

  it('keeps a 29 February leaver through 28 February', () => {
    expect(isPastRetention('2024-02-29', '2030-02-28')).toBe(false)
    expect(isPastRetention('2024-02-29', '2030-03-01')).toBe(true)
  })
})

describe('employmentNote', () => {
  const TODAY = '2026-11-30'

  it('is null for an open period that has started', () => {
    expect(
      employmentNote({ started_on: '2024-09-01', left_on: null }, TODAY),
    ).toBeNull()
  })

  it('says when a period still to begin starts', () => {
    expect(
      employmentNote({ started_on: '2027-01-04', left_on: null }, TODAY),
    ).toBe('Starts 04/01/2027')
  })

  it('says leaving up to and on the last working day, left after it', () => {
    const period = { started_on: '2024-09-01', left_on: TODAY }
    expect(employmentNote(period, TODAY)).toBe('Leaving 30/11/2026')
    expect(employmentNote(period, '2026-12-01')).toBe('Left 30/11/2026')
  })
})
