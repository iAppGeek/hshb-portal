import { type Metadata } from 'next'
import Link from 'next/link'

import { requireRouteAccess } from '@/auth/require'
import {
  getAllStaff,
  getBehaviourCategories,
  getClassOptionsAllYears,
  getProgressChanges,
  getProgressSkills,
  getStudentSummaries,
} from '@/db'
import { parseChangeQuery, type ChangeQuery } from '@/lib/changeQuery'
import { feedPageHref } from '@/lib/feedQuery'

import PageHeader from '../../_components/PageHeader'

import ChangeFilters from './ChangeFilters'
import ChangeList from './ChangeList'

export const metadata: Metadata = { title: 'Progress change log' }

const PAGE_SIZE = 50

export default async function ProgressChangesPage({
  searchParams,
}: {
  searchParams: Promise<ChangeQuery>
}): Promise<React.ReactElement> {
  await requireRouteAccess('/progress/changes')
  const query = await searchParams
  const filter = parseChangeQuery(query)
  const [changes, staff, classOptions, students, categories, skills] =
    await Promise.all([
      getProgressChanges({
        staffId: filter.staffId,
        classId: filter.classId,
        studentId: filter.studentId,
        entity: filter.entity,
        action: filter.action,
        from: filter.from,
        to: filter.to,
        limit: PAGE_SIZE + 1,
        offset: (filter.page - 1) * PAGE_SIZE,
      }),
      getAllStaff(),
      getClassOptionsAllYears(),
      getStudentSummaries(),
      getBehaviourCategories(),
      getProgressSkills(),
    ])
  const classes = classOptions.map((c) => ({
    id: c.id,
    name: c.name,
    year: c.year_code,
  }))
  const names = Object.fromEntries([
    ...categories.map((c) => [c.id, c.name]),
    ...skills.map((s) => [s.id, s.name]),
  ])

  return (
    <div className="max-w-4xl">
      <PageHeader
        title="Progress change log"
        subtitle="Everything added, changed or deleted, including deleted entries"
        backHref="/progress"
        backLabel="Progress"
      />
      <div className="space-y-4">
        <ChangeFilters
          values={query}
          staff={staff}
          classes={classes}
          students={students}
        />
        <div className="overflow-hidden rounded-xl bg-white shadow-sm ring-1 ring-gray-200">
          <ChangeList changes={changes.slice(0, PAGE_SIZE)} names={names} />
          {(filter.page > 1 || changes.length > PAGE_SIZE) && (
            <nav className="flex justify-between border-t border-gray-100 px-6 py-3 text-sm">
              {filter.page > 1 ? (
                <Link
                  href={feedPageHref(query, filter.page - 1)}
                  className="font-medium text-blue-600 hover:text-blue-800"
                >
                  ← Newer
                </Link>
              ) : (
                <span />
              )}
              {changes.length > PAGE_SIZE && (
                <Link
                  href={feedPageHref(query, filter.page + 1)}
                  className="font-medium text-blue-600 hover:text-blue-800"
                >
                  Older →
                </Link>
              )}
            </nav>
          )}
        </div>
      </div>
    </div>
  )
}
