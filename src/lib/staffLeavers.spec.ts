import { describe, expect, it } from 'vitest'

import { retentionEndsOn, STAFF_RECORD_RETENTION_YEARS } from './staffLeavers'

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
