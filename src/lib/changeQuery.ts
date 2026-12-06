/**
 * Reads the change log's filters from its query string, dropping anything
 * that isn't a known entity, action, id or date.
 */
import { PROGRESS_ENTITIES } from './progress'
import { isUuid } from './uuid'

export type ChangeQuery = {
  by?: string
  class?: string
  type?: string
  action?: string
  from?: string
  to?: string
  page?: string
}

export type ParsedChangeQuery = {
  staffId?: string
  classId?: string
  entity?: string
  action?: 'create' | 'update' | 'delete'
  from?: string
  to?: string
  page: number
}

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/
const ACTIONS = ['create', 'update', 'delete'] as const

export function parseChangeQuery(query: ChangeQuery): ParsedChangeQuery {
  const id = (v?: string): string | undefined =>
    v && isUuid(v) ? v : undefined
  const date = (v?: string): string | undefined =>
    v && ISO_DATE.test(v) ? v : undefined
  const entity = (Object.values(PROGRESS_ENTITIES) as string[]).includes(
    query.type ?? '',
  )
    ? query.type
    : undefined
  const action = ACTIONS.find((a) => a === query.action)
  const page = Number.parseInt(query.page ?? '1', 10)
  return {
    staffId: id(query.by),
    classId: id(query.class),
    entity,
    action,
    from: date(query.from),
    to: date(query.to),
    page: Number.isFinite(page) && page > 0 ? page : 1,
  }
}
