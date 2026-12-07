'use client'

import { useState, useTransition } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'

import {
  FormActions,
  TextAreaField,
  TextField,
  useServerForm,
} from '@/components/form'
import type { HomeworkSummary } from '@/db'
import type { ActionResult } from '@/lib/action'
import { formatCalendarDate } from '@/lib/datetime'

import { deleteHomeworkAction, saveHomeworkAction } from '../work-actions'

export type HomeworkListItem = HomeworkSummary & { can_delete: boolean }

type Props = {
  classId: string
  homework: HomeworkListItem[]
  canRecord: boolean
  /** The days homework can be set on; the due date may be later. */
  range: { min: string; max: string } | null
  yearEnd: string
}

const day = (d: string): string =>
  formatCalendarDate(d, { weekday: 'short', day: 'numeric', month: 'short' })

function HomeworkForm({
  homework,
  range,
  yearEnd,
  save,
  onDone,
}: {
  homework: HomeworkListItem | null
  range: { min: string; max: string }
  yearEnd: string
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
    <form
      onSubmit={handleSubmit}
      className="space-y-4 rounded-xl bg-white p-4 shadow-sm ring-1 ring-gray-200"
    >
      <TextField
        label="Title"
        name="title"
        required
        defaultValue={homework?.title}
        placeholder="e.g. Spelling p.12"
        error={fieldError('title')}
      />
      <TextAreaField
        label="Description"
        name="description"
        rows={2}
        defaultValue={homework?.description}
        error={fieldError('description')}
      />
      <div className="grid grid-cols-2 gap-4">
        <TextField
          label="Set on"
          name="set_on"
          type="date"
          required
          min={range.min}
          max={range.max}
          defaultValue={homework?.set_on ?? range.max}
          error={fieldError('set_on')}
        />
        <TextField
          label="Due on"
          name="due_on"
          type="date"
          required
          min={range.min}
          max={yearEnd}
          defaultValue={homework?.due_on}
          error={fieldError('due_on')}
        />
      </div>
      <FormActions
        submitLabel={homework ? 'Save' : 'Set homework'}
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

/** The class's homework, newest first, with how much was done. */
export default function HomeworkPanel({
  classId,
  homework,
  canRecord,
  range,
  yearEnd,
}: Props): React.ReactElement {
  const router = useRouter()
  const [editing, setEditing] = useState<string | 'new' | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [isPending, startTransition] = useTransition()

  return (
    <div className="space-y-4">
      {canRecord && range && editing !== 'new' && (
        <button
          type="button"
          onClick={() => setEditing('new')}
          className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white shadow-sm hover:bg-blue-700"
        >
          Set homework
        </button>
      )}
      {editing === 'new' && range && (
        <HomeworkForm
          homework={null}
          range={range}
          yearEnd={yearEnd}
          save={(fd) => saveHomeworkAction(classId, null, fd)}
          onDone={() => setEditing(null)}
        />
      )}
      {error && (
        <p
          role="alert"
          className="rounded-lg bg-red-50 p-3 text-sm text-red-700"
        >
          {error}
        </p>
      )}
      {homework.length === 0 ? (
        <p className="rounded-xl bg-white p-12 text-center text-gray-500 shadow-sm ring-1 ring-gray-200">
          No homework set yet.
        </p>
      ) : (
        <ul className="divide-y divide-gray-100 overflow-hidden rounded-xl bg-white shadow-sm ring-1 ring-gray-200">
          {homework.map((h) =>
            editing === h.id && range ? (
              <li key={h.id} className="p-2">
                <HomeworkForm
                  homework={h}
                  range={range}
                  yearEnd={yearEnd}
                  save={(fd) => saveHomeworkAction(classId, h.id, fd)}
                  onDone={() => setEditing(null)}
                />
              </li>
            ) : (
              <li
                key={h.id}
                className="flex flex-wrap items-center justify-between gap-3 px-4 py-3"
              >
                <div>
                  <p className="font-medium text-gray-900">{h.title}</p>
                  <p className="text-sm text-gray-500">
                    Set {day(h.set_on)} · Due {day(h.due_on)}
                  </p>
                  {h.description && (
                    <p className="mt-1 text-sm whitespace-pre-line text-gray-700">
                      {h.description}
                    </p>
                  )}
                </div>
                <div className="flex items-center gap-3 text-sm">
                  <span className="text-gray-600 tabular-nums">
                    {h.done} of {h.expected} done
                  </span>
                  <Link
                    href={`/progress/${classId}/homework/${h.id}`}
                    className="font-medium text-blue-600 hover:text-blue-800"
                  >
                    {canRecord ? 'Mark ▸' : 'View ▸'}
                  </Link>
                  {canRecord && range && (
                    <button
                      type="button"
                      onClick={() => setEditing(h.id)}
                      aria-label={`Edit ${h.title}`}
                      className="font-medium text-gray-600 hover:text-gray-800"
                    >
                      Edit
                    </button>
                  )}
                  {h.can_delete && (
                    <button
                      type="button"
                      disabled={isPending}
                      aria-label={`Delete ${h.title}`}
                      onClick={() => {
                        if (
                          !window.confirm(
                            `Delete “${h.title}” and all its marks?`,
                          )
                        )
                          return
                        setError(null)
                        startTransition(async () => {
                          const r = await deleteHomeworkAction(h.id)
                          if (r && 'error' in r) setError(r.error)
                          else router.refresh()
                        })
                      }}
                      className="font-medium text-red-600 hover:text-red-800 disabled:opacity-50"
                    >
                      Delete
                    </button>
                  )}
                </div>
              </li>
            ),
          )}
        </ul>
      )}
    </div>
  )
}
