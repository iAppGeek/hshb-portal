'use client'

import { useCallback, useState, useTransition } from 'react'
import clsx from 'clsx'

import type { GradeRow, NoteRow, PointRow, TargetRow } from '@/db'
import type { BehaviourKind, GradingScale } from '@/lib/progress'
import type { ProgressActor } from '@/lib/progressAccess'

import { awardPointsAction, undoEntriesAction } from '../actions'
import {
  gradeEntry,
  noteEntry,
  pointEntry,
  type BoardEntry,
} from '../_components/entries'
import type { SkillOption } from '../_components/GradeForm'
import UndoToast from '../_components/UndoToast'

import QuickEntrySheet from './QuickEntrySheet'

export type BoardStudent = {
  id: string
  first_name: string
  last_name: string
  allergy: boolean
  noPhoto: boolean
  birthday: boolean
}

export type CategoryOption = { id: string; name: string; kind: BehaviourKind }

type Totals = Record<string, { positive: number; negative: number }>

type Props = {
  classId: string
  date: string
  canRecord: boolean
  actor: ProgressActor
  students: BoardStudent[]
  totals: Totals
  categories: CategoryOption[]
  skills: SkillOption[]
  classScale: GradingScale
  /** Every entry for the class on `date`, newest first. */
  entries: BoardEntry[]
}

type Toast = { message: string; ids: string[] }

function shortName(s: { first_name: string; last_name: string }): string {
  return `${s.first_name} ${s.last_name.charAt(0)}.`
}

/** Applies points added (+1) or removed (−1) to the day's totals. */
function adjust(
  totals: Totals,
  points: { student_id: string; value: number | null }[],
  sign: 1 | -1,
): Totals {
  const next = { ...totals }
  for (const p of points) {
    const t = next[p.student_id] ?? { positive: 0, negative: 0 }
    next[p.student_id] =
      (p.value ?? 0) > 0
        ? { ...t, positive: t.positive + sign }
        : { ...t, negative: t.negative + sign }
  }
  return next
}

/**
 * The Students tab: a tile per student for the chosen date. Tapping a tile
 * opens quick entry; Select (or Whole class) gives several students the same
 * point at once. Tiles update from what the actions return, without
 * re-fetching the page.
 */
