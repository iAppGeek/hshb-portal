export default function SectionCard({
  title,
  help,
  children,
}: {
  title: string
  /** Shown beside the title, such as a button explaining the figures. */
  help?: React.ReactNode
  children: React.ReactNode
}) {
  return (
    <div className="overflow-hidden rounded-xl bg-white shadow-sm ring-1 ring-gray-200">
      <div className="flex items-center gap-1.5 border-b border-gray-200 bg-gray-50 px-6 py-3">
        <h2 className="text-sm font-semibold text-gray-900">{title}</h2>
        {help}
      </div>
      {children}
    </div>
  )
}
