'use client'

import { formStyles, useServerForm } from '@/components/form'
import { LEAVING_REASONS, LEAVING_REASON_LABELS } from '@/lib/schemas'

import { markStudentAsLeaverAction } from '../../actions'

export default function LeaverSection({ studentId }: { studentId: string }) {
  const { handleSubmit, isPending, error } = useServerForm((fd) =>
    markStudentAsLeaverAction(studentId, fd),
  )

  function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    if (
      !confirm(
        'Mark this student as a leaver? They will be removed from all classes today.',
      )
    ) {
      e.preventDefault()
      return
    }
    handleSubmit(e)
  }

  return (
    <div className="rounded-xl bg-white p-6 shadow-sm ring-1 ring-gray-200">
      <h2 className="mb-4 text-sm font-semibold text-gray-900">Leaver</h2>
      <form onSubmit={onSubmit} className="flex flex-wrap items-end gap-4">
        <div>
          <label
            htmlFor="reason"
            className="block text-sm font-medium text-gray-700"
          >
            Reason
          </label>
          <select
            id="reason"
            name="reason"
            required
            className={formStyles.select}
          >
            {LEAVING_REASONS.map((reason) => (
              <option key={reason} value={reason}>
                {LEAVING_REASON_LABELS[reason]}
              </option>
            ))}
          </select>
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
