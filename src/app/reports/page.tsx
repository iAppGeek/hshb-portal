import { Suspense } from 'react'
import { type Metadata } from 'next'
import Link from 'next/link'

import { requireRouteAccess } from '@/auth/require'
import {
  formatCalendarDate,
  formatTimeInSchoolTz,
  todayInSchoolTz,
} from '@/lib/datetime'
import { summariseAttendance } from '@/lib/attendanceSummary'
import { personName } from '@/lib/format'
import { logError } from '@/lib/log'
import { countEmployedDays } from '@/lib/staffLeavers'
import { isTeachingStaff } from '@/lib/permissions'
import type { StaffRole } from '@/types/next-auth'
import {
  type AcademicYearRow,
  getAcademicYears,
  getStaffWorkingBetween,
  getStaffAttendedCount,
  getStaffAttendanceByDateRange,
  getAttendanceByDateRange,
  getRegistersByDateRange,
  getEnrolmentsInRange,
  getIncidentCountsByDateRange,
  getWorstAttenders,
} from '@/db'

import PageHeader from '../_components/PageHeader'

import ReportsModeSelector from './_components/ReportsModeSelector'
import type { ReportMode } from './_components/ReportsModeSelector'
import CalculationHelp from './_components/CalculationHelp'
import DayReport from './_components/DayReport'
import PeriodReport from './_components/PeriodReport'
import type { StaffDaysWorkedRow } from './_components/PeriodReport'
import PeriodReportSkeleton from './_components/PeriodReportSkeleton'
import ReportError from './_components/ReportError'

export const metadata: Metadata = { title: 'Reports' }

const fmtShort = (d: string) =>
  formatCalendarDate(d, {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  })

/**
 * The academic year marked current, or why "This academic year" can't be
 * shown: none is marked, it hasn't started, or it couldn't be loaded.
 */
async function currentAcademicYear(
  today: string,
): Promise<
  { year: AcademicYearRow; error: null } | { year: null; error: string }
> {
  let years: AcademicYearRow[]
  try {
    years = await getAcademicYears()
  } catch (err) {
    logError('reports.academicYear', err)
    return {
      year: null,
      error:
        'The academic year could not be loaded. Try again, or choose another period.',
    }
  }
  const year = years.find((y) => y.is_current)
  if (!year) {
    return {
      year: null,
      error:
        'No academic year is marked as current. An admin can mark one under Admin → Academic years.',
    }
  }
  if (year.start_date > today) {
    return {
      year: null,
      error: `Academic year ${year.code} starts on ${fmtShort(year.start_date)}, so there is nothing to report yet. Choose another period.`,
    }
  }
  return { year, error: null }
}

