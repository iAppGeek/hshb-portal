/**
 * Reads the change log's filters from its query string, dropping anything
 * that isn't a known entity, action, id or date.
 */
import { PROGRESS_ENTITIES } from './progress'
import { queryDate, queryId, queryPage } from './queryParams'

export type ChangeQuery = {
  by?: string
  class?: string
  student?: string
  type?: string
  action?: string
  from?: string
  to?: string
  page?: string
}

export type ParsedChangeQuery = {
  staffId?: string
  classId?: string
  studentId?: string
  entity?: string
  action?: 'create' | 'update' | 'delete'
  from?: string
  to?: string
  page: number
}

const ACTIONS = ['create', 'update', 'delete'] as const

export function parseChangeQuery(query: ChangeQuery): ParsedChangeQuery {
  const entity = (Object.values(PROGRESS_ENTITIES) as string[]).includes(
    query.type ?? '',
  )
    ? query.type
    : undefined
  const action = ACTIONS.find((a) => a === query.action)
  return {
    staffId: queryId(query.by),
    classId: queryId(query.class),
    studentId: queryId(query.student),
    entity,
    action,
    from: queryDate(query.from),
    to: queryDate(query.to),
    page: queryPage(query.page),
  }
}
