import Link from 'next/link'

import {
  getBehaviourCategories,
  getClassStudentsInYear,
  getFeedRecorders,
  getProgressFeed,
  getProgressSkills,
  type ProgressClass,
} from '@/db'
import { feedPageHref, parseFeedQuery, type FeedQuery } from '@/lib/feedQuery'
import type { ProgressActor } from '@/lib/progressAccess'

import { withEditRights } from '../_components/editRights'
import FeedFilters from '../_components/FeedFilters'
import Timeline from '../_components/Timeline'

export type ActivityParams = Omit<FeedQuery, 'class'>

const PAGE_SIZE = 50

/**
 * The Activity tab: everything recorded for the class, newest first, with
 * who added and changed each entry and its history.
 */
export default async function ActivityTab({
  cls,
  actor,
  currentYearId,
  today,
  range,
  query,
}: {
  cls: ProgressClass
  actor: ProgressActor
  currentYearId: string
  today: string
  range: { min: string; max: string } | null
  query: ActivityParams
}): Promise<React.ReactElement> {
  const filter = parseFeedQuery(query)
  const [feed, students, recorders, categories, skills] = await Promise.all([
    getProgressFeed({
      classId: cls.id,
      studentId: filter.studentId,
      types: filter.types,
      from: filter.from,
      to: filter.to,
      recordedBy: filter.recordedBy,
      limit: PAGE_SIZE + 1,
      offset: (filter.page - 1) * PAGE_SIZE,
    }),
    getClassStudentsInYear(cls),
    getFeedRecorders(cls.id),
    getBehaviourCategories(),
    getProgressSkills(),
  ])
  const entries = await withEditRights(
    feed.slice(0, PAGE_SIZE),
    actor,
    currentYearId,
    today,
    [cls],
  )
  const names = Object.fromEntries([
    ...categories.map((c) => [c.id, c.name]),
    ...skills.map((s) => [s.id, s.name]),
  ])
  const pageQuery = { ...query, tab: 'activity' }

  return (
    <div className="space-y-4">
      <FeedFilters
        action={`/progress/${cls.id}`}
        keep={{ tab: 'activity' }}
        values={query}
        students={students}
        recorders={recorders}
      />
      <div className="overflow-hidden rounded-xl bg-white shadow-sm ring-1 ring-gray-200">
        <Timeline
          classId={cls.id}
          actor={actor}
          entries={entries}
          names={names}
          categories={categories
            .filter((c) => c.active)
            .map((c) => ({ id: c.id, name: c.name }))}
          dateRange={range}
          showStudent
        />
        {(filter.page > 1 || feed.length > PAGE_SIZE) && (
          <nav className="flex justify-between border-t border-gray-100 px-6 py-3 text-sm">
            {filter.page > 1 ? (
              <Link
                href={feedPageHref(pageQuery, filter.page - 1)}
                className="font-medium text-blue-600 hover:text-blue-800"
              >
                ← Newer
              </Link>
            ) : (
              <span />
            )}
            {feed.length > PAGE_SIZE && (
              <Link
                href={feedPageHref(pageQuery, filter.page + 1)}
                className="font-medium text-blue-600 hover:text-blue-800"
              >
                Older →
              </Link>
            )}
          </nav>
        )}
      </div>
    </div>
  )
}
