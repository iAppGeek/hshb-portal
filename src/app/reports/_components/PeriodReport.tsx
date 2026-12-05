import type { ReactElement } from 'react'

import type { IncidentCounts } from '@/db'
import SimpleGrid from '@/components/grid/SimpleGrid'
import { formatCalendarDate } from '@/lib/datetime'
import type { GridColumn } from '@/lib/grid/columns'
import type { WorstAttenderRow } from '@/lib/studentAttendance'

import SectionCard from '../../_components/SectionCard'

import CalculationHelp from './CalculationHelp'
import SchoolDaysCard from './SchoolDaysCard'
import type { SchoolDayDate } from './SchoolDaysCard'
import WorstAttendersCard from './WorstAttendersCard'

export type StaffDaysWorkedRow = {
  name: string
  role: string
  daysWorked: number
  /** The period's school days that fall in their employment. */
  possibleDays: number
  dates: string[]
}

type ClassSummaryRow = {
  name: string
  enrolled: number
  presentCount: number
  absentCount: number
  lateCount: number
  possible: number
}

type Props = {
  staffDaysWorked: StaffDaysWorkedRow[]
  totalSchoolDays: number
  schoolDayDates: SchoolDayDate[]
  classSummary: ClassSummaryRow[]
  incidentCounts: IncidentCounts
  worstAttenders: WorstAttenderRow[]
}

function formatDateShort(dateStr: string): string {
  const day = formatCalendarDate(dateStr, { weekday: 'short' })
  const match = dateStr.match(/^\d{4}-\d{2}-(\d{2})/)
  const dayOfMonth = match ? Number(match[1]) : ''
  return `${day} ${dayOfMonth}`
}

function pct(n: number, total: number): string {
  return total > 0 ? `${Math.round((n / total) * 100)}%` : '—'
}

export default function PeriodReport({
  staffDaysWorked,
  totalSchoolDays,
  schoolDayDates,
  classSummary,
  incidentCounts,
  worstAttenders,
}: Props): ReactElement {
  const staffColumns: GridColumn<StaffDaysWorkedRow>[] = [
    { id: 'name', header: 'Name', primary: true, cell: (row) => row.name },
    {
      id: 'role',
      header: 'Role',
      className: 'capitalize',
      cell: (row) => row.role,
    },
    {
      id: 'days_worked',
      header: 'Days Worked',
      cell: (row) => (
        <>
          <span className="font-medium">
            {row.daysWorked}/{row.possibleDays}
          </span>{' '}
          <span className="text-gray-400">
            ({pct(row.daysWorked, row.possibleDays)})
          </span>
        </>
      ),
    },
    {
      id: 'dates_signed_in',
      header: 'Dates Signed In',
      cell: (row) =>
        row.dates.length > 0
          ? row.dates.map((d) => formatDateShort(d)).join(', ')
          : '—',
    },
  ]

  const classColumns: GridColumn<ClassSummaryRow>[] = [
    { id: 'class', header: 'Class', primary: true, cell: (row) => row.name },
    { id: 'enrolled', header: 'Enrolled', cell: (row) => row.enrolled },
    {
      id: 'attendance_rate',
      header: 'Attendance %',
      cell: (row) => (
        <span className="font-medium">
          {pct(row.presentCount, row.possible)}
        </span>
      ),
    },
    { id: 'absences', header: 'Absences', cell: (row) => row.absentCount },
    { id: 'late', header: 'Late', cell: (row) => row.lateCount },
  ]

  return (
    <>
      {/* Summary cards */}
      <div className="mb-8 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <SchoolDaysCard
          totalSchoolDays={totalSchoolDays}
          dates={schoolDayDates}
        />
        <div className="group relative rounded-xl bg-white p-4 shadow-sm ring-1 ring-gray-200 sm:p-6">
          <p className="text-sm text-gray-500">Incidents</p>
          <p className="mt-1 flex items-center gap-2">
            <span className="text-3xl font-bold text-gray-900">
              {incidentCounts.total}
            </span>
          </p>
          <span
            role="tooltip"
            className="pointer-events-none absolute bottom-full left-1/2 z-50 mb-2 -translate-x-1/2 rounded-md bg-gray-900 px-2.5 py-1.5 text-xs whitespace-nowrap text-white opacity-0 shadow-lg transition-opacity group-hover:opacity-100"
          >
            Medical, behaviour &amp; other incidents in period
          </span>
        </div>
      </div>

      {/* Incidents summary */}
      {incidentCounts.total > 0 && (
        <div className="mb-8 flex flex-wrap gap-2 text-sm">
          <span className="rounded-full bg-gray-100 px-3 py-1 font-medium text-gray-700">
            {incidentCounts.total} incident
            {incidentCounts.total !== 1 ? 's' : ''}
          </span>
          {incidentCounts.medical > 0 && (
            <span className="rounded-full bg-red-100 px-3 py-1 font-medium text-red-800">
              {incidentCounts.medical} medical
            </span>
          )}
          {incidentCounts.behaviour > 0 && (
            <span className="rounded-full bg-yellow-100 px-3 py-1 font-medium text-yellow-800">
              {incidentCounts.behaviour} behaviour
            </span>
          )}
          {incidentCounts.other > 0 && (
            <span className="rounded-full bg-blue-100 px-3 py-1 font-medium text-blue-800">
              {incidentCounts.other} other
            </span>
          )}
        </div>
      )}

      {/* Staff Days Worked */}
      <div className="mb-8">
        <SectionCard
          title="Staff Days Worked"
          help={
            <CalculationHelp label="How days worked % is worked out">
              <p>
                <strong>Days worked %</strong> = days signed in ÷ school days in
                the period.
              </p>
              <p>
                School days are the dates on which any class took a register or
                any member of staff signed in.
              </p>
            </CalculationHelp>
          }
        >
          <SimpleGrid
            columns={staffColumns}
            rows={staffDaysWorked}
            getRowKey={(row) => row.name}
            frame="none"
            emptyMessage="No staff attendance data for this period"
          />
        </SectionCard>
      </div>

      {/* Attendance Summary by Class */}
      <SectionCard
        title="Attendance Summary by Class"
        help={
          <CalculationHelp label="How attendance % is worked out">
            <p>
              <strong>Attendance %</strong> = present and late marks ÷ students
              on the register, added up over the days the class took a register.
            </p>
            <p>
              Students left unmarked count as not attending. Days with no
              register are left out.
            </p>
            <p>
              Every class and every register counts, on any day of the week, and
              students who have since left count for the days they were in the
              class. The full attendance report leaves these out, so its figures
              can differ.
            </p>
          </CalculationHelp>
        }
      >
        <SimpleGrid
          columns={classColumns}
          rows={classSummary}
          getRowKey={(row) => row.name}
          frame="none"
          emptyMessage="No attendance data for this period"
        />
      </SectionCard>

      <div className="mt-8">
        <WorstAttendersCard rows={worstAttenders} />
      </div>
    </>
  )
}
