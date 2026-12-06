'use client'

import { useState, useTransition } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'

import {
  FormActions,
  SelectField,
  TextField,
  useServerForm,
} from '@/components/form'
import type { AssessmentSummary } from '@/db'
import type { ActionResult } from '@/lib/action'
import { formatCalendarDate } from '@/lib/datetime'
import { ASSESSMENT_KIND_LABELS, ASSESSMENT_KINDS } from '@/lib/progress'

import { deleteAssessmentAction, saveAssessmentAction } from '../work-actions'

export type AssessmentListItem = AssessmentSummary & { can_delete: boolean }

type Props = {
  classId: string
  assessments: AssessmentListItem[]
  canRecord: boolean
  range: { min: string; max: string } | null
}

function AssessmentForm({
  assessment,
  range,
  save,
  onDone,
}: {
  assessment: AssessmentListItem | null
  range: { min: string; max: string }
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
        defaultValue={assessment?.title}
        placeholder="e.g. Unit 3 vocabulary"
        error={fieldError('title')}
      />
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <TextField
          label="Date"
          name="held_on"
          type="date"
          required
          min={range.min}
          max={range.max}
          defaultValue={assessment?.held_on ?? range.max}
          error={fieldError('held_on')}
        />
        <TextField
          label="Maximum mark"
          name="max_mark"
          type="number"
          step="0.5"
          min={0.5}
          required
          defaultValue={assessment ? String(assessment.max_mark) : undefined}
          error={fieldError('max_mark')}
        />
        <SelectField
          label="Type"
          name="kind"
          required
          defaultValue={assessment?.kind ?? 'class_test'}
          options={ASSESSMENT_KINDS.map((k) => ({
            value: k,
            label: ASSESSMENT_KIND_LABELS[k],
          }))}
          error={fieldError('kind')}
        />
      </div>
      <FormActions
        submitLabel={assessment ? 'Save' : 'Add test'}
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

/** The class's tests, newest first, with the class average. */
export default function AssessmentsPanel({
  classId,
  assessments,
  canRecord,
  range,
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
          New test
        </button>
      )}
      {editing === 'new' && range && (
        <AssessmentForm
          assessment={null}
          range={range}
          save={(fd) => saveAssessmentAction(classId, null, fd)}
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
      {assessments.length === 0 ? (
        <p className="rounded-xl bg-white p-12 text-center text-gray-500 shadow-sm ring-1 ring-gray-200">
          No tests yet.
        </p>
      ) : (
        <ul className="divide-y divide-gray-100 overflow-hidden rounded-xl bg-white shadow-sm ring-1 ring-gray-200">
          {assessments.map((a) =>
            editing === a.id && range ? (
              <li key={a.id} className="p-2">
                <AssessmentForm
                  assessment={a}
                  range={range}
                  save={(fd) => saveAssessmentAction(classId, a.id, fd)}
                  onDone={() => setEditing(null)}
                />
              </li>
            ) : (
              <li
                key={a.id}
                className="flex flex-wrap items-center justify-between gap-3 px-4 py-3"
              >
                <div>
                  <p className="font-medium text-gray-900">{a.title}</p>
                  <p className="text-sm text-gray-500">
                    {formatCalendarDate(a.held_on, {
                      weekday: 'short',
                      day: 'numeric',
                      month: 'short',
                    })}{' '}
                    · {ASSESSMENT_KIND_LABELS[a.kind]} · out of {a.max_mark}
                  </p>
                </div>
                <div className="flex items-center gap-3 text-sm">
                  <span className="text-gray-600 tabular-nums">
                    {a.average_percent === null
                      ? 'No marks yet'
                      : `Average ${a.average_percent}% (${a.marked} marked${a.absent ? `, ${a.absent} absent` : ''})`}
                  </span>
                  <Link
                    href={`/progress/${classId}/assessments/${a.id}`}
                    className="font-medium text-blue-600 hover:text-blue-800"
                  >
                    {canRecord ? 'Marks ▸' : 'View ▸'}
                  </Link>
                  {canRecord && range && (
                    <button
                      type="button"
                      onClick={() => setEditing(a.id)}
                      aria-label={`Edit ${a.title}`}
                      className="font-medium text-gray-600 hover:text-gray-800"
                    >
                      Edit
                    </button>
                  )}
                  {a.can_delete && (
                    <button
                      type="button"
                      disabled={isPending}
                      aria-label={`Delete ${a.title}`}
                      onClick={() => {
                        if (
                          !window.confirm(
                            `Delete “${a.title}” and all its marks?`,
                          )
                        )
                          return
                        setError(null)
                        startTransition(async () => {
                          const r = await deleteAssessmentAction(a.id)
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
