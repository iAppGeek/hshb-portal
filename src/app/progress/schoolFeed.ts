import 'server-only'

import {
  getAcademicYears,
  getClassesByAcademicYear,
  type AcademicYearRow,
  type FeedFilter,
} from '@/db'
import { resolveYearId } from '@/lib/academicYears'
import { parseFeedQuery, type FeedQuery } from '@/lib/feedQuery'

export type SchoolFeedQuery = FeedQuery & { year?: string }

export type SchoolFeed = {
  years: AcademicYearRow[]
  year: AcademicYearRow
  classes: { id: string; name: string }[]
  page: number
  from: string
  to: string
  /** What to read: the year's classes, the dates and the other filters. */
  filter: FeedFilter
}

/**
 * What the school-wide activity feed and its CSV export both read from the
 * query string: the year (the current one by default), the classes of that
 * year, and the dates (the year so far by default). A class or student
 * filter that isn't in the year narrows to nothing rather than widening.
 */
export async function resolveSchoolFeed(
  query: SchoolFeedQuery,
  currentYearId: string,
  today: string,
): Promise<SchoolFeed> {
  const years = await getAcademicYears()
  const yearId = resolveYearId(years, query.year, currentYearId)
  const year = years.find((y) => y.id === yearId) ?? years[0]
  const classes = await getClassesByAcademicYear(yearId)
  const parsed = parseFeedQuery(query)
  const chosen = parsed.classId
    ? classes.filter((c) => c.id === parsed.classId)
    : classes
  const yearTo = year.end_date < today ? year.end_date : today
  const from = parsed.from ?? year.start_date
  const to = parsed.to ?? yearTo
  return {
    years,
    year,
    classes: classes.map((c) => ({ id: c.id, name: c.name })),
    page: parsed.page,
    from,
    to,
    filter: {
      classIds: chosen.map((c) => c.id),
      studentId: parsed.studentId,
      types: parsed.types,
      from,
      to,
      recordedBy: parsed.recordedBy,
    },
  }
}
