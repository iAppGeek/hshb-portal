import Link from 'next/link'

import SimpleGrid from '@/components/grid/SimpleGrid'
import { getLeavers, type Leaver } from '@/db'
import { formatCalendarDate } from '@/lib/datetime'
import type { GridColumn } from '@/lib/grid/columns'
import { rowLink } from '@/lib/grid/styles'
import { roleLabels } from '@/lib/roleLabels'
import {
  isPastRetention,
  retentionEndsOn,
  STAFF_RECORD_RETENTION_YEARS,
} from '@/lib/staffLeavers'
import type { StaffRole } from '@/types/next-auth'

function nameOf(leaver: Leaver): string {
  return `${leaver.title} ${leaver.first_name} ${leaver.last_name}`
}

/**
 * Leavers, apart from current staff: their HR records are kept but they no
 * longer work here, so there is no compliance status to show. Each says when
 * its record can be removed. Renders nothing when nobody has left.
 */
export default async function LeaversList({
  today,
}: {
  today: string
}): Promise<React.ReactElement | null> {
  const leavers = await getLeavers(today)
  if (leavers.length === 0) return null

  function keptUntil(leaver: Leaver): string {
    return isPastRetention(leaver.left_on, today)
      ? 'Past retention period'
      : `Keep until ${formatCalendarDate(retentionEndsOn(leaver.left_on))}`
  }

  function recordLink(leaver: Leaver): React.ReactElement {
    return (
      <Link
        href={`/hr/staff/${leaver.id}`}
        className={`font-medium ${rowLink}`}
      >
        View
      </Link>
    )
  }

  const columns: GridColumn<Leaver>[] = [
    { id: 'name', header: 'Staff member', primary: true, cell: nameOf },
    {
      id: 'role',
      header: 'Role',
      cell: (l) => roleLabels[l.role as StaffRole] ?? l.role,
    },
    {
      id: 'left_on',
      header: 'Last working day',
      className: 'whitespace-nowrap',
      cell: (l) => formatCalendarDate(l.left_on),
    },
    {
      id: 'record',
      header: 'Record',
      className: 'whitespace-nowrap',
      cell: keptUntil,
    },
    {
      id: 'actions',
      header: 'Actions',
      srOnlyHeader: true,
      align: 'right',
      className: 'whitespace-nowrap',
      cell: recordLink,
    },
  ]

  return (
    <section aria-labelledby="leavers-heading" className="mt-10 space-y-3">
      <div>
        <h2
          id="leavers-heading"
          className="text-base font-semibold text-gray-900"
        >
          Leavers
        </h2>
        <p className="text-sm text-gray-500">
          Records are kept for {STAFF_RECORD_RETENTION_YEARS} years after the
          last working day. Once past that, review whether they are still
          needed.
        </p>
      </div>
      <SimpleGrid
        columns={columns}
        rows={leavers}
        getRowKey={(l) => l.id}
        mobile="stacked"
        stacked={{
          title: (l) => <span className="wrap-anywhere">{nameOf(l)}</span>,
          titleAside: recordLink,
          details: (l) => [
            `Left ${formatCalendarDate(l.left_on)}`,
            keptUntil(l),
          ],
        }}
        rowTestId={(l) => `leaver-row-${l.id}`}
      />
    </section>
  )
}
