'use client'

import type { ReactElement } from 'react'

import { useServerForm } from '@/components/form'

import { markStaffLeaverAction } from '../../actions'

export const LEAVER_CONFIRMATION =
  'Mark this staff member as a leaver? They will be taken off their classes and will no longer be able to sign in.'

type Props = {
  staffId: string
  /** Their first working day: the earliest leaving date. */
  startedOn: string
  /** Today in the school's timezone: the default, and latest, leaving date. */
  today: string
}

export default function StaffLeaverSection({
  staffId,
  startedOn,
  today,
}: Props): ReactElement {
  const { handleSubmit, isPending, error } = useServerForm((fd) =>
    markStaffLeaverAction(staffId, fd),
  )

  function onSubmit(e: React.FormEvent<HTMLFormElement>): void {
    if (!confirm(LEAVER_CONFIRMATION)) {
      e.preventDefault()
      return
    }
    handleSubmit(e)
  }

  return (
    <div className="rounded-xl bg-white p-6 shadow-sm ring-1 ring-gray-200">
      <h2 className="mb-1 text-sm font-semibold text-gray-900">Leaver</h2>
      <p className="mb-4 text-sm text-gray-500">
        Their registers, incidents, lesson plans and HR record are kept, and
        still show their name. Classes in past academic years keep them as
        teacher.
      </p>
      <form onSubmit={onSubmit} className="flex flex-wrap items-end gap-4">
        <div>
          <label
            htmlFor="left_on"
            className="block text-sm font-medium text-gray-700"
          >
            Last working day
          </label>
          <input
            id="left_on"
            name="left_on"
            type="date"
            required
            defaultValue={today}
            min={startedOn}
            max={today}
            className="mt-1 block w-full rounded-lg border border-gray-300 px-3 py-2 text-sm text-gray-900 shadow-sm focus:border-blue-500 focus:ring-1 focus:ring-blue-500 focus:outline-none"
          />
        </div>
        <button
          type="submit"
          disabled={isPending}
          className="rounded-lg bg-red-600 px-5 py-2 text-sm font-medium text-white shadow-sm transition hover:bg-red-700 disabled:pointer-events-none disabled:opacity-50"
        >
          {isPending ? 'Saving…' : 'Mark as leaver'}
        </button>
        {error && <p className="text-sm text-red-600">{error}</p>}
      </form>
    </div>
  )
}
