import Link from 'next/link'

import {
  getBehaviourCategories,
  getFeedRecorders,
  getProgressFeed,
  getProgressSkills,
} from '@/db'
import { feedPageHref } from '@/lib/feedQuery'
import type { ProgressActor } from '@/lib/progressAccess'

import YearSelector from '../_components/YearSelector'

import { withEditRights } from './_components/editRights'
import FeedFilters from './_components/FeedFilters'
import Timeline from './_components/Timeline'
import { type SchoolFeed, type SchoolFeedQuery } from './schoolFeed'

const PAGE_SIZE = 50

/**
 * Everything recorded in a year's classes, newest first, for admin and
 * headteacher: filter by class, student type and recorder, page through it
 * and download it as CSV.
 */
export default async function SchoolActivity({
  actor,
  currentYearId,
  today,
  query,
  feed,
}: {
  actor: ProgressActor
  currentYearId: string
  today: string
  query: SchoolFeedQuery
  feed: SchoolFeed
}): Promise<React.ReactElement> {
  const [entries, recorders, categories, skills] = await Promise.all([
    getProgressFeed({
      ...feed.filter,
      limit: PAGE_SIZE + 1,
      offset: (feed.page - 1) * PAGE_SIZE,
    }),
    getFeedRecorders(),
    getBehaviourCategories(),
    getProgressSkills(),
  ])
  const shown = await withEditRights(
    entries.slice(0, PAGE_SIZE),
    actor,
    currentYearId,
    today,
  )
  const names = Object.fromEntries([
    ...categories.map((c) => [c.id, c.name]),
    ...skills.map((s) => [s.id, s.name]),
  ])
  const pageQuery = { ...query, view: 'activity', year: feed.year.id }
  const exportParams = new URLSearchParams({
    year: feed.year.id,
    from: feed.from,
    to: feed.to,
  })
  for (const key of ['type', 'class', 'by'] as const) {
    const value = query[key]
    if (value) exportParams.set(key, value)
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <YearSelector
          years={feed.years}
          value={feed.year.id}
          basePath="/progress"
          extraParams={{ view: 'activity' }}
        />
        <Link
          href={`/progress/export?${exportParams}`}
          className="rounded-lg bg-gray-100 px-4 py-2 text-sm font-medium text-gray-700 shadow-sm transition hover:bg-gray-200"
        >
          Download CSV
        </Link>
      </div>
      <FeedFilters
        action="/progress"
        keep={{ view: 'activity', year: feed.year.id }}
        values={{ ...query, from: feed.from, to: feed.to }}
        classes={feed.classes}
        recorders={recorders}
      />
      <div className="overflow-hidden rounded-xl bg-white shadow-sm ring-1 ring-gray-200">
        <Timeline
          classId=""
          actor={actor}
          entries={shown}
          names={names}
          categories={categories
            .filter((c) => c.active)
            .map((c) => ({ id: c.id, name: c.name }))}
          dateRange={null}
          showStudent
        />
        {(feed.page > 1 || entries.length > PAGE_SIZE) && (
          <nav className="flex justify-between border-t border-gray-100 px-6 py-3 text-sm">
            {feed.page > 1 ? (
              <Link
                href={feedPageHref(pageQuery, feed.page - 1)}
                className="font-medium text-blue-600 hover:text-blue-800"
              >
                ← Newer
              </Link>
            ) : (
              <span />
            )}
            {entries.length > PAGE_SIZE && (
              <Link
                href={feedPageHref(pageQuery, feed.page + 1)}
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
