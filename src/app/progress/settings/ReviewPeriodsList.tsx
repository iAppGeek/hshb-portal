'use client'

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'

import { FormActions, TextField, useServerForm } from '@/components/form'
import type { ActionResult } from '@/lib/action'
import { formatCalendarDate } from '@/lib/datetime'

export type PeriodRow = {
  id: string
  name: string
  start_date: string
  end_date: string
}

type Props = {
  periods: PeriodRow[]
  /** The year's dates, which every period must fall within. */
  year: { code: string; start_date: string; end_date: string }
  save: (
    id: string | null,
    formData: FormData,
  ) => Promise<ActionResult<unknown>>
  remove: (id: string) => Promise<ActionResult<unknown>>
}

const day = (d: string): string =>
  formatCalendarDate(d, { day: 'numeric', month: 'short', year: 'numeric' })

function PeriodForm({
  period,
  year,
  save,
  onDone,
}: {
  period: PeriodRow | null
  year: Props['year']
  save: (formData: FormData) => Promise<ActionResult<unknown>>
  onDone: () => void
}): React.ReactElement {
  const router = useRouter()
  const { handleSubmit, isPending, error, fieldError } = useServerForm(save, {
    onSuccess: () => {
      onDone()
      router.refresh()
    },
  })
  return (
    <form onSubmit={handleSubmit} className="space-y-4 bg-gray-50 px-6 py-4">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <TextField
          label="Name"
          name="name"
          required
          defaultValue={period?.name}
          placeholder="e.g. Autumn review"
          error={fieldError('name')}
        />
        <TextField
          label="Start"
          name="start_date"
          type="date"
          required
          min={year.start_date}
          max={year.end_date}
          defaultValue={period?.start_date}
          error={fieldError('start_date')}
        />
        <TextField
          label="End"
          name="end_date"
          type="date"
          required
          min={year.start_date}
          max={year.end_date}
          defaultValue={period?.end_date}
          error={fieldError('end_date')}
        />
      </div>
      <FormActions
        submitLabel={period ? 'Save' : 'Add'}
        isPending={isPending}
        error={error ?? undefined}
      >
        <button
          type="button"
          onClick={onDone}
          className="text-sm font-medium text-gray-500 hover:text-gray-700"
        >
          Cancel
        </button>
      </FormActions>
    </form>
  )
}

/**
 * A year's review periods: named date ranges that the Summary tab and the
 * overview offer as shortcuts, such as the weeks before a review evening.
 */
export default function ReviewPeriodsList({
  periods,
  year,
  save,
  remove,
}: Props): React.ReactElement {
  const router = useRouter()
  const [editing, setEditing] = useState<string | 'new' | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [isPending, startTransition] = useTransition()

  return (
    <div>
      {error && (
        <p role="alert" className="bg-red-50 px-6 py-3 text-sm text-red-700">
          {error}
        </p>
      )}
      {periods.length === 0 && editing !== 'new' && (
        <p className="px-6 py-3 text-sm text-gray-500">
          No review periods for {year.code} yet.
        </p>
      )}
      <ul className="divide-y divide-gray-100">
        {periods.map((p) =>
          editing === p.id ? (
            <li key={p.id}>
              <PeriodForm
                period={p}
                year={year}
                save={(fd) => save(p.id, fd)}
                onDone={() => setEditing(null)}
              />
            </li>
          ) : (
            <li
              key={p.id}
              className="flex flex-wrap items-center justify-between gap-2 px-6 py-3 text-sm"
            >
              <span>
                <span className="font-medium text-gray-900">{p.name}</span>{' '}
                <span className="text-gray-500">
                  {day(p.start_date)} – {day(p.end_date)}
                </span>
              </span>
              <span className="flex gap-3">
                <button
                  type="button"
                  onClick={() => setEditing(p.id)}
                  aria-label={`Edit ${p.name}`}
                  className="font-medium text-blue-600 hover:text-blue-800"
                >
                  Edit
                </button>
                <button
                  type="button"
                  disabled={isPending}
                  aria-label={`Delete ${p.name}`}
                  onClick={() => {
                    if (
                      !window.confirm(`Delete the review period “${p.name}”?`)
                    )
                      return
                    setError(null)
                    startTransition(async () => {
                      const result = await remove(p.id)
                      if (result && 'error' in result) setError(result.error)
                      else router.refresh()
                    })
                  }}
                  className="font-medium text-red-600 hover:text-red-800 disabled:opacity-50"
                >
                  Delete
                </button>
              </span>
            </li>
          ),
        )}
      </ul>
      {editing === 'new' ? (
        <PeriodForm
          period={null}
          year={year}
          save={(fd) => save(null, fd)}
          onDone={() => setEditing(null)}
        />
      ) : (
        <div className="border-t border-gray-100 px-6 py-3">
          <button
            type="button"
            onClick={() => setEditing('new')}
            className="text-sm font-medium text-blue-600 hover:text-blue-800"
          >
            Add review period
          </button>
        </div>
      )}
    </div>
  )
}
