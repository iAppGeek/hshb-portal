'use client'

import { useState, useTransition, type ReactElement } from 'react'

import { useServerForm } from '@/components/form'
import type { Employment } from '@/db'
import { formatCalendarDate } from '@/lib/datetime'
import { hasLeft } from '@/lib/staffLeavers'

import {
  addEmploymentAction,
  deleteEmploymentAction,
  updateEmploymentAction,
} from '../../actions'

export const LEAVER_CONFIRMATION =
  "Set a last working day? After it they can't sign in, and they come off classes they won't teach."
export const DELETE_CONFIRMATION =
  'Remove this employment period? Only do this for one entered by mistake.'

const inputClass =
  'mt-1 block w-full rounded-lg border border-gray-300 px-3 py-2 text-sm text-gray-900 shadow-sm focus:border-blue-500 focus:ring-1 focus:ring-blue-500 focus:outline-none'
const buttonClass =
  'rounded-lg px-4 py-2 text-sm font-medium shadow-sm transition disabled:pointer-events-none disabled:opacity-50'

/** The day after an ISO date: the earliest a return can start. */
function dayAfter(date: string): string {
  const [y, m, d] = date.split('-').map(Number)
  return new Date(Date.UTC(y, m - 1, d + 1)).toISOString().slice(0, 10)
}

function statusOf(period: Employment, today: string): string {
  if (period.left_on === null) return 'Current'
  return hasLeft(period.left_on, today)
    ? `Left ${formatCalendarDate(period.left_on)}`
    : `Leaving ${formatCalendarDate(period.left_on)}`
}

type PeriodProps = {
  staffId: string
  period: Employment
  /** Periods number from 1, oldest first. */
  number: number
  today: string
  canDelete: boolean
}

function PeriodForm({
  staffId,
  period,
  number,
  today,
  canDelete,
}: PeriodProps): ReactElement {
  const { handleSubmit, isPending, error } = useServerForm((fd) =>
    updateEmploymentAction(staffId, period.id, fd),
  )
  const [isDeleting, startDelete] = useTransition()
  const [deleteError, setDeleteError] = useState<string | null>(null)

  function onSubmit(e: React.FormEvent<HTMLFormElement>): void {
    const leftOn = new FormData(e.currentTarget).get('left_on')
    const settingLeavingDate =
      period.left_on === null && typeof leftOn === 'string' && leftOn !== ''
    if (settingLeavingDate && !confirm(LEAVER_CONFIRMATION)) {
      e.preventDefault()
      return
    }
    handleSubmit(e)
  }

  function onDelete(): void {
    if (!confirm(DELETE_CONFIRMATION)) return
    setDeleteError(null)
    startDelete(async () => {
      const result = await deleteEmploymentAction(staffId, period.id)
      if (result && 'error' in result) setDeleteError(result.error)
    })
  }

  const startId = `started_on-${period.id}`
  const leftId = `left_on-${period.id}`
  return (
    <li
      className="border-t border-gray-100 pt-4 first:border-t-0 first:pt-0"
      data-testid={`employment-${period.id}`}
    >
      <p className="mb-2 text-sm font-medium text-gray-900">
        Period {number}{' '}
        <span className="font-normal text-gray-500">
          · {statusOf(period, today)}
        </span>
      </p>
      <form onSubmit={onSubmit} className="flex flex-wrap items-end gap-4">
        <div>
          <label
            htmlFor={startId}
            className="block text-sm font-medium text-gray-700"
          >
            Start date
          </label>
          <input
            id={startId}
            name="started_on"
            type="date"
            required
            defaultValue={period.started_on}
            className={inputClass}
          />
        </div>
        <div>
          <label
            htmlFor={leftId}
            className="block text-sm font-medium text-gray-700"
          >
            Last working day
          </label>
          <input
            id={leftId}
            name="left_on"
            type="date"
            defaultValue={period.left_on ?? ''}
            min={period.started_on}
            className={inputClass}
          />
        </div>
        <button
          type="submit"
          disabled={isPending}
          className={`${buttonClass} bg-blue-600 text-white hover:bg-blue-700`}
        >
          {isPending ? 'Saving…' : 'Save dates'}
        </button>
        {canDelete && (
          <button
            type="button"
            onClick={onDelete}
            disabled={isDeleting}
            className={`${buttonClass} bg-white text-red-700 ring-1 ring-red-200 hover:bg-red-50`}
          >
            {isDeleting ? 'Removing…' : 'Remove'}
          </button>
        )}
      </form>
      {(error ?? deleteError) && (
        <p className="mt-2 text-sm text-red-600">{error ?? deleteError}</p>
      )}
    </li>
  )
}