export default function LessonBoard({
  classId,
  date,
  canRecord,
  actor,
  students,
  totals: initialTotals,
  categories,
  skills,
  classScale,
  entries: initialEntries,
}: Props): React.ReactElement {
  const [totals, setTotals] = useState(initialTotals)
  const [entries, setEntries] = useState(initialEntries)
  const [selecting, setSelecting] = useState(false)
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const [sheetFor, setSheetFor] = useState<string[] | null>(null)
  const [toast, setToast] = useState<Toast | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [isPending, startTransition] = useTransition()
  const closeToast = useCallback(() => setToast(null), [])

  function openFor(ids: string[]): void {
    setError(null)
    setSheetFor(ids)
  }

  function toggle(id: string): void {
    setSelected((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  function stopSelecting(): void {
    setSelecting(false)
    setSelected(new Set())
  }

  function award(
    studentIds: string[],
    category: CategoryOption,
    note: string,
  ): void {
    const fd = new FormData()
    fd.set('class_id', classId)
    fd.set('occurred_on', date)
    fd.set('category_id', category.id)
    fd.set('note', note)
    for (const id of studentIds) fd.append('student_ids', id)
    setError(null)
    startTransition(async () => {
      const result = await awardPointsAction(fd)
      if (!result) return
      if ('error' in result) {
        setError(result.error)
        return
      }
      const rows: PointRow[] = result.data
      setTotals((t) => adjust(t, rows, 1))
      setEntries((e) => [
        ...rows.map((r) => pointEntry(r, category.name)),
        ...e,
      ])
      const who =
        rows.length === 1
          ? shortName(students.find((s) => s.id === rows[0].student_id)!)
          : `${rows.length} students`
      const sign = category.kind === 'positive' ? '+1' : '−1'
      setToast({
        message: `${sign} ${category.name} for ${who}`,
        ids: rows.map((r) => r.id),
      })
      setSheetFor(null)
      stopSelecting()
    })
  }

  function undo(entity: BoardEntry['entity'], ids: string[]): void {
    setError(null)
    startTransition(async () => {
      const result = await undoEntriesAction(entity, ids)
      if (!result) return
      if ('error' in result) {
        setError(result.error)
        setToast(null)
        return
      }
      const gone = new Set(result.data.ids)
      const removed = entries.filter((e) => gone.has(e.id))
      setEntries((e) => e.filter((x) => !gone.has(x.id)))
      setTotals((t) =>
        adjust(
          t,
          removed.filter((e) => e.entity === 'behaviour_point'),
          -1,
        ),
      )
      setToast((t) => (t && t.ids.some((id) => gone.has(id)) ? null : t))
    })
  }

  function added(entry: BoardEntry): void {
    setEntries((e) => [entry, ...e])
  }

  const sheetStudents = sheetFor
    ? students.filter((s) => sheetFor.includes(s.id))
    : []

  return (
    <div>
      {canRecord && (
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          {selecting ? (
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => openFor([...selected])}
                disabled={selected.size === 0}
                className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white shadow-sm hover:bg-blue-700 disabled:opacity-50"
              >
                Give points ({selected.size})
              </button>
              <button
                type="button"
                onClick={stopSelecting}
                className="rounded-lg bg-white px-4 py-2 text-sm font-medium text-gray-700 ring-1 ring-gray-200 hover:bg-gray-50"
              >
                Cancel
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setSelecting(true)}
              className="rounded-lg bg-white px-4 py-2 text-sm font-medium text-gray-700 ring-1 ring-gray-200 hover:bg-gray-50"
            >
              Select
            </button>
          )}
          <button
            type="button"
            onClick={() => openFor(students.map((s) => s.id))}
            disabled={students.length === 0}
            className="rounded-lg bg-white px-4 py-2 text-sm font-medium text-gray-700 ring-1 ring-gray-200 hover:bg-gray-50 disabled:opacity-50"
          >
            Whole class
          </button>
        </div>
      )}

      {error && !sheetFor && (
        <p
          role="alert"
          className="mb-4 rounded-lg bg-red-50 p-3 text-sm text-red-700"
        >
          {error}
        </p>
      )}

      {students.length === 0 ? (
        <p className="rounded-xl bg-white p-12 text-center text-gray-500 shadow-sm ring-1 ring-gray-200">
          No students were in this class on this date.
        </p>
      ) : (
        <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
          {students.map((s) => {
            const t = totals[s.id] ?? { positive: 0, negative: 0 }
            const isSelected = selected.has(s.id)
            return (
              <li key={s.id}>
                <button
                  type="button"
                  aria-pressed={selecting ? isSelected : undefined}
                  onClick={() => (selecting ? toggle(s.id) : openFor([s.id]))}
                  className={clsx(
                    'flex min-h-24 w-full flex-col justify-between rounded-xl bg-white p-3 text-left shadow-sm ring-1 transition hover:bg-gray-50',
                    isSelected ? 'ring-2 ring-blue-500' : 'ring-gray-200',
                  )}
                >
                  <span className="font-medium text-gray-900">
                    {shortName(s)}
                  </span>
                  <span className="mt-1 flex gap-3 text-sm tabular-nums">
                    <span
                      className="text-green-700"
                      aria-label={`${t.positive} positive`}
                    >
                      +{t.positive}
                    </span>
                    <span
                      className="text-red-700"
                      aria-label={`${t.negative} needs work`}
                    >
                      −{t.negative}
                    </span>
                  </span>
                  <span className="mt-1 flex flex-wrap gap-1 text-[11px]">
                    {s.allergy && (
                      <span className="rounded bg-red-100 px-1.5 text-red-800">
                        allergy
                      </span>
                    )}
                    {s.noPhoto && (
                      <span className="rounded bg-amber-100 px-1.5 text-amber-800">
                        no photos
                      </span>
                    )}
                    {s.birthday && (
                      <span className="rounded bg-purple-100 px-1.5 text-purple-800">
                        birthday
                      </span>
                    )}
                  </span>
                </button>
              </li>
            )
          })}
        </ul>
      )}

      {sheetFor && sheetStudents.length > 0 && (
        <QuickEntrySheet
          classId={classId}
          date={date}
          students={sheetStudents}
          canRecord={canRecord}
          actor={actor}
          categories={categories}
          skills={skills}
          classScale={classScale}
          entries={entries}
          isPending={isPending}
          error={error}
          onAward={(category, note) => award(sheetFor, category, note)}
          onUndo={undo}
          onGraded={(row: GradeRow) =>
            added(
              gradeEntry(
                row,
                skills.find((k) => k.id === row.skill_id)?.name ?? '',
              ),
            )
          }
          onNoted={(row: NoteRow) => added(noteEntry(row))}
          onTargeted={(row: TargetRow) =>
            added({
              entity: 'student_target',
              id: row.id,
              student_id: row.student_id,
              class_id: row.class_id,
              date: row.set_on,
              title: 'target',
              value: null,
              scale: null,
              status: row.status,
              detail: row.body,
              created_by: row.created_by,
              created_at: row.created_at,
            })
          }
          onClose={() => setSheetFor(null)}
        />
      )}

      {toast && (
        <UndoToast
          message={toast.message}
          isPending={isPending}
          onUndo={() => undo('behaviour_point', toast.ids)}
          onClose={closeToast}
        />
      )}
    </div>
  )
}
