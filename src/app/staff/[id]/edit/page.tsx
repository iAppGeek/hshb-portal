import { type Metadata } from 'next'
import Link from 'next/link'
import { notFound, redirect } from 'next/navigation'

import { requireSession } from '@/auth/require'
import { getStaffById } from '@/db'
import { formatCalendarDate, todayInSchoolTz } from '@/lib/datetime'
import { canEditStaff, canManageHr } from '@/lib/permissions'

import PageHeader, { RequiredFieldsNote } from '../../../_components/PageHeader'
import { saveStaffAction } from '../../actions'
import StaffForm from '../../StaffForm'

import StaffLeaverSection from './StaffLeaverSection'

export const metadata: Metadata = { title: 'Edit Staff Member' }

export default async function EditStaffPage({
  params,
}: {
  params: Promise<{ id: string }>
}) {
  const actor = await requireSession()
  const role = actor.role

  if (!canEditStaff(role)) {
    redirect('/staff')
  }

  const { id } = await params
  const staff = await getStaffById(id)

  if (!staff) {
    notFound()
  }

  return (
    <div className="max-w-2xl">
      <PageHeader
        title={`Edit Staff: ${staff.last_name}, ${staff.first_name}`}
        subtitle={RequiredFieldsNote}
        backHref="/staff"
        backLabel="Staff"
      />

      {staff.left_on !== null && (
        <div className="mb-6 flex flex-wrap items-center gap-3 rounded-xl bg-white p-6 shadow-sm ring-1 ring-gray-200">
          <span className="inline-flex items-center rounded-full bg-gray-100 px-2.5 py-0.5 text-xs font-medium text-gray-600">
            Left
          </span>
          <p className="text-sm text-gray-700">
            Last working day {formatCalendarDate(staff.left_on)}
          </p>
          {canManageHr(role) && (
            <Link
              href={`/hr/staff/${staff.id}`}
              className="text-sm font-medium text-blue-600 hover:text-blue-800"
            >
              HR record
            </Link>
          )}
        </div>
      )}

      <StaffForm
        initial={staff}
        today={todayInSchoolTz()}
        action={saveStaffAction.bind(null, staff.id)}
        submitLabel="Save changes"
      />

      {staff.left_on === null && staff.id === actor.staffId && (
        <p className="mt-6 text-sm text-gray-500">
          To mark yourself as a leaver, ask another admin.
        </p>
      )}

      {staff.left_on === null && staff.id !== actor.staffId && (
        <div className="mt-6">
          <StaffLeaverSection
            staffId={staff.id}
            startedOn={staff.started_on}
            today={todayInSchoolTz()}
          />
        </div>
      )}
    </div>
  )
}