export default async function ReportsPage({
  searchParams,
}: {
  searchParams: Promise<{
    mode?: string
    date?: string
    month?: string
    from?: string
    to?: string
  }>
}) {
  await requireRouteAccess('/reports')

  const today = todayInSchoolTz()
  const params = await searchParams

  const mode: ReportMode =
    params.mode === 'month' || params.mode === 'range' || params.mode === 'year'
      ? params.mode
      : 'day'

  // Derive date params for each mode
  const selectedDate = params.date ?? today
  const selectedMonth = params.month ?? today.slice(0, 7)
  const [yearNum, monthNum] = selectedMonth.split('-').map(Number)
  const monthStart = `${yearNum}-${String(monthNum).padStart(2, '0')}-01`
  const monthEnd = new Date(Date.UTC(yearNum, monthNum, 0))
    .toISOString()
    .split('T')[0]

  const todayAtNoonUtc = new Date(`${today}T12:00:00Z`)
  todayAtNoonUtc.setUTCDate(todayAtNoonUtc.getUTCDate() - 7)
  const sevenDaysAgo = todayAtNoonUtc.toISOString().split('T')[0]
  const rangeFrom = params.from ?? sevenDaysAgo
  const rangeTo = params.to ?? today

  // This academic year: from its first day to today (or its last day, if
  // that has passed).
  const { year, error: yearError } =
    mode === 'year'
      ? await currentAcademicYear(today)
      : { year: null, error: null }
  const yearEnd = year && year.end_date < today ? year.end_date : today

  // Selector props
  const selectorProps = {
    mode,
    date: selectedDate,
    month: selectedMonth,
    from: rangeFrom,
    to: rangeTo,
  }

  // Build heading subtitle
  let subtitle: string
  let badgeLabel: string | null = null
  let badgeColor = 'bg-amber-500'

  if (mode === 'day') {
    subtitle = formatCalendarDate(selectedDate, {
      weekday: 'long',
      day: 'numeric',
      month: 'long',
      year: 'numeric',
    })
    if (selectedDate === today) {
      badgeLabel = 'Today'
      badgeColor = 'bg-green-500'
    } else if (selectedDate < today) {
      badgeLabel = 'Historical'
    } else {
      badgeLabel = 'Future'
    }
  } else if (mode === 'month') {
    subtitle = formatCalendarDate(monthStart, {
      month: 'long',
      year: 'numeric',
    })
  } else if (year) {
    subtitle = `Academic year ${year.code} · ${fmtShort(year.start_date)} – ${fmtShort(yearEnd)}`
  } else if (mode === 'year') {
    subtitle = 'This academic year'
  } else {
    subtitle = `${fmtShort(rangeFrom)} – ${fmtShort(rangeTo)}`
  }

  const headerAction = (
    <div className="flex items-center gap-2 print:hidden">
      {badgeLabel && (
        <span
          className={`rounded-full px-2 py-0.5 text-xs font-medium text-white ${badgeColor}`}
        >
          {badgeLabel}
        </span>
      )}
      <ReportsModeSelector {...selectorProps} />
    </div>
  )

  // ── Day mode ───────────────────────────────────────────────────────────────
  if (mode === 'day') {
    const [staff, staffAttendedCount, attendanceRows, registers, enrolments] =
      await Promise.all([
        getStaffWorkingBetween(selectedDate, selectedDate),
        getStaffAttendedCount(selectedDate),
        getAttendanceByDateRange(selectedDate, selectedDate),
        getRegistersByDateRange(selectedDate, selectedDate),
        getEnrolmentsInRange(selectedDate, selectedDate),
      ])

    const teachingStaff = staff.filter((s) =>
      isTeachingStaff(s.role as StaffRole),
    )

    const summary = summariseAttendance(attendanceRows, registers, enrolments, [
      selectedDate,
    ])
    const totals = summary.byDate[selectedDate]
    const showYearCode =
      new Set(summary.classes.map((c) => c.class.yearCode)).size > 1

    const enrolmentByClass = summary.classes.map((cls) => ({
      name: showYearCode
        ? `${cls.class.name} (${cls.class.yearCode})`
        : cls.class.name,
      enrolled: cls.enrolled,
      presentCount: cls.firstRecordedAt ? cls.present : null,
      attendanceCreatedAt: cls.firstRecordedAt
        ? formatTimeInSchoolTz(cls.firstRecordedAt)
        : null,
      attendanceUpdatedAt: cls.lastUpdatedAt
        ? formatTimeInSchoolTz(cls.lastUpdatedAt)
        : null,
    }))

    const pct = (n: number, total: number) =>
      total > 0 ? `${Math.round((n / total) * 100)}%` : '—'

    const stats = [
      {
        label: 'Staff Attendance',
        value: `${staffAttendedCount}/${teachingStaff.length}`,
        sub: pct(staffAttendedCount, teachingStaff.length),
        help: (
          <CalculationHelp label="How staff attendance % is worked out">
            <p>
              <strong>Staff attendance %</strong> = staff who signed in on this
              day ÷ teaching staff (teachers and the headteacher).
            </p>
          </CalculationHelp>
        ),
      },
      {
        label: 'Student Attendance',
        value: `${totals.distinctPresent}/${totals.distinctEnrolled}`,
        sub: pct(totals.distinctPresent, totals.distinctEnrolled),
        help: (
          <CalculationHelp label="How student attendance % is worked out">
            <p>
              <strong>Student attendance %</strong> = students marked present or
              late ÷ students enrolled in a class on this day.
            </p>
            <p>
              A student in two classes counts once. Students in a class whose
              register hasn&rsquo;t been taken count as not present.
            </p>
          </CalculationHelp>
        ),
      },
      {
        label: 'Students late',
        value: totals.distinctLate,
        sub: null,
      },
    ]

    return (
      <>
        <PageHeader
          title="Reports & Analytics"
          subtitle={subtitle}
          action={headerAction}
        />
        <DayReport stats={stats} enrolmentByClass={enrolmentByClass} />
      </>
    )
  }

  if (yearError !== null) {
    return (
      <>
        <PageHeader
          title="Reports & Analytics"
          subtitle={subtitle}
          action={headerAction}
        />
        <ReportError title="This academic year can’t be shown">
          {yearError}
        </ReportError>
      </>
    )
  }

  // ── Month / Range / Academic year mode ─────────────────────────────────────
  const startDate = year
    ? year.start_date
    : mode === 'month'
      ? monthStart
      : rangeFrom
  const endDate = year ? yearEnd : mode === 'month' ? monthEnd : rangeTo
  const fullReportHref = `/reports/full-attendance?${new URLSearchParams({ from: startDate, to: endDate })}`

  return (
    <>
      <PageHeader
        title="Reports & Analytics"
        subtitle={subtitle}
        action={headerAction}
      />
      <div className="mb-6 flex flex-col gap-3 rounded-xl bg-white px-6 py-4 shadow-sm ring-1 ring-gray-200 sm:flex-row sm:items-center sm:justify-between print:hidden">
        <div>
          <div className="flex items-center gap-1.5">
            <h2 className="text-sm font-semibold text-gray-900">
              Full attendance report
            </h2>
            <CalculationHelp label="How the full report’s attendance % is worked out">
              <p>
                <strong>Attendance %</strong> = sessions attended ÷ sessions
                possible. A session is one student on one taken register;
                present and late count as attended.
              </p>
              <p>
                It leaves out students who have left, test classes, registers
                not taken on a Wednesday or Saturday, and Wednesday registers
                for Nursery to Year 2, so its figures can differ from the
                summary below.
              </p>
            </CalculationHelp>
          </div>
          <p className="mt-0.5 text-sm text-gray-500">
            A page for the whole school and a page for each class, for{' '}
            {fmtShort(startDate)} –{' '}
            {fmtShort(endDate < today ? endDate : today)}. Print it or save it
            as a PDF.
          </p>
        </div>
        <Link
          href={fullReportHref}
          className="shrink-0 rounded-lg bg-blue-600 px-4 py-2 text-center text-sm font-medium text-white shadow-sm transition hover:bg-blue-700"
        >
          Open full report
        </Link>
      </div>
      <Suspense fallback={<PeriodReportSkeleton />}>
        <PeriodReportSection startDate={startDate} endDate={endDate} />
      </Suspense>
    </>
  )
}