function ReturnForm({
  staffId,
  lastLeftOn,
}: {
  staffId: string
  lastLeftOn: string
}): ReactElement {
  const { handleSubmit, isPending, error } = useServerForm((fd) =>
    addEmploymentAction(staffId, fd),
  )
  const earliest = dayAfter(lastLeftOn)
  return (
    <form
      onSubmit={handleSubmit}
      className="mt-6 flex flex-wrap items-end gap-4 border-t border-gray-100 pt-4"
    >
      <div>
        <label
          htmlFor="return_started_on"
          className="block text-sm font-medium text-gray-700"
        >
          Return date
        </label>
        <input
          id="return_started_on"
          name="started_on"
          type="date"
          required
          defaultValue={earliest}
          min={earliest}
          className={inputClass}
        />
      </div>
      <button
        type="submit"
        disabled={isPending}
        className={`${buttonClass} bg-white text-gray-900 ring-1 ring-gray-300 hover:bg-gray-50`}
      >
        {isPending ? 'Saving…' : 'Record return'}
      </button>
      {error && <p className="text-sm text-red-600">{error}</p>}
    </form>
  )
}

type Props = {
  staffId: string
  /** Oldest first. */
  periods: Employment[]
  /** Today in the school's timezone. */
  today: string
  /** The admin is looking at their own record: nobody edits their own dates. */
  isSelf: boolean
}

/**
 * The member's employment periods. Each one's dates can be corrected; a last
 * working day set on the latest marks them as a leaver from the day after it,
 * and may be in the future when they have given notice. Once the latest has
 * a last working day, a return can be recorded as a new period.
 */
export default function EmploymentSection({
  staffId,
  periods,
  today,
  isSelf,
}: Props): ReactElement {
  const latest = periods[periods.length - 1]
  return (
    <section
      aria-labelledby="employment-heading"
      className="rounded-xl bg-white p-6 shadow-sm ring-1 ring-gray-200"
    >
      <h2
        id="employment-heading"
        className="mb-1 text-sm font-semibold text-gray-900"
      >
        Employment
      </h2>
      <p className="mb-4 text-sm text-gray-500">
        Sign-in sheets and reports only count the days inside these periods. A
        last working day can be in the future if they have given notice: they
        keep this year&apos;s classes until then and come off later years&apos;.
        Their registers, incidents, lesson plans and HR record are always kept.
      </p>

      {isSelf ? (
        <>
          <ul className="space-y-1 text-sm text-gray-700">
            {periods.map((p, i) => (
              <li key={p.id}>
                Period {i + 1}: from {formatCalendarDate(p.started_on)} ·{' '}
                {statusOf(p, today)}
              </li>
            ))}
          </ul>
          <p className="mt-4 text-sm text-gray-500">
            To change your own employment dates, ask another admin.
          </p>
        </>
      ) : (
        <>
          <ol className="space-y-4">
            {periods.map((p, i) => (
              <PeriodForm
                key={`${p.id}-${p.started_on}-${p.left_on ?? ''}`}
                staffId={staffId}
                period={p}
                number={i + 1}
                today={today}
                canDelete={periods.length > 1}
              />
            ))}
          </ol>
          {latest?.left_on && (
            <ReturnForm staffId={staffId} lastLeftOn={latest.left_on} />
          )}
        </>
      )}
    </section>
  )
}
