import { act, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { useNow } from './useNow'

beforeEach(() => {
  vi.useFakeTimers()
  vi.setSystemTime(new Date('2026-12-05T10:00:00Z'))
})

afterEach(() => {
  vi.useRealTimers()
})

describe('useNow', () => {
  it('ticks every second only while active', () => {
    const { result, rerender } = renderHook(({ on }) => useNow(on), {
      initialProps: { on: false },
    })
    const start = result.current.getTime()
    act(() => vi.advanceTimersByTime(3000))
    expect(result.current.getTime()).toBe(start)
    rerender({ on: true })
    act(() => vi.advanceTimersByTime(2000))
    expect(result.current.getTime()).toBe(start + 5000)
  })
})
