'use client'

import { useState } from 'react'
import Link from 'next/link'

import { DialogFrame } from '@/components/dialogs'
import type { GradeRow, NoteRow, TargetRow } from '@/db'
import { formatTimeInSchoolTz } from '@/lib/datetime'
import { POINT_NOTE_MAX, type GradingScale } from '@/lib/progress'
import { canUndoEntry, type ProgressActor } from '@/lib/progressAccess'

import { addNoteAction, addTargetAction, recordGradeAction } from '../actions'
import { entryHeadline, type BoardEntry } from '../_components/entries'
import GradeForm, { type SkillOption } from '../_components/GradeForm'
import NoteForm from '../_components/NoteForm'
import TargetForm from '../_components/TargetForm'
import UndoButton from '../_components/UndoButton'
import { useNow } from '../_components/useNow'

import type { BoardStudent, CategoryOption } from './LessonBoard'

type Props = {
  classId: string
  date: string
  /** One student, or everyone the point is going to. */
  students: BoardStudent[]
  canRecord: boolean
  actor: ProgressActor
  categories: CategoryOption[]
  skills: SkillOption[]
  classScale: GradingScale
  entries: BoardEntry[]
  isPending: boolean
  error: string | null
  onAward: (category: CategoryOption, note: string) => void
  onUndo: (entity: BoardEntry['entity'], ids: string[]) => void
  onGraded: (row: GradeRow) => void
  onNoted: (row: NoteRow) => void
  onTargeted: (row: TargetRow) => void
  onClose: () => void
}

function CategoryButtons({
  categories,
  tone,
  disabled,
  onPick,
}: {
  categories: CategoryOption[]
  tone: 'positive' | 'negative'
  disabled: boolean
  onPick: (category: CategoryOption) => void
}): React.ReactElement {
  return (
    <div className="flex flex-wrap gap-2">
      {categories.map((c) => (
        <button
          key={c.id}
          type="button"
          disabled={disabled}
          onClick={() => onPick(c)}
          className={
            tone === 'positive'
              ? 'min-h-11 rounded-lg bg-green-50 px-3 py-2 text-sm font-medium text-green-800 ring-1 ring-green-200 hover:bg-green-100 disabled:opacity-50'
              : 'min-h-11 rounded-lg bg-red-50 px-3 py-2 text-sm font-medium text-red-800 ring-1 ring-red-200 hover:bg-red-100 disabled:opacity-50'
          }
        >
          {c.name}
        </button>
      ))}
    </div>
  )
}

/**
 * Quick entry for one student (or several in select mode): one tap on a
 * category saves the point, with the note if one was typed first. For one
 * student it also offers a grade or note, and lists what was recorded for
 * them that day, each undoable for five minutes.
 */
