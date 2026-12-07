'use client'

import { useEffect } from 'react'

import { UNDO_TOAST_MS } from '@/lib/progress'

/**
 * A short-lived message at the bottom of the screen with an Undo button, for
 * the moment after a quick award. It closes itself after 10 seconds; the
 * entry stays undoable from its own Undo button for 5 minutes.
 */
export default function UndoToast({
  message,
  isPending,
  onUndo,
  onClose,
}: {
  message: string
  isPending: boolean
  onUndo: () => void
  onClose: () => void
}): React.ReactElement {
  useEffect(() => {
    const timer = setTimeout(onClose, UNDO_TOAST_MS)
    return () => clearTimeout(timer)
  }, [message, onClose])

  return (
    <div
      role="status"
      className="fixed inset-x-0 bottom-4 z-40 mx-auto flex w-fit max-w-[calc(100%-2rem)] items-center gap-4 rounded-lg bg-gray-900 px-4 py-3 text-sm text-white shadow-lg"
    >
      <span>{message}</span>
      <button
        type="button"
        onClick={onUndo}
        disabled={isPending}
        className="font-semibold text-amber-300 hover:text-amber-200 disabled:opacity-50"
      >
        {isPending ? 'Undoing…' : 'Undo'}
      </button>
      <button
        type="button"
        onClick={onClose}
        aria-label="Dismiss"
        className="text-gray-400 hover:text-white"
      >
        ×
      </button>
    </div>
  )
}
