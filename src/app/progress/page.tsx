import { type Metadata } from 'next'
import Link from 'next/link'
import { redirect } from 'next/navigation'

import { requireRouteAccess } from '@/auth/require'
import {
  getAcademicYears,
  getClassesByAcademicYear,
  getClassesByTeacher,
  getCurrentAcademicYear,
} from '@/db'
import { resolveYearId } from '@/lib/academicYears'
import { personName } from '@/lib/format'
import {
  canManageProgressSettings,
  canViewPastYearProgress,
  isTeacher,
} from '@/lib/permissions'

import EmptyState from '../_components/EmptyState'
import PageHeader from '../_components/PageHeader'
import YearSelector from '../_components/YearSelector'

export const metadata: Metadata = { title: 'Progress' }

export default async function ProgressPage({
  searchParams,
}: {
  searchParams: Promise<{ year?: string }>
}): Promise<React.ReactElement> {
  const actor = await requireRouteAccess('/progress')
  const { year: qYear } = await searchParams
  const currentYear = await getCurrentAcademicYear()

  if (isTeacher(actor.role)) {
    const classes = await getClassesByTeacher(actor.staffId)
    // One class: straight to its lesson page.
    if (classes.length === 1) redirect(`/progress/${classes[0].id}`)
    return (
      <div className="max-w-4xl">
        <PageHeader title="Progress" />
        <ClassList classes={classes} />
      </div>
    )
  }

  // Admin and headteacher choose any year; the secretary sees the current one.
  const pastYears = canViewPastYearProgress(actor.role)
  const years = pastYears ? await getAcademicYears() : []
  const yearId = pastYears
    ? resolveYearId(years, qYear, currentYear.id)
    : currentYear.id
  const classes = await getClassesByAcademicYear(yearId)

  return (
    <div className="max-w-4xl">
      <PageHeader
        title="Progress"
        action={
          <div className="flex items-center gap-3">
            {canManageProgressSettings(actor.role) && (
              <Link
                href="/progress/settings"
                className="rounded-lg bg-gray-100 px-4 py-2 text-sm font-medium text-gray-700 shadow-sm transition hover:bg-gray-200"
              >
                Settings
              </Link>
            )}
            {pastYears && (
              <YearSelector years={years} value={yearId} basePath="/progress" />
            )}
          </div>
        }
      />
      <ClassList classes={classes} />
    </div>
  )
}

type ListedClass = {
  id: string
  name: string
  year_group: string
  active: boolean
  student_count: number
  teacher: {
    first_name: string
    last_name: string
    display_name: string | null
  } | null
}

function ClassList({
  classes,
}: {
  classes: ListedClass[]
}): React.ReactElement {
  if (classes.length === 0) return <EmptyState message="No classes to show." />
  return (
    <ul className="divide-y divide-gray-100 overflow-hidden rounded-xl bg-white shadow-sm ring-1 ring-gray-200">
      {classes.map((cls) => (
        <li key={cls.id}>
          <Link
            href={`/progress/${cls.id}`}
            className="flex items-center justify-between gap-4 px-6 py-4 transition hover:bg-gray-50"
          >
            <div>
              <p className="font-medium text-gray-900">
                {cls.name}
                {!cls.active && (
                  <span className="ml-2 text-xs font-normal text-gray-400">
                    (completed)
                  </span>
                )}
              </p>
              <p className="text-sm text-gray-500">
                {cls.year_group} · {personName(cls.teacher)}
              </p>
            </div>
            <span className="text-sm text-gray-500">
              {cls.student_count}{' '}
              {cls.student_count === 1 ? 'student' : 'students'}
            </span>
          </Link>
        </li>
      ))}
    </ul>
  )
}
