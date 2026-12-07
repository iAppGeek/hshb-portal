'use client'

import { useRef, useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'

import { percent, PROGRESS_TEXT_MAX } from '@/lib/progress'

import { saveAssessmentResultsAction } from '../../../work-actions'

export type MarksRow = {
  id: string
  first_name: string
  last_name: string
  mark: number | null
  absent: boolean
  comment: string | null
}

type Entry = { mark: string; absent: boolean; comment: string }

/** The marks typed so far, as numbers: blank, invalid and absent left out. */
export function enteredMarks(entries: Entry[], max: number): number[] {
  return entries.flatMap((e) => {
    if (e.absent || e.mark.trim() === '') return []
    const n = Number(e.mark)
    return Number.isFinite(n) && n >= 0 && n <= max ? [n] : []
  })
}

/**
 * Enters one test's marks for the class: a mark, Absent, and a comment per
 * student. Enter moves to the next student's mark, and the average and range
 * update as marks are typed.
 */
export default function MarksSheet({
  assessmentId,
  maxMark,
  rows,
  canRecord,
}: {
  assessmentId: string
  maxMark: number
  rows: MarksRow[]
  canRecord: boolean
}): React.ReactElement {
  const router = useRouter()
  const inputs = useRef<(HTMLInputElement | null)[]>([])
  const [entries, setEntries] = useState<Record<string, Entry>>(() =>
    Object.fromEntries(
      rows.map((r) => [
        r.id,
        {
          mark: r.mark === null ? '' : String(r.mark),
          absent: r.absent,
          comment: r.comment ?? '',
        },
      ]),
    ),
  )
  const [dirty, setDirty] = useState(false)
  const [message, setMessage] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [isPending, startTransition] = useTransition()

  function change(id: string, next: Partial<Entry>): void {
    setEntries((e) => ({ ...e, [id]: { ...e[id], ...next } }))
    setDirty(true)
    setMessage(null)
  }

  const marks = enteredMarks(Object.values(entries), maxMark)
  const average =
    marks.length === 0 ? null : marks.reduce((a, b) => a + b, 0) / marks.length

  function save(): void {
    setError(null)
    const results: {
      student_id: string
      mark: number | null
      absent: boolean
      comment: string | null
    }[] = []
    for (const r of rows) {
      const e = entries[r.id]
      const text = e.mark.trim()
      const mark = e.absent || text === '' ? null : Number(text)
      if (mark !== null && !Number.isFinite(mark)) {
        setError(`${r.first_name} ${r.last_name}'s mark isn't a number.`)
        return
      }
      results.push({
        student_id: r.id,
        mark,
        absent: e.absent,
        comment: e.comment || null,
      })
    }
    startTransition(async () => {
      const result = await saveAssessmentResultsAction(assessmentId, results)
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

  return (
    <div className="space-y-4">
      <p className="text-sm text-gray-600" aria-live="polite">
        {average === null
          ? 'No marks yet.'
          : `Average ${average.toFixed(1)} / ${maxMark} (${percent(average, maxMark)}%) · Range ${Math.min(...marks)}–${Math.max(...marks)} · ${marks.length} marked`}
      </p>

      {rows.length === 0 ? (
        <p className="rounded-xl bg-white p-12 text-center text-gray-500 shadow-sm ring-1 ring-gray-200">
          No students were in the class on the day of this test.
        </p>
      ) : (
        <ul className="divide-y divide-gray-100 rounded-xl bg-white shadow-sm ring-1 ring-gray-200">
          {rows.map((r, i) => {
            const e = entries[r.id]
            const name = `${r.first_name} ${r.last_name}`
            const mark = Number(e.mark)
            const over =
              e.mark.trim() !== '' &&
              (!Number.isFinite(mark) || mark < 0 || mark > maxMark)
            return (
              <li
                key={r.id}
                className="grid grid-cols-[1fr_auto_auto] items-center gap-3 px-4 py-3 sm:grid-cols-[12rem_auto_auto_1fr]"
              >
                <span className="font-medium text-gray-900">{name}</span>
                <span className="flex items-center gap-1">
                  <input
                    ref={(el) => {
                      inputs.current[i] = el
                    }}
                    aria-label={`Mark for ${name}`}
                    aria-invalid={over || undefined}
                    inputMode="decimal"
                    value={e.mark}
                    disabled={e.absent || !canRecord}
                    onChange={(ev) => change(r.id, { mark: ev.target.value })}
                    onKeyDown={(ev) => {
                      if (ev.key === 'Enter') {
                        ev.preventDefault()
                        inputs.current[i + 1]?.focus()
                      }
                    }}
                    className={`w-20 rounded-lg border px-2 py-1.5 text-right text-sm tabular-nums ${over ? 'border-red-400' : 'border-gray-300'} disabled:bg-gray-50`}
                  />
                  <span className="text-sm text-gray-400">/ {maxMark}</span>
                </span>
                <label className="flex items-center gap-1 text-sm text-gray-700">
                  <input
                    type="checkbox"
                    checked={e.absent}
                    disabled={!canRecord}
                    onChange={(ev) =>
                      change(r.id, {
                        absent: ev.target.checked,
                        mark: ev.target.checked ? '' : e.mark,
                      })
                    }
                    className="h-4 w-4 rounded border-gray-300"
                  />
                  Absent
                </label>
                <input
                  aria-label={`Comment for ${name}`}
                  placeholder="Comment"
                  value={e.comment}
                  maxLength={PROGRESS_TEXT_MAX}
                  readOnly={!canRecord}
                  onChange={(ev) => change(r.id, { comment: ev.target.value })}
                  className="col-span-3 rounded-lg border border-gray-200 px-3 py-1.5 text-sm sm:col-span-1"
                />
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
