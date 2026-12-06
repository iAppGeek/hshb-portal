'use client'

import { undoMsLeft } from '@/lib/progress'

/** "Undo 3:12": shown while the entry can still be undone. */
export default function UndoButton({
  createdAt,
  now,
  disabled,
  label,
  onUndo,
}: {
  createdAt: string
  now: Date
  disabled?: boolean
  /** What is being undone, for screen readers. */
  label: string
  onUndo: () => void
}): React.ReactElement | null {
  const left = undoMsLeft(createdAt, now)
  if (left === 0) return null
  const seconds = Math.ceil(left / 1000)
  const countdown = `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`
  return (
    <button
      type="button"
      onClick={onUndo}
      disabled={disabled}
      aria-label={`Undo ${label}`}
      className="shrink-0 rounded-md bg-amber-50 px-2 py-1 text-xs font-medium whitespace-nowrap text-amber-800 ring-1 ring-amber-200 hover:bg-amber-100 disabled:opacity-50"
    >
      Undo <span className="tabular-nums">{countdown}</span>
    </button>
  )
}
