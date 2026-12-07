'use client'

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'

import { formatCalendarDate } from '@/lib/datetime'
import type { TargetStatus } from '@/lib/progress'

import { setTargetStatusAction } from '../actions'

export type OpenTarget = { id: string; body: string; set_on: string }

/**
 * A student's open targets. Anyone who can record in the class marks one
 * achieved or dropped, whoever set it.
 */
export default function TargetList({
  targets,
  canRecord,
}: {
  targets: OpenTarget[]
  canRecord: boolean
}): React.ReactElement {
  const router = useRouter()
  const [error, setError] = useState<string | null>(null)
  const [isPending, startTransition] = useTransition()

  function close(id: string, status: TargetStatus): void {
    setError(null)
    startTransition(async () => {
      const result = await setTargetStatusAction(id, status)
      if (result && 'error' in result) setError(result.error)
      else router.refresh()
    })
  }

  if (targets.length === 0)
    return <p className="text-sm text-gray-400">No open targets.</p>

  return (
    <div>
      {error && (
        <p role="alert" className="mb-2 text-sm text-red-600">
          {error}
        </p>
      )}
      <ul className="space-y-3">
        {targets.map((t) => (
          <li key={t.id} className="text-sm">
            <p className="text-gray-900">{t.body}</p>
            <p className="text-xs text-gray-500">
              Set{' '}
              {formatCalendarDate(t.set_on, { day: 'numeric', month: 'short' })}
            </p>
            {canRecord && (
              <div className="mt-1 flex gap-3 text-xs font-medium">
                <button
                  type="button"
                  disabled={isPending}
                  onClick={() => close(t.id, 'achieved')}
                  className="text-green-700 hover:text-green-900 disabled:opacity-50"
                >
                  Achieved
                </button>
                <button
                  type="button"
                  disabled={isPending}
                  onClick={() => close(t.id, 'dropped')}
                  className="text-gray-500 hover:text-gray-700 disabled:opacity-50"
                >
                  Dropped
                </button>
              </div>
            )}
          </li>
        ))}
      </ul>
    </div>
  )
}