export default function QuickEntrySheet({
  classId,
  date,
  students,
  canRecord,
  actor,
  categories,
  skills,
  classScale,
  entries,
  isPending,
  error,
  onAward,
  onUndo,
  onGraded,
  onNoted,
  onTargeted,
  onClose,
}: Props): React.ReactElement {
  const [note, setNote] = useState('')
  const [form, setForm] = useState<'grade' | 'note' | 'target' | null>(null)
  const single = students.length === 1 ? students[0] : null
  const recent = single ? entries.filter((e) => e.student_id === single.id) : []
  // Ticks only while there is something the countdowns could apply to.
  const now = useNow(recent.length > 0)

  const title = single
    ? `${single.first_name} ${single.last_name}`
    : `${students.length} students`

  return (
    <DialogFrame title={title} size="lg" testId="quick-entry" onClose={onClose}>
      {single && (
        <Link
          href={`/progress/${classId}/students/${single.id}`}
          className="text-sm text-blue-600 hover:text-blue-800"
        >
          Profile ▸
        </Link>
      )}

      {canRecord && form === null && (
        <div className="mt-4 space-y-4">
          <div>
            <p className="mb-2 text-xs font-medium tracking-wide text-gray-500 uppercase">
              Positive
            </p>
            <CategoryButtons
              categories={categories.filter((c) => c.kind === 'positive')}
              tone="positive"
              disabled={isPending}
              onPick={(c) => onAward(c, note)}
            />
          </div>
          <div>
            <p className="mb-2 text-xs font-medium tracking-wide text-gray-500 uppercase">
              Needs work
            </p>
            <CategoryButtons
              categories={categories.filter((c) => c.kind === 'negative')}
              tone="negative"
              disabled={isPending}
              onPick={(c) => onAward(c, note)}
            />
          </div>
          <div>
            <label
              htmlFor="point-note"
              className="mb-1 block text-xs font-medium tracking-wide text-gray-500 uppercase"
            >
              Note (optional)
            </label>
            <input
              id="point-note"
              value={note}
              maxLength={POINT_NOTE_MAX}
              onChange={(e) => setNote(e.target.value)}
              className="block w-full rounded-lg border border-gray-300 px-3 py-2 text-sm shadow-sm focus:border-blue-500 focus:ring-1 focus:ring-blue-500 focus:outline-none"
            />
          </div>
          {single && (
            <div className="flex flex-wrap items-center gap-2 text-sm">
              <span className="text-gray-500">More:</span>
              <button
                type="button"
                onClick={() => setForm('grade')}
                disabled={skills.length === 0}
                className="rounded-lg bg-white px-3 py-1.5 font-medium text-gray-700 ring-1 ring-gray-200 hover:bg-gray-50 disabled:opacity-50"
              >
                Grade
              </button>
              <button
                type="button"
                onClick={() => setForm('note')}
                className="rounded-lg bg-white px-3 py-1.5 font-medium text-gray-700 ring-1 ring-gray-200 hover:bg-gray-50"
              >
                Note
              </button>
              <button
                type="button"
                onClick={() => setForm('target')}
                className="rounded-lg bg-white px-3 py-1.5 font-medium text-gray-700 ring-1 ring-gray-200 hover:bg-gray-50"
              >
                Target
              </button>
              <Link
                href={`/incidents/new?type=behaviour&studentId=${single.id}`}
                className="rounded-lg bg-white px-3 py-1.5 font-medium text-gray-700 ring-1 ring-gray-200 hover:bg-gray-50"
              >
                Report incident ▸
              </Link>
            </div>
          )}
        </div>
      )}

      {single && form === 'grade' && (
        <div className="mt-4">
          <GradeForm
            classId={classId}
            studentId={single.id}
            date={date}
            skills={skills}
            classScale={classScale}
            action={recordGradeAction}
            onSaved={(row) => {
              onGraded(row)
              setForm(null)
            }}
            onCancel={() => setForm(null)}
          />
        </div>
      )}

      {single && form === 'note' && (
        <div className="mt-4">
          <NoteForm
            classId={classId}
            studentId={single.id}
            date={date}
            action={addNoteAction}
            onSaved={(row) => {
              onNoted(row)
              setForm(null)
            }}
            onCancel={() => setForm(null)}
          />
        </div>
      )}

      {single && form === 'target' && (
        <div className="mt-4">
          <TargetForm
            classId={classId}
            studentId={single.id}
            date={date}
            action={addTargetAction}
            onSaved={(row) => {
              onTargeted(row)
              setForm(null)
            }}
            onCancel={() => setForm(null)}
          />
        </div>
      )}

      {error && (
        <p role="alert" className="mt-4 text-sm text-red-600">
          {error}
        </p>
      )}

      {single && (
        <div className="mt-6">
          <p className="mb-2 text-xs font-medium tracking-wide text-gray-500 uppercase">
            Recorded this day
          </p>
          {recent.length === 0 ? (
            <p className="text-sm text-gray-400">Nothing yet.</p>
          ) : (
            <ul className="divide-y divide-gray-100 text-sm">
              {recent.map((e) => (
                <li
                  key={e.id}
                  className="flex items-center justify-between gap-3 py-2"
                >
                  <span>
                    <span className="font-medium text-gray-900">
                      {entryHeadline(e)}
                    </span>
                    {e.detail && (
                      <span className="text-gray-500"> · {e.detail}</span>
                    )}
                    <span className="ml-2 text-xs text-gray-400">
                      {formatTimeInSchoolTz(e.created_at)}
                    </span>
                  </span>
                  {canUndoEntry(actor, e, now) && (
                    <UndoButton
                      createdAt={e.created_at}
                      now={now}
                      disabled={isPending}
                      label={entryHeadline(e)}
                      onUndo={() => onUndo(e.entity, [e.id])}
                    />
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      <div className="mt-6 flex justify-end">
        <button
          type="button"
          onClick={onClose}
          className="rounded-lg bg-white px-4 py-2 text-sm font-medium text-gray-700 ring-1 ring-gray-300 hover:bg-gray-50"
        >
          Done
        </button>
      </div>
    </DialogFrame>
  )
}
