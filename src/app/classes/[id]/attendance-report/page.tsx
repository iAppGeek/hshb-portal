import { type Metadata } from 'next'
import Form from 'next/form'
import { notFound } from 'next/navigation'

import { requireSession } from '@/auth/require'
import FitSheets from '@/components/attendance-report/FitSheets'
import { ClassAttendanceReport } from '@/components/attendance-report/FullAttendanceReport'
import ReportPrintSetup from '@/components/attendance-report/ReportPrintSetup'
import SavePdfButton from '@/components/attendance-report/SavePdfButton'
import {
  getAttendanceReportClass,
  getClassAttendanceReport,
  getReportClasses,
} from '@/db'
import {
  formatCalendarDate,
  formatDateTimeInSchoolTz,
  todayInSchoolTz,
} from '@/lib/datetime'
import {
  buildClassAttendanceReport,
  parseReportRange,
  reportScope,
} from '@/lib/fullAttendanceReport'
import { isTeacher } from '@/lib/permissions'

import PageHeader from '../../../_components/PageHeader'

type Params = Promise<{ id: string }>
type SearchParams = Promise<{ from?: string; to?: string }>

const shortDate = (date: string) =>
  formatCalendarDate(date, { day: 'numeric', month: 'short', year: 'numeric' })

/**
 * The class, if the signed-in staff member may see it: teachers see only
 * their own classes, as on the class's register page.
 */
async function visibleClass(id: string) {
  const actor = await requireSession()
  const cls = await getAttendanceReportClass(id)
  if (!cls) return null
  if (isTeacher(actor.role) && cls.teacherId !== actor.staffId) return null
  return cls
}

/** The class's academic year so far, unless the URL asks for other dates. */
function classRange(
  cls: { yearStart: string; yearEnd: string },
  from: string | undefined,
  to: string | undefined,
) {
  const today = todayInSchoolTz()
  return parseReportRange(from ?? cls.yearStart, to ?? cls.yearEnd, today)
}

/** The title is the PDF's suggested file name. */
export async function generateMetadata({
  params,
  searchParams,
}: {
  params: Params
  searchParams: SearchParams
}): Promise<Metadata> {
  const cls = await visibleClass((await params).id)
  if (!cls) return { title: 'Attendance report' }
  const { from, to } = await searchParams
  const range = classRange(cls, from, to)
  if (!range) return { title: `${cls.name} attendance report` }
  return {
    title: {
      absolute: `HSHB Attendance Report ${cls.name} ${shortDate(range.from)} – ${shortDate(range.to)}`,
    },
  }
}

const inputClass =
  'rounded-lg border border-gray-200 bg-white px-3 py-1.5 text-sm text-gray-700 shadow-sm focus:ring-2 focus:ring-blue-500 focus:outline-none'
const labelClass =
  'mb-1 block text-xs font-medium tracking-wide text-gray-500 uppercase'
const noticeClass =
  'rounded-xl bg-white px-6 py-4 text-sm text-gray-600 shadow-sm ring-1 ring-gray-200'

/**
 * One class's page of the full attendance report. It is worked out by the
 * same queries, over the same classes, as the full report, so it matches
 * that class's sheet there exactly.
 */
export default async function ClassAttendanceReportPage({
  params,
  searchParams,
}: {
  params: Params
  searchParams: SearchParams
}) {
  const { id } = await params
  const cls = await visibleClass(id)
  if (!cls) notFound()

  const { from, to } = await searchParams
  const range = classRange(cls, from, to)
  const href = `/classes/${cls.id}/attendance-report`

  const rangeForm = (
    <Form
      // A new range starts a fresh form, so the inputs show it.
      key={`${range?.from}:${range?.to}`}
      action={href}
      className="mb-6 flex flex-wrap items-end gap-3"
    >
      <div>
        <label htmlFor="report-from" className={labelClass}>
          From
        </label>
        <input
          id="report-from"
          type="date"
          name="from"
          required
          defaultValue={range?.from ?? from ?? cls.yearStart}
          className={inputClass}
        />
      </div>
      <div>
        <label htmlFor="report-to" className={labelClass}>
          To
        </label>
        <input
          id="report-to"
          type="date"
          name="to"
          required
          defaultValue={range?.to ?? to ?? cls.yearEnd}
          className={inputClass}
        />
      </div>
      <button
        type="submit"
        className="rounded-lg bg-white px-3 py-1.5 text-sm font-medium text-gray-700 shadow-sm ring-1 ring-gray-200 transition hover:bg-gray-50"
      >
        Load
      </button>
    </Form>
  )

  const header = (subtitle: string | undefined, action?: React.ReactNode) => (
    <PageHeader
      title={`${cls.name} — Attendance report`}
      subtitle={subtitle}
      backHref={`/classes/${cls.id}`}
      backLabel="Register"
      action={action}
    />
  )

  if (!range) {
    return (
      <>
        {header(undefined)}
        {rangeForm}
        <p className={noticeClass}>
          Choose dates that have already started, with the start before the end.
        </p>
      </>
    )
  }

  const sources = await getReportClasses(range.from, range.to)
  const scope = reportScope(range.from, range.to, sources)
  // Test classes, and classes outside the dates, are not in the report.
  const report = scope.classIds.includes(cls.id)
    ? buildClassAttendanceReport({
        ...range,
        sources,
        data: await getClassAttendanceReport(scope, cls.id),
        classId: cls.id,
      })
    : null
  const dates = `${shortDate(range.from)} – ${shortDate(range.to)}`

  if (!report) {
    return (
      <>
        {header(dates)}
        {rangeForm}
        <p className={noticeClass}>
          {cls.name} has no registers or students between {dates}.
        </p>
      </>
    )
  }

  const generated = formatDateTimeInSchoolTz(new Date().toISOString())

  return (
    <>
      <ReportPrintSetup />
      <div className="print:hidden">
        {header(dates, <SavePdfButton />)}
        <p className="-mt-3 mb-4 text-sm text-gray-500">
          Download PDF opens the print dialog: choose{' '}
          <strong className="font-medium text-gray-700">Save as PDF</strong> as
          the destination. The sheet below is one A4 page, the same as this
          class’s page in the full attendance report.
        </p>
        {rangeForm}
      </div>
      <FitSheets />
      <ClassAttendanceReport report={report} generated={generated} />
    </>
  )
}
