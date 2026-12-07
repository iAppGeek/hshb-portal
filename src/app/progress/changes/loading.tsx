import type { ReactElement } from 'react'

export default function ProgressChangesLoading(): ReactElement {
  return (
    <div className="max-w-4xl animate-pulse">
      <div className="mb-6 h-8 w-56 rounded bg-gray-200" />
      <div className="mb-4 h-32 rounded-xl bg-gray-200" />
      <div className="space-y-3">
        {Array.from({ length: 6 }).map((_, i) => (
          <div key={i} className="h-16 rounded-xl bg-gray-200" />
        ))}
      </div>
    </div>
  )
}
