import Link from 'next/link'

import type { ProgressChange } from '@/db'
import { formatDateTimeInSchoolTz } from '@/lib/datetime'
import { PROGRESS_ENTITY_LABELS, type ProgressEntity } from '@/lib/progress'
import { historyLines, historyVerb } from '@/lib/progressHistory'

import EmptyState from '../../_components/EmptyState'

/**
 * The change log's rows: when, who, what happened and to which student and
 * class, with the values changed. Deleted entries appear here and nowhere
 * else.
 */
export default function ChangeList({
  changes,
  names,
}: {
  changes: ProgressChange[]
  /** Category and skill names by id, including archived ones. */
  names: Record<string, string>
}): React.ReactElement {
  if (changes.length === 0)
    return <EmptyState message="No changes match these filters." />
  return (
    <ul className="divide-y divide-gray-100">
      {changes.map((c) => {
        const lines = historyLines(c.action, c.details, names, null, c.entity)
        return (
          <li key={c.id} className="px-6 py-4">
            <p className="text-sm text-gray-900">
              <span className="font-medium">
                {historyVerb(c.action, c.details)}
              </span>{' '}
              {PROGRESS_ENTITY_LABELS[c.entity as ProgressEntity] ?? c.entity}
              {c.student_name && (
                <>
                  {' · '}
                  {c.class_id && c.student_id ? (
                    <Link
                      href={`/progress/${c.class_id}/students/${c.student_id}`}
                      className="font-medium text-blue-700 hover:text-blue-900"
                    >
                      {c.student_name}
                    </Link>
                  ) : (
                    c.student_name
                  )}
                </>
              )}
              {c.class_name && (
                <span className="ml-2 rounded bg-gray-100 px-1.5 text-xs text-gray-600">
                  {c.class_name}
                </span>
              )}
            </p>
            {lines.length > 0 && (
              <ul className="mt-1 text-sm text-gray-700">
                {lines.map((line) => (
                  <li key={line}>{line}</li>
                ))}
              </ul>
            )}
            <p className="mt-1 text-xs text-gray-500">
              {c.staff_name ?? 'Unknown'},{' '}
              {c.created_at ? formatDateTimeInSchoolTz(c.created_at) : '—'}
            </p>
          </li>
        )
      })}
    </ul>
  )
}
