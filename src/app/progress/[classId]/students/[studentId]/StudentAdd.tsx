'use client'

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'

import { POINT_NOTE_MAX, type GradingScale } from '@/lib/progress'

import {
  addNoteAction,
  addTargetAction,
  awardPointsAction,
  recordGradeAction,
} from '../../../actions'
import GradeForm, { type SkillOption } from '../../../_components/GradeForm'
import NoteForm from '../../../_components/NoteForm'
import TargetForm from '../../../_components/TargetForm'
import type { CategoryOption } from '../../LessonBoard'

type Props = {
  classId: string
  studentId: string
  dateRange: { min: string; max: string }
  categories: CategoryOption[]
  skills: SkillOption[]
  classScale: GradingScale
}

const TABS = [
  { key: 'point', label: 'Point' },
  { key: 'grade', label: 'Grade' },
  { key: 'note', label: 'Note' },
  { key: 'target', label: 'Target' },
] as const

/** Adds a point, grade or note for one student, for a chosen date. */
export default function StudentAdd({
  classId,
  studentId,
  dateRange,
  categories,
  skills,
  classScale,
}: Props): React.ReactElement {
  const router = useRouter()
  const [tab, setTab] = useState<(typeof TABS)[number]['key']>('point')
  const [date, setDate] = useState(dateRange.max)
  const [note, setNote] = useState('')
  const [message, setMessage] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  // Bumped after each save, so the grade and note forms start empty again.
  const [saves, setSaves] = useState(0)
  const [isPending, startTransition] = useTransition()

  function saved(what: string): void {
    setError(null)
    setMessage(`${what} saved.`)
    setSaves((n) => n + 1)
    router.refresh()
  }

  function award(category: CategoryOption): void {
    const fd = new FormData()
    fd.set('class_id', classId)
    fd.append('student_ids', studentId)
    fd.set('occurred_on', date)
    fd.set('category_id', category.id)
    fd.set('note', note)
    setMessage(null)
    setError(null)
    startTransition(async () => {
      const result = await awardPointsAction(fd)
      if (result && 'error' in result) setError(result.error)
      else {
        setNote('')
        saved(`${category.kind === 'positive' ? '+1' : '−1'} ${category.name}`)
      }
    })
  }

  return (
    <div className="space-y-4 p-6">
      <div className="flex flex-wrap items-center gap-3">
        <label htmlFor="add-date" className="text-sm font-medium text-gray-700">
          For
        </label>
        <input
          id="add-date"
          type="date"
          value={date}
          min={dateRange.min}
          max={dateRange.max}
          onChange={(e) => e.target.value && setDate(e.target.value)}
          className="rounded-lg border border-gray-200 bg-white px-3 py-1.5 text-sm text-gray-700 shadow-sm"
        />
        <div role="tablist" className="flex gap-1 rounded-lg bg-gray-100 p-1">
          {TABS.map((t) => (
            <button
              key={t.key}
              type="button"
              role="tab"
              aria-selected={tab === t.key}
              onClick={() => {
                setTab(t.key)
                setMessage(null)
              }}
              className={
                tab === t.key
                  ? 'rounded-md bg-white px-3 py-1 text-sm font-medium text-gray-900 shadow-sm'
                  : 'rounded-md px-3 py-1 text-sm font-medium text-gray-500'
              }
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>

      {tab === 'point' && (
        <div className="space-y-3">
          <div className="flex flex-wrap gap-2">
            {categories.map((c) => (
              <button
                key={c.id}
                type="button"
                disabled={isPending}
                onClick={() => award(c)}
                className={
                  c.kind === 'positive'
                    ? 'rounded-lg bg-green-50 px-3 py-2 text-sm font-medium text-green-800 ring-1 ring-green-200 hover:bg-green-100 disabled:opacity-50'
                    : 'rounded-lg bg-red-50 px-3 py-2 text-sm font-medium text-red-800 ring-1 ring-red-200 hover:bg-red-100 disabled:opacity-50'
                }
              >
                {c.name}
              </button>
            ))}
          </div>
          <input
            aria-label="Note (optional)"
            placeholder="Note (optional)"
            value={note}
            maxLength={POINT_NOTE_MAX}
            onChange={(e) => setNote(e.target.value)}
            className="block w-full rounded-lg border border-gray-300 px-3 py-2 text-sm shadow-sm"
          />
        </div>
      )}
      {tab === 'grade' && (
        <GradeForm
          key={`${date}-${saves}`}
          classId={classId}
          studentId={studentId}
          date={date}
          skills={skills}
          classScale={classScale}
          action={recordGradeAction}
          onSaved={() => saved('Grade')}
          onCancel={() => setTab('point')}
        />
      )}
      {tab === 'note' && (
        <NoteForm
          key={`${date}-${saves}`}
          classId={classId}
          studentId={studentId}
          date={date}
          action={addNoteAction}
          onSaved={() => saved('Note')}
          onCancel={() => setTab('point')}
        />
      )}

      {tab === 'target' && (
        <TargetForm
          key={`${date}-${saves}`}
          classId={classId}
          studentId={studentId}
          date={date}
          action={addTargetAction}
          onSaved={() => saved('Target')}
          onCancel={() => setTab('point')}
        />
      )}

      {message && (
        <p role="status" className="text-sm text-green-700">
          {message}
        </p>
      )}
      {error && (
        <p role="alert" className="text-sm text-red-600">
          {error}
        </p>
      )}
    </div>
  )
}
