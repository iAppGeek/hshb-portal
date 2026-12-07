/**
 * Reads the feed filters from a page's query string, dropping anything that
 * isn't a known type, an id or a date, so a hand-edited URL can't reach the
 * database as anything else.
 */
import { ENTRY_ENTITIES, type EntryEntity } from './progress'
import { queryDate, queryId, queryPage } from './queryParams'

export type FeedQuery = {
  type?: string
  student?: string
  class?: string
  from?: string
  to?: string
  by?: string
  page?: string
}

export type ParsedFeedQuery = {
  types?: EntryEntity[]
  studentId?: string
  classId?: string
  from?: string
  to?: string
  recordedBy?: string
  page: number
}

export function parseFeedQuery(query: FeedQuery): ParsedFeedQuery {
  const type = (ENTRY_ENTITIES as readonly string[]).includes(query.type ?? '')
    ? (query.type as EntryEntity)
    : undefined
  return {
    types: type ? [type] : undefined,
    studentId: queryId(query.student),
    classId: queryId(query.class),
    from: queryDate(query.from),
    to: queryDate(query.to),
    recordedBy: queryId(query.by),
    page: queryPage(query.page),
  }
}

/** The query string for another page of the same filtered feed. */
export function feedPageHref(
  query: FeedQuery & Record<string, string | undefined>,
  page: number,
): string {
  const params = new URLSearchParams()
  for (const [k, v] of Object.entries(query)) {
    if (v && k !== 'page') params.set(k, v)
  }
  if (page > 1) params.set('page', String(page))
  return `?${params}`
}
