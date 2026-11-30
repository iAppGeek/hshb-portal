import { type Metadata } from 'next'

import { requireRouteAccess } from '@/auth/require'
import { todayInSchoolTz } from '@/lib/datetime'

import PageHeader from '../_components/PageHeader'

import LeaversPastRetention from './_components/LeaversPastRetention'
import StaffPayrollList from './_components/StaffPayrollList'

export const metadata: Metadata = { title: 'HR' }

export default async function HrPage(): Promise<React.ReactElement> {
  await requireRouteAccess('/hr')

  return (
    <div>
      <PageHeader title="HR" subtitle="Staff payroll and compliance records." />

      <LeaversPastRetention today={todayInSchoolTz()} />

      <StaffPayrollList />
    </div>
  )
}
