'use client'

import { useEffect, useState } from 'react'

/**
 * The current time, ticking every second while `active` (so undo countdowns
 * move), and left alone otherwise.
 */
export function useNow(active: boolean): Date {
  const [now, setNow] = useState(() => new Date())
  useEffect(() => {
    if (!active) return
    const timer = setInterval(() => setNow(new Date()), 1000)
    return () => clearInterval(timer)
  }, [active])
  return now
}
