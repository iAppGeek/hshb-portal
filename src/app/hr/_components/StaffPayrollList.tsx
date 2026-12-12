import ComplianceSummaryCard from '@/components/ComplianceSummaryCard'
import { formatCalendarDate, todayInSchoolTz } from '@/lib/datetime'
import {
  DBS_NOT_COMPULSORY_LABEL,
  dbsCheckedStatus,
  hasLapsedCertificate,
  isDbsCompulsory,
  NO_CURRENT_YEAR_MESSAGE,
  staffComplianceStatus,
} from '@/lib/hrStatus'

import EmptyState from '../../_components/EmptyState'
import { loadHrCompliance } from '../_lib/loadHrCompliance'

import StaffPayrollGrid, { type StaffPayrollGridRow } from './StaffPayrollGrid'

function formatDate(date: string): string {
  return formatCalendarDate(date, {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  })
}

export default async function StaffPayrollList(): Promise<React.ReactElement> {
  const today = todayInSchoolTz()
  const { staff, year, summary } = await loadHrCompliance(today)

  if (staff.length === 0) return <EmptyState message="No staff found." />

  const rows: StaffPayrollGridRow[] = staff.map((member) => {
    const dbs = dbsCheckedStatus(member.payroll, year)
    const checkedOn = member.payroll?.dbs_verified
      ? member.payroll.dbs_verified_at
      : null
    const notCompulsory =
      member.payroll !== null && !isDbsCompulsory(member.payroll)
    const insufficient =
      !notCompulsory &&
      Boolean(member.payroll?.dbs_verified) &&
      member.payroll?.dbs_level !== 'enhanced'
    const status = staffComplianceStatus(member.payroll, year, today)
    return {
      id: member.id,
      title: member.title,
      first_name: member.first_name,
      last_name: member.last_name,
      hasRecord: member.payroll !== null,
      dbsLabel: notCompulsory
        ? DBS_NOT_COMPULSORY_LABEL
        : insufficient
          ? 'DBS insufficient'
          : checkedOn
            ? formatDate(checkedOn)
            : 'Not checked',
      dbsLevel: dbs.level,
      dbsReasons: dbs.reasons,
      dbsCheckedOn: notCompulsory ? null : checkedOn,
      statusLevel: status.level,
      statusReasons: status.reasons,
      lapsed:
        member.payroll !== null && hasLapsedCertificate(member.payroll, today),
    }
  })

  return (
    <div className="space-y-4">
      {summary.noCurrentYear && (
        <p
          role="alert"
          className="rounded-md bg-amber-50 p-4 text-sm font-medium text-amber-800 ring-1 ring-amber-200"
        >
          {NO_CURRENT_YEAR_MESSAGE}
        </p>
      )}

      <ComplianceSummaryCard summary={summary} />

      <StaffPayrollGrid rows={rows} />
    </div>
  )
}
