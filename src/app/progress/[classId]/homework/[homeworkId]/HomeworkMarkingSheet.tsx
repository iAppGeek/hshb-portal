'use client'

import { useState, useTransition } from 'react'
import clsx from 'clsx'
import { useRouter } from 'next/navigation'

import {
  HOMEWORK_STATUS_LABELS,
  HOMEWORK_STATUSES,
  POINT_NOTE_MAX,
  type HomeworkStatus,
} from '@/lib/progress'

import { saveHomeworkMarksAction } from '../../../work-actions'

export type SheetRow = {
  id: string
  first_name: string
  last_name: string
  status: HomeworkStatus | null
  note: string | null
}

type Mark = { status: HomeworkStatus | null; note: string }

const TONE: Record<HomeworkStatus, string> = {
  completed: 'bg-green-600 text-white ring-green-600',
  late: 'bg-amber-500 text-white ring-amber-500',
  not_completed: 'bg-red-600 text-white ring-red-600',
  not_assigned: 'bg-gray-500 text-white ring-gray-500',
}

/**
 * Marks one piece of homework for the whole class. "Mark everyone completed"
 * fills in everyone not yet checked, so only the exceptions need a tap. A
 * student with no mark is "not checked yet", which is different from Not
 * assigned. Tapping a chosen status again clears it.
 */
export default function HomeworkMarkingSheet({
  homeworkId,
  rows,
  canRecord,
}: {
  homeworkId: string
  rows: SheetRow[]
  canRecord: boolean
}): React.ReactElement {
  const router = useRouter()
  const [marks, setMarks] = useState<Record<string, Mark>>(() =>
    Object.fromEntries(
      rows.map((r) => [r.id, { status: r.status, note: r.note ?? '' }]),
    ),
  )
  const [dirty, setDirty] = useState(false)
  const [message, setMessage] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [isPending, startTransition] = useTransition()

  function change(id: string, next: Partial<Mark>): void {
    setMarks((m) => ({ ...m, [id]: { ...m[id], ...next } }))
    setDirty(true)
    setMessage(null)
  }

  function markEveryone(): void {
    setMarks((m) =>
      Object.fromEntries(
        Object.entries(m).map(([id, mark]) => [
          id,
          mark.status === null ? { ...mark, status: 'completed' } : mark,
        ]),
      ),
    )
    setDirty(true)
    setMessage(null)
  }

  function save(): void {
    setError(null)
    startTransition(async () => {
      const result = await saveHomeworkMarksAction(
        homeworkId,
        rows.map((r) => ({
          student_id: r.id,
          status: marks[r.id].status,
          note: marks[r.id].note || null,
        })),
      )
      if (!result) return
      if ('error' in result) {
        setError(result.error)
        return
      }
      setDirty(false)
      setMessage(
        result.data.changed === 0
          ? 'Nothing had changed.'
          : `Saved ${result.data.changed} ${result.data.changed === 1 ? 'change' : 'changes'}.`,
      )
      router.refresh()
    })
  }

  const counts = HOMEWORK_STATUSES.map((s) => ({
    status: s,
    n: Object.values(marks).filter((m) => m.status === s).length,
  }))
  const unchecked = Object.values(marks).filter((m) => m.status === null).length

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-gray-600">
          {counts
            .filter((c) => c.n > 0)
            .map((c) => `${HOMEWORK_STATUS_LABELS[c.status]} ${c.n}`)
            .concat(unchecked > 0 ? [`Not checked yet ${unchecked}`] : [])
            .join(' · ')}
        </p>
        {canRecord && (
          <button
            type="button"
            onClick={markEveryone}
            disabled={unchecked === 0}
            className="rounded-lg bg-white px-4 py-2 text-sm font-medium text-gray-700 ring-1 ring-gray-200 hover:bg-gray-50 disabled:opacity-50"
          >
            Mark everyone completed
          </button>
        )}
      </div>

      {rows.length === 0 ? (
        <p className="rounded-xl bg-white p-12 text-center text-gray-500 shadow-sm ring-1 ring-gray-200">
          No students were in the class while this homework was set.
        </p>
      ) : (
        <ul className="divide-y divide-gray-100 rounded-xl bg-white shadow-sm ring-1 ring-gray-200">
          {rows.map((r) => {
            const mark = marks[r.id]
            const name = `${r.first_name} ${r.last_name}`
            return (
              <li key={r.id} className="space-y-2 px-4 py-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-medium text-gray-900">{name}</span>
                  <div
                    role="group"
                    aria-label={`${name}'s homework`}
                    className="flex flex-wrap gap-1"
                  >
                    {HOMEWORK_STATUSES.map((s) => (
                      <button
                        key={s}
                        type="button"
                        disabled={!canRecord}
                        aria-pressed={mark.status === s}
                        onClick={() =>
                          change(r.id, {
                            status: mark.status === s ? null : s,
                          })
                        }
                        className={clsx(
                          'min-h-9 rounded-lg px-2.5 py-1 text-xs font-medium ring-1 disabled:cursor-default',
                          mark.status === s
                            ? TONE[s]
                            : 'bg-white text-gray-700 ring-gray-200 hover:bg-gray-50',
                        )}
                      >
                        {HOMEWORK_STATUS_LABELS[s]}
                      </button>
                    ))}
                  </div>
                </div>
                {(canRecord || mark.note) && (
                  <input
                    aria-label={`Note for ${name}`}
                    placeholder="Note (optional)"
                    value={mark.note}
                    maxLength={POINT_NOTE_MAX}
                    readOnly={!canRecord}
                    onChange={(e) => change(r.id, { note: e.target.value })}
                    className="block w-full rounded-lg border border-gray-200 px-3 py-1.5 text-sm"
                  />
                )}
              </li>
            )
          })}
        </ul>
      )}

      {canRecord && (
        <div className="sticky bottom-4 flex items-center gap-3 rounded-xl bg-white/90 p-3 shadow-sm ring-1 ring-gray-200 backdrop-blur">
          <button
            type="button"
            onClick={save}
            disabled={isPending || !dirty}
            className="rounded-lg bg-blue-600 px-5 py-2 text-sm font-medium text-white shadow-sm hover:bg-blue-700 disabled:opacity-50"
          >
            {isPending ? 'Saving…' : 'Save marks'}
          </button>
          {dirty && !isPending && (
            <span className="text-sm text-amber-700">Unsaved changes</span>
          )}
          {message && (
            <span role="status" className="text-sm text-green-700">
              {message}
            </span>
          )}
          {error && (
            <span role="alert" className="text-sm text-red-600">
              {error}
            </span>
          )}
        </div>
      )}
    </div>
  )
}
