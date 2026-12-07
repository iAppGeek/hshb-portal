/**
 * Small readers for a page's query string. Each drops anything that isn't the
 * expected shape, so a hand-edited URL can't reach the database as anything
 * else.
 */
import { isUuid } from './uuid'

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/

/** The value if it is a uuid, otherwise undefined. */
export function queryId(value?: string): string | undefined {
  return value && isUuid(value) ? value : undefined
}

/** The value if it looks like YYYY-MM-DD, otherwise undefined. */
export function queryDate(value?: string): string | undefined {
  return value && ISO_DATE.test(value) ? value : undefined
}

/** A page number from 1 up; anything else is page 1. */
export function queryPage(value?: string): number {
  const page = Number.parseInt(value ?? '1', 10)
  return Number.isFinite(page) && page > 0 ? page : 1
}
