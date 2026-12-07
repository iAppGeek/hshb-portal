'use client'

import { useState, useTransition } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'

import type { FeedEntry, HistoryEntry } from '@/db'
import { formatCalendarDate, formatDateTimeInSchoolTz } from '@/lib/datetime'
import { isEditableEntity } from '@/lib/progress'
import { canUndoEntry, type ProgressActor } from '@/lib/progressAccess'
import { historyLines, historyVerb } from '@/lib/progressHistory'

import {
  deleteEntryAction,
  getEntryHistoryAction,
  undoEntriesAction,
} from '../actions'

import { entryHeadline } from './entries'
import UndoButton from './UndoButton'
import { useNow } from './useNow'
import EditEntryForm from './EditEntryForm'

export type TimelineEntry = FeedEntry & {
  /** Whether this viewer may change or delete it (worked out on the server). */
  can_edit: boolean
}

type Props = {
  /** The class page being shown; leave out for a feed across classes. */
  classId?: string
  actor: ProgressActor
  entries: TimelineEntry[]
  /** Category and skill names by id, including archived ones, for history. */
  names: Record<string, string>
  categories: { id: string; name: string }[]
  dateRange: { min: string; max: string } | null
  /** Name the student on each entry (a class's or the school's feed). */
  showStudent?: boolean
}

function History({
  entry,
  classId,
  names,
}: {
  entry: FeedEntry
  classId: string
  names: Record<string, string>
}): React.ReactElement {
  const [rows, setRows] = useState<HistoryEntry[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [open, setOpen] = useState(false)
  const [isPending, startTransition] = useTransition()

  function toggle(): void {
    setOpen((o) => !o)
    if (rows || isPending) return
    startTransition(async () => {
      const result = await getEntryHistoryAction(
        entry.entity,
        entry.id,
        classId,
      )
      if (!result) return
      if ('error' in result) setError(result.error)
      else setRows(result.data)
    })
  }

  return (
    <div>
      <button
        type="button"
        onClick={toggle}
        aria-expanded={open}
        className="text-xs font-medium text-blue-600 hover:text-blue-800"
      >
        History
      </button>
      {open && (
        <div className="mt-2 rounded-lg bg-gray-50 p-3 text-xs text-gray-700">
          {isPending && <p>Loading…</p>}
          {error && <p className="text-red-600">{error}</p>}
          {rows?.length === 0 && <p>No changes recorded.</p>}
          {rows && rows.length > 0 && (
            <ol className="space-y-2">
              {rows.map((h) => (
                <li key={h.id}>
                  <p className="font-medium">
                    {historyVerb(h.action, h.details)} by{' '}
                    {h.staff_name ?? 'someone no longer on the staff'}
                    {h.created_at &&
                      `, ${formatDateTimeInSchoolTz(h.created_at)}`}
                  </p>
                  <ul className="ml-3 list-disc">
                    {historyLines(
                      h.action,
                      h.details,
                      names,
                      entry.scale,
                      entry.entity,
                    ).map((line) => (
                      <li key={line}>{line}</li>
                    ))}
                  </ul>
                </li>
              ))}
            </ol>
          )}
        </div>
      )}
    </div>
  )
}

/**
 * Everything recorded for a student this year, across their classes,
 * newest first: who added each entry and who last changed it, its history,
 * and Edit, Delete and Undo where this viewer is allowed.
 */
export default function Timeline({
  classId,
  actor,
  entries,
  names,
  categories,
  dateRange,
  showStudent = false,
}: Props): React.ReactElement {
  const router = useRouter()
  const [editing, setEditing] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [isPending, startTransition] = useTransition()
  const now = useNow(entries.length > 0)

  function run(call: () => Promise<{ error: string } | unknown>): void {
    setError(null)
    startTransition(async () => {
      const result = await call()
      if (result && typeof result === 'object' && 'error' in result)
        setError(String(result.error))
      else router.refresh()
    })
  }

  if (entries.length === 0)
    return (
      <p className="px-6 py-8 text-sm text-gray-500">Nothing recorded yet.</p>
    )

  return (
    <div>
      {error && (
        <p role="alert" className="bg-red-50 px-6 py-3 text-sm text-red-700">
          {error}
        </p>
      )}
      <ul className="divide-y divide-gray-100">
        {entries.map((e) => {
          const editable = isEditableEntity(e.entity)
            ? { ...e, entity: e.entity }
            : null
          const undoable = editable !== null && canUndoEntry(actor, e, now)
          return (
            <li key={`${e.entity}-${e.id}`} className="px-6 py-4">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <p className="text-sm">
                    <span className="text-gray-500">
                      {formatCalendarDate(e.date, {
                        weekday: 'short',
                        day: 'numeric',
                        month: 'short',
                      })}
                    </span>{' '}
                    {showStudent && (
                      <>
                        <Link
                          href={`/progress/${e.class_id}/students/${e.student_id}`}
                          className="font-medium text-blue-700 hover:text-blue-900"
                        >
                          {e.student_first_name} {e.student_last_name}
                        </Link>
                        {' · '}
                      </>
                    )}
                    <span className="font-medium text-gray-900">
                      {entryHeadline(e)}
                    </span>
                    {e.class_id !== classId && (
                      <span className="ml-2 rounded bg-gray-100 px-1.5 text-xs text-gray-600">
                        {e.class_name}
                      </span>
                    )}
                  </p>
                  {e.detail && (
                    <p className="mt-1 text-sm whitespace-pre-line text-gray-700">
                      {e.detail}
                    </p>
                  )}
                  <p className="mt-1 text-xs text-gray-500">
                    Added by {e.created_by_name},{' '}
                    {formatDateTimeInSchoolTz(e.created_at)}
                    {e.updated_by_name &&
                      ` · Edited by ${e.updated_by_name}, ${formatDateTimeInSchoolTz(e.updated_at)}`}
                  </p>
                </div>
                <div className="flex items-center gap-3 text-sm">
                  {undoable && (
                    <UndoButton
                      createdAt={e.created_at}
                      now={now}
                      disabled={isPending}
                      label={entryHeadline(e)}
                      onUndo={() =>
                        run(() => undoEntriesAction(e.entity, [e.id]))
                      }
                    />
                  )}
                  {e.can_edit && editable && dateRange && (
                    <button
                      type="button"
                      onClick={() => setEditing(editing === e.id ? null : e.id)}
                      className="font-medium text-blue-600 hover:text-blue-800"
                    >
                      Edit
                    </button>
                  )}
                  {e.can_edit && editable && (
                    <button
                      type="button"
                      disabled={isPending}
                      onClick={() => {
                        if (window.confirm(`Delete “${entryHeadline(e)}”?`))
                          run(() => deleteEntryAction(e.entity, e.id))
                      }}
                      className="font-medium text-red-600 hover:text-red-800 disabled:opacity-50"
                    >
                      Delete
                    </button>
                  )}
                </div>
              </div>
              {editing === e.id && dateRange && editable && (
                <EditEntryForm
                  entry={editable}
                  categories={categories}
                  categoryId={e.ref_id}
                  dateRange={dateRange}
                  onDone={() => {
                    setEditing(null)
                    router.refresh()
                  }}
                />
              )}
              <div className="mt-2">
                <History
                  entry={e}
                  classId={classId ?? e.class_id}
                  names={names}
                />
              </div>
            </li>
          )
        })}
      </ul>
    </div>
  )
}
