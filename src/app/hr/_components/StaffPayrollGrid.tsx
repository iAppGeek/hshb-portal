'use client'

import Link from 'next/link'

import FunctionalGrid, {
  type FunctionalGridColumn,
} from '@/clientComponents/grid/FunctionalGrid'
import StatusBadge from '@/components/StatusBadge'
import type { StackedRowSpec } from '@/lib/grid/columns'
import { rowLink } from '@/lib/grid/styles'
import { compareNullableText } from '@/lib/grid/sort'
import { STATUS_LABELS, type StatusLevel } from '@/lib/hrStatus'

/** One HR list row, with everything already worked out on the server. */
export type StaffPayrollGridRow = {
  id: string
  title: string
  first_name: string
  last_name: string
  hasRecord: boolean
  dbsLabel: string
  dbsLevel: StatusLevel
  dbsReasons: string[]
  /** Date DBS was checked (YYYY-MM-DD), or null when there is none to sort on. */
  dbsCheckedOn: string | null
  statusLevel: StatusLevel
  statusReasons: string[]
  lapsed: boolean
}

// Worst first when ascending, so action-needed staff are at the top.
const LEVEL_RANK: Record<StatusLevel, number> = {
  error: 0,
  warning: 1,
  ok: 2,
}

function fullName(m: StaffPayrollGridRow): string {
  return `${m.title} ${m.first_name} ${m.last_name}`
}

function compareName(a: StaffPayrollGridRow, b: StaffPayrollGridRow): number {
  return (
    a.last_name.localeCompare(b.last_name) ||
    a.first_name.localeCompare(b.first_name)
  )
}

function dbsBadge(m: StaffPayrollGridRow): React.ReactElement {
  return (
    <StatusBadge level={m.dbsLevel} label={m.dbsLabel} reasons={m.dbsReasons} />
  )
}

function statusBadge(m: StaffPayrollGridRow): React.ReactElement {
  return (
    <StatusBadge
      level={m.statusLevel}
      label={STATUS_LABELS[m.statusLevel]}
      reasons={m.statusReasons}
    />
  )
}

function editLink(m: StaffPayrollGridRow): React.ReactElement {
  return (
    <Link href={`/hr/staff/${m.id}`} className={`font-medium ${rowLink}`}>
      {m.hasRecord ? 'Edit' : 'Add record'}
    </Link>
  )
}

const columns: FunctionalGridColumn<StaffPayrollGridRow>[] = [
  {
    id: 'staff_member',
    header: 'Staff member',
    cell: (info) => fullName(info.row.original),
    sortFn: (a, b) => compareName(a.original, b.original),
    meta: { primary: true },
  },
  {
    id: 'dbs_checked',
    header: 'DBS checked',
    cell: (info) => dbsBadge(info.row.original),
    // Errors group at one end (the top when ascending), then by check date.
    sortFn: (a, b) =>
      LEVEL_RANK[a.original.dbsLevel] - LEVEL_RANK[b.original.dbsLevel] ||
      compareNullableText(a.original.dbsCheckedOn, b.original.dbsCheckedOn) ||
      compareName(a.original, b.original),
    meta: { className: 'whitespace-nowrap' },
  },
  {
    id: 'status',
    header: 'Status',
    cell: (info) => statusBadge(info.row.original),
    sortFn: (a, b) =>
      LEVEL_RANK[a.original.statusLevel] - LEVEL_RANK[b.original.statusLevel] ||
      compareName(a.original, b.original),
    meta: { className: 'whitespace-nowrap' },
  },
  {
    id: 'actions',
    header: 'Actions',
    cell: (info) => editLink(info.row.original),
    enableSorting: false,
    meta: {
      srOnlyHeader: true,
      align: 'right',
      className: 'whitespace-nowrap',
    },
  },
]

const stacked: StackedRowSpec<StaffPayrollGridRow> = {
  // An unbroken long name would otherwise widen every row.
  title: (m) => <span className="wrap-anywhere">{fullName(m)}</span>,
  titleAside: editLink,
  details: (m) => [<span key="dbs">DBS {dbsBadge(m)}</span>, statusBadge(m)],
}

export default function StaffPayrollGrid({
  rows,
}: {
  rows: StaffPayrollGridRow[]
}): React.ReactElement {
  return (
    <FunctionalGrid
      data={rows}
      columns={columns}
      getRowId={(m) => m.id}
      // On a phone each row is the name and Edit, with both statuses
      // beneath, so nothing needs a sideways scroll.
      mobile="stacked"
      stacked={stacked}
      initialSorting={[{ id: 'staff_member', desc: false }]}
      rowClassName={(m) => (m.lapsed ? 'bg-red-50' : undefined)}
      rowTestId={(m) => `payroll-row-${m.id}`}
      emptyMessage="No staff found."
    />
  )
}
