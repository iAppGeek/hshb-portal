'use client'

import { useState, useTransition } from 'react'
import { usePathname, useRouter } from 'next/navigation'

type Props = {
  /** 'year', a review period id, or 'custom'. */
  value: string
  from: string
  to: string
  periods: { id: string; name: string }[]
  min: string
  max: string
  /** Other query parameters to keep, such as the tab. */
  keep: Record<string, string>
}

/**
 * Chooses the period a summary covers: the year so far, one of the year's
 * review periods, or a custom range.
 */
export default function PeriodPicker({
  value,
  from,
  to,
  periods,
  min,
  max,
  keep,
}: Props): React.ReactElement {
  const router = useRouter()
  const pathname = usePathname()
  const [choice, setChoice] = useState(value)
  const [isPending, startTransition] = useTransition()

  function go(params: Record<string, string>): void {
    const query = new URLSearchParams({ ...keep, ...params })
    startTransition(() => router.push(`${pathname}?${query}`))
  }

  return (
    <div className="flex flex-wrap items-end gap-3">
      <div>
        <label
          htmlFor="period"
          className="mb-1 block text-xs font-medium tracking-wide text-gray-500 uppercase"
        >
          Period
        </label>
        <select
          id="period"
          value={choice}
          disabled={isPending}
          onChange={(e) => {
            setChoice(e.target.value)
            if (e.target.value !== 'custom') go({ period: e.target.value })
          }}
          className="rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm shadow-sm"
        >
          <option value="year">This year so far</option>
          {periods.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
          <option value="custom">Custom dates</option>
        </select>
      </div>
      {choice === 'custom' && (
        <form
          className="flex flex-wrap items-end gap-2"
          onSubmit={(e) => {
            e.preventDefault()
            const fd = new FormData(e.currentTarget)
            go({
              period: 'custom',
              from: String(fd.get('from')),
              to: String(fd.get('to')),
            })
          }}
        >
          <label className="text-xs font-medium text-gray-500 uppercase">
            From
            <input
              type="date"
              name="from"
              defaultValue={from}
              min={min}
              max={max}
              required
              className="mt-1 block rounded-lg border border-gray-300 px-3 py-1.5 text-sm normal-case"
            />
          </label>
          <label className="text-xs font-medium text-gray-500 uppercase">
            To
            <input
              type="date"
              name="to"
              defaultValue={to}
              min={min}
              max={max}
              required
              className="mt-1 block rounded-lg border border-gray-300 px-3 py-1.5 text-sm normal-case"
            />
          </label>
          <button
            type="submit"
            disabled={isPending}
            className="rounded-lg bg-white px-3 py-1.5 text-sm font-medium text-gray-700 ring-1 ring-gray-200 hover:bg-gray-50 disabled:opacity-60"
          >
            Show
          </button>
        </form>
      )}
    </div>
  )
}
