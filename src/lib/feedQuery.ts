/**
 * Reads the feed filters from a page's query string, dropping anything that
 * isn't a known type, an id or a date, so a hand-edited URL can't reach the
 * database as anything else.
 */
import { ENTRY_ENTITIES, type EntryEntity } from './progress'
import { isUuid } from './uuid'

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

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/

export function parseFeedQuery(query: FeedQuery): ParsedFeedQuery {
  const id = (v?: string): string | undefined =>
    v && isUuid(v) ? v : undefined
  const date = (v?: string): string | undefined =>
    v && ISO_DATE.test(v) ? v : undefined
  const type = (ENTRY_ENTITIES as readonly string[]).includes(query.type ?? '')
    ? (query.type as EntryEntity)
    : undefined
  const page = Number.parseInt(query.page ?? '1', 10)
  return {
    types: type ? [type] : undefined,
    studentId: id(query.student),
    classId: id(query.class),
    from: date(query.from),
    to: date(query.to),
    recordedBy: id(query.by),
    page: Number.isFinite(page) && page > 0 ? page : 1,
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
