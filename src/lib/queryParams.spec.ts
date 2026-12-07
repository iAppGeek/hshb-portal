import { describe, expect, it } from 'vitest'

import { queryDate, queryId, queryPage } from './queryParams'

describe('queryId', () => {
  it('keeps a uuid and drops anything else', () => {
    const id = '10000000-0000-0000-0000-000000000001'
    expect(queryId(id)).toBe(id)
    expect(queryId('nope')).toBeUndefined()
    expect(queryId("1' or '1'='1")).toBeUndefined()
    expect(queryId('')).toBeUndefined()
    expect(queryId(undefined)).toBeUndefined()
  })
})

describe('queryDate', () => {
  it('keeps a YYYY-MM-DD date and drops anything else', () => {
    expect(queryDate('2026-10-01')).toBe('2026-10-01')
    expect(queryDate('2026-1-1')).toBeUndefined()
    expect(queryDate('yesterday')).toBeUndefined()
    expect(queryDate(undefined)).toBeUndefined()
  })
})

describe('queryPage', () => {
  it('reads a positive page and defaults to 1', () => {
    expect(queryPage('3')).toBe(3)
    expect(queryPage('0')).toBe(1)
    expect(queryPage('-2')).toBe(1)
    expect(queryPage('abc')).toBe(1)
    expect(queryPage(undefined)).toBe(1)
  })
})