/** The share of their possible days someone worked; -1 with none possible. */
function workedShare(row: StaffDaysWorkedRow): number {
  return row.possibleDays > 0 ? row.daysWorked / row.possibleDays : -1
}

export async function PeriodReportSection({
  startDate,
  endDate,
}: {
  startDate: string
  endDate: string
}) {
  let data
  try {
    data = await Promise.all([
      getStaffAttendanceByDateRange(startDate, endDate),
      getAttendanceByDateRange(startDate, endDate),
      getRegistersByDateRange(startDate, endDate),
      getEnrolmentsInRange(startDate, endDate),
      getStaffWorkingBetween(startDate, endDate),
      getIncidentCountsByDateRange(startDate, endDate),
      getWorstAttenders(startDate, endDate),
    ])
  } catch (err) {
    // Keep the rest of the page (and the period picker) usable.
    logError('reports.period', err, { startDate, endDate })
    return (
      <ReportError title="This report could not be loaded">
        Try again, or choose a shorter period.
      </ReportError>
    )
  }
  const [
    staffAttendanceRows,
    attendanceRows,
    registers,
    enrolments,
    staff,
    incidentCounts,
    worstAttenders,
  ] = data

  // Staff days worked
  const staffAttendanceMap = new Map<string, Set<string>>()
  for (const row of staffAttendanceRows) {
    if (!staffAttendanceMap.has(row.staff_id)) {
      staffAttendanceMap.set(row.staff_id, new Set())
    }
    staffAttendanceMap.get(row.staff_id)!.add(row.date)
  }

  // School days = any date where staff signed in OR attendance was taken
  const schoolDayDatesSet = new Set([
    ...staffAttendanceRows.map((r) => r.date),
    ...registers.map((r) => r.date),
  ])
  const totalSchoolDays = schoolDayDatesSet.size

  // Per-date record counts
  const staffCountByDate = new Map<string, number>()
  for (const row of staffAttendanceRows) {
    staffCountByDate.set(row.date, (staffCountByDate.get(row.date) ?? 0) + 1)
  }
  const attendanceCountByDate = new Map<string, number>()
  for (const row of attendanceRows) {
    attendanceCountByDate.set(
      row.date,
      (attendanceCountByDate.get(row.date) ?? 0) + 1,
    )
  }

  const schoolDayDates = [...schoolDayDatesSet].sort().map((date) => ({
    date,
    staffCount: staffCountByDate.get(date) ?? 0,
    attendanceCount: attendanceCountByDate.get(date) ?? 0,
  }))

  const teachingStaff = staff.filter((s) =>
    isTeachingStaff(s.role as StaffRole),
  )

  // Each person is out of the school days they were employed for: someone
  // who started or left part-way, or was away between two periods, isn't
  // counted absent on days they didn't work here.
  const allSchoolDays = [...schoolDayDatesSet]
  const staffDaysWorked: StaffDaysWorkedRow[] = teachingStaff
    .map((s) => ({
      name: personName(s),
      role: s.role,
      daysWorked: staffAttendanceMap.get(s.id)?.size ?? 0,
      possibleDays: countEmployedDays(s.employments, allSchoolDays),
      dates: [...(staffAttendanceMap.get(s.id) ?? [])].sort(),
    }))
    // Each row has its own possible days, so rank by the share of them worked
    // (no possible days ranks last), then by days worked.
    .sort(
      (a, b) => workedShare(b) - workedShare(a) || b.daysWorked - a.daysWorked,
    )

  // Per-class attendance. Possible attendance counts only the dates that
  // class's register was taken. An untaken day is not an absence.
  const summary = summariseAttendance(
    attendanceRows,
    registers,
    enrolments,
    schoolDayDates.map((d) => d.date),
  )
  const showYearCode =
    new Set(summary.classes.map((c) => c.class.yearCode)).size > 1

  const classSummary = summary.classes.map((cls) => ({
    name: showYearCode
      ? `${cls.class.name} (${cls.class.yearCode})`
      : cls.class.name,
    enrolled: cls.enrolled,
    presentCount: cls.present,
    absentCount: cls.absent,
    lateCount: cls.late,
    possible: cls.possible,
  }))

  return (
    <PeriodReport
      staffDaysWorked={staffDaysWorked}
      totalSchoolDays={totalSchoolDays}
      schoolDayDates={schoolDayDates}
      classSummary={classSummary}
      incidentCounts={incidentCounts}
      worstAttenders={worstAttenders}
    />
  )
}
