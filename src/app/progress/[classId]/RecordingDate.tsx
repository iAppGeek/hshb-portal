'use client'

import { useTransition } from 'react'
import { usePathname, useRouter } from 'next/navigation'

/**
 * "Recording for": the day the entries are for, from the class's year start
 * to the earlier of its end and today. Changing it reloads the page for that
 * day.
 */
export default function RecordingDate({
  date,
  min,
  max,
}: {
  date: string
  min: string
  max: string
}): React.ReactElement {
  const router = useRouter()
  const pathname = usePathname()
  const [isPending, startTransition] = useTransition()

  return (
    <div className="flex items-center gap-2">
      <label
        htmlFor="recording-date"
        className="text-sm font-medium text-gray-700"
      >
        Recording for
      </label>
      <input
        id="recording-date"
        type="date"
        value={date}
        min={min}
        max={max}
        disabled={isPending}
        onChange={(e) => {
          const next = e.target.value
          if (!next) return
          startTransition(() => router.push(`${pathname}?date=${next}`))
        }}
        className="rounded-lg border border-gray-200 bg-white px-3 py-1.5 text-sm text-gray-700 shadow-sm focus:ring-2 focus:ring-blue-500 focus:outline-none disabled:opacity-60"
      />
    </div>
  )
}
