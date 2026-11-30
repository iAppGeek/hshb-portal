import Link from 'next/link'

import { getLeaversPastRetention } from '@/db'
import { formatCalendarDate } from '@/lib/datetime'
import { rowLink } from '@/lib/grid/styles'
import { STAFF_RECORD_RETENTION_YEARS } from '@/lib/staffLeavers'

/**
 * Warns when leavers' records have been kept for the full retention period,
 * so the admin knows their data can now be removed. Renders nothing otherwise.
 */
export default async function LeaversPastRetention({
  today,
}: {
  today: string
}): Promise<React.ReactElement | null> {
  const leavers = await getLeaversPastRetention(today)
  if (leavers.length === 0) return null

  return (
    <section
      role="alert"
      aria-labelledby="leavers-past-retention-heading"
      className="mb-6 rounded-md bg-amber-50 p-4 text-sm text-amber-800 ring-1 ring-amber-200"
    >
      <h2 id="leavers-past-retention-heading" className="font-medium">
        {leavers.length === 1
          ? "1 leaver's record is ready to remove"
          : `${leavers.length} leavers' records are ready to remove`}
      </h2>
      <p className="mt-1">
        These records have been kept for {STAFF_RECORD_RETENTION_YEARS} years
        after the last working day, so the data can now be removed from the
        database.
      </p>
      <ul className="mt-2 list-disc space-y-1 pl-5">
        {leavers.map((leaver) => (
          <li key={leaver.id}>
            <Link href={`/hr/staff/${leaver.id}`} className={rowLink}>
              {`${leaver.title} ${leaver.first_name} ${leaver.last_name}`}
            </Link>
            {` — left ${formatCalendarDate(leaver.left_on)}`}
          </li>
        ))}
      </ul>
    </section>
  )
}
