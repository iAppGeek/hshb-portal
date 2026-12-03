import { type Metadata } from 'next'

import { requireRouteAccess } from '@/auth/require'
import FitSheets from '@/components/attendance-report/FitSheets'
import FullAttendanceReport from '@/components/attendance-report/FullAttendanceReport'
import ReportPrintSetup from '@/components/attendance-report/ReportPrintSetup'
import SavePdfButton from '@/components/attendance-report/SavePdfButton'
import { getFullAttendanceReport, getReportClasses } from '@/db'
import {
  formatCalendarDate,
  formatDateTimeInSchoolTz,
  todayInSchoolTz,
} from '@/lib/datetime'
import {
  buildFullAttendanceReport,
  parseReportRange,
  reportScope,
} from '@/lib/fullAttendanceReport'

import PageHeader from '../../_components/PageHeader'

type SearchParams = Promise<{ from?: string; to?: string }>

const shortDate = (date: string) =>
  formatCalendarDate(date, { day: 'numeric', month: 'short', year: 'numeric' })

/** The title is the PDF's suggested file name. */
export async function generateMetadata({
  searchParams,
}: {
  searchParams: SearchParams
}): Promise<Metadata> {
  const { from, to } = await searchParams
  const range = parseReportRange(from, to, todayInSchoolTz())
  if (!range) return { title: 'Full attendance report' }
  return {
    title: {
      absolute: `HSHB Attendance Report ${shortDate(range.from)} – ${shortDate(range.to)}`,
    },
  }
}

export default async function FullAttendanceReportPage({
  searchParams,
}: {
  searchParams: SearchParams
}) {
  await requireRouteAccess('/reports/full-attendance')

  const { from, to } = await searchParams
  const range = parseReportRange(from, to, todayInSchoolTz())

  if (!range) {
    return (
      <>
        <PageHeader
          title="Full attendance report"
          backHref="/reports"
          backLabel="Reports"
        />
        <p className="rounded-xl bg-white px-6 py-4 text-sm text-gray-600 shadow-sm ring-1 ring-gray-200">
          Choose a date range on the Reports page that has already started, then
          open the full report from there.
        </p>
      </>
    )
  }

  const sources = await getReportClasses(range.from, range.to)
  const data = await getFullAttendanceReport(
    reportScope(range.from, range.to, sources),
  )
  const report = buildFullAttendanceReport({ ...range, sources, data })
  const generated = formatDateTimeInSchoolTz(new Date().toISOString())
  const backHref = `/reports?${new URLSearchParams({ mode: 'range', ...range })}`

  return (
    <>
      <ReportPrintSetup />
      <div className="print:hidden">
        <PageHeader
          title="Full attendance report"
          subtitle={`${shortDate(range.from)} – ${shortDate(range.to)} · ${report.classes.length + 1} pages`}
          backHref={backHref}
          backLabel="Reports"
          action={<SavePdfButton />}
        />
        <p className="-mt-3 mb-6 text-sm text-gray-500">
          Download PDF opens the print dialog: choose{' '}
          <strong className="font-medium text-gray-700">Save as PDF</strong> as
          the destination. Each sheet below is one A4 page.
        </p>
      </div>
      <FitSheets />
      <FullAttendanceReport report={report} generated={generated} />
    </>
  )
}
