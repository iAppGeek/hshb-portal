import Link from 'next/link'

import { formatCalendarDate } from '@/lib/datetime'
import type { LessonAlerts } from '@/lib/lessonAlerts'

function Alert({
  label,
  count,
  tone,
  children,
}: {
  label: string
  count: number
  tone: string
  children: React.ReactNode
}): React.ReactElement | null {
  if (count === 0) return null
  return (
    <details className="group">
      <summary
        className={`cursor-pointer list-none rounded-full px-3 py-1 text-sm font-medium ${tone}`}
      >
        {label} {count}
      </summary>
      <ul className="mt-2 space-y-1 rounded-lg bg-white p-3 text-sm text-gray-700 shadow-sm ring-1 ring-gray-200">
        {children}
      </ul>
    </details>
  )
}

/**
 * The start-of-lesson checks: allergies, who mustn't be photographed, who
 * may leave on their own, birthdays this week (each expands to names), and
 * homework due that day with a link to mark it.
 */
export default function AlertsStrip({
  alerts,
  homeworkDue = [],
}: {
  alerts: LessonAlerts
  homeworkDue?: { id: string; title: string; href: string }[]
}): React.ReactElement | null {
  const total =
    homeworkDue.length +
    alerts.allergies.length +
    alerts.noPhotos.length +
    alerts.leavesAlone.length +
    alerts.birthdays.length
  if (total === 0) return null
  return (
    <section aria-label="Lesson alerts" className="mb-4 space-y-2">
      {homeworkDue.map((h) => (
        <p
          key={h.id}
          className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-white px-3 py-2 text-sm shadow-sm ring-1 ring-gray-200"
        >
          <span>
            Homework due: <strong>“{h.title}”</strong>
          </span>
          <Link
            href={h.href}
            className="font-medium text-blue-600 hover:text-blue-800"
          >
            Mark it ▸
          </Link>
        </p>
      ))}
      <div className="flex flex-wrap items-start gap-2">
        <Alert
          label="Allergies"
          count={alerts.allergies.length}
          tone="bg-red-50 text-red-800 ring-1 ring-red-200"
        >
          {alerts.allergies.map((a) => (
            <li key={a.id}>
              <span className="font-medium">{a.name}</span>: {a.allergy}
            </li>
          ))}
        </Alert>
        <Alert
          label="No photos"
          count={alerts.noPhotos.length}
          tone="bg-amber-50 text-amber-800 ring-1 ring-amber-200"
        >
          {alerts.noPhotos.map((a) => (
            <li key={a.id}>{a.name}</li>
          ))}
        </Alert>
        <Alert
          label="Leaves alone"
          count={alerts.leavesAlone.length}
          tone="bg-blue-50 text-blue-800 ring-1 ring-blue-200"
        >
          {alerts.leavesAlone.map((a) => (
            <li key={a.id}>{a.name}</li>
          ))}
        </Alert>
        <Alert
          label="Birthdays"
          count={alerts.birthdays.length}
          tone="bg-purple-50 text-purple-800 ring-1 ring-purple-200"
        >
          {alerts.birthdays.map((b) => (
            <li key={b.id}>
              <span className="font-medium">{b.name}</span>:{' '}
              {b.today
                ? 'today'
                : formatCalendarDate(b.on, {
                    weekday: 'long',
                    day: 'numeric',
                    month: 'short',
                  })}
            </li>
          ))}
        </Alert>
      </div>
    </section>
  )
}
