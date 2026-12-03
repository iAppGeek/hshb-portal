import type { ReactElement, ReactNode } from 'react'

/** Takes the place of a report that could not be shown. */
export default function ReportError({
  title,
  children,
}: {
  title: string
  children: ReactNode
}): ReactElement {
  return (
    <div
      role="alert"
      className="rounded-xl bg-white px-6 py-4 shadow-sm ring-1 ring-red-200"
    >
      <h2 className="text-sm font-semibold text-red-800">{title}</h2>
      <p className="mt-0.5 text-sm text-gray-600">{children}</p>
    </div>
  )
}
