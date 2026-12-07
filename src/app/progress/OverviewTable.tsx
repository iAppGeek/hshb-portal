import Link from 'next/link'

import type { ProgressOverviewRow } from '@/db'
import { formatDateTimeInSchoolTz } from '@/lib/datetime'
import { personName } from '@/lib/format'

import EmptyState from '../_components/EmptyState'

const headClass =
  'px-4 py-3 text-xs font-medium tracking-wide text-gray-500 uppercase'

/**
 * Every class of a year with what was recorded in it for the chosen period:
 * the admin, headteacher and secretary's way into a class's progress.
 */
export default function OverviewTable({
  rows,
}: {
  rows: ProgressOverviewRow[]
}): React.ReactElement {
  if (rows.length === 0) return <EmptyState message="No classes to show." />
  return (
    <div className="overflow-x-auto rounded-xl bg-white shadow-sm ring-1 ring-gray-200">
      <table className="min-w-full divide-y divide-gray-100 text-sm">
        <thead className="text-left">
          <tr>
            <th className={headClass}>Class</th>
            <th className={headClass}>Teacher</th>
            <th className={`${headClass} text-right`}>Students</th>
            <th className={`${headClass} text-right`}>+ / −</th>
            <th className={headClass}>Homework</th>
            <th className={`${headClass} text-right`}>Tests</th>
            <th className={`${headClass} text-right`}>Graded</th>
            <th className={headClass}>Last entry</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-gray-100">
          {rows.map((row) => (
            <tr key={row.class_id}>
              <td className="px-4 py-3">
                <Link
                  href={`/progress/${row.class_id}`}
                  className="font-medium text-blue-600 hover:text-blue-800"
                >
                  {row.class_name}
                </Link>
                {!row.active && (
                  <span className="ml-2 text-xs text-gray-400">
                    (completed)
                  </span>
                )}
              </td>
              <td className="px-4 py-3 text-gray-700">
                {personName(row.teacher)}
              </td>
              <td className="px-4 py-3 text-right text-gray-700">
                {row.students}
              </td>
              <td className="px-4 py-3 text-right whitespace-nowrap text-gray-700">
                <span className="text-green-700">+{row.positive}</span>
                {' / '}
                <span className="text-red-700">−{row.negative}</span>
              </td>
              <td className="px-4 py-3 whitespace-nowrap text-gray-700">
                {row.homework_set === 0
                  ? '—'
                  : `${row.homework_marked} marked of ${row.homework_set} set`}
              </td>
              <td className="px-4 py-3 text-right text-gray-700">
                {row.tests}
              </td>
              <td className="px-4 py-3 text-right text-gray-700">
                {row.graded_percent === null ? '—' : `${row.graded_percent}%`}
              </td>
              <td className="px-4 py-3 whitespace-nowrap text-gray-700">
                {row.last_entry_at
                  ? formatDateTimeInSchoolTz(row.last_entry_at)
                  : '—'}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
