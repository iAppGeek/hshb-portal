import type { ReactElement } from 'react'

export default function FullAttendanceReportLoading(): ReactElement {
  return (
    <div className="animate-pulse" aria-busy="true">
      <div className="mb-6">
        <div className="h-4 w-20 rounded bg-gray-200" />
        <div className="mt-2 h-8 w-64 rounded bg-gray-200" />
        <div className="mt-2 h-4 w-48 rounded bg-gray-200" />
      </div>
      <p className="mb-4 text-sm text-gray-500">Preparing the report…</p>
      <div className="mx-auto aspect-[210/297] w-full max-w-[210mm] rounded bg-white shadow-sm" />
    </div>
  )
}
