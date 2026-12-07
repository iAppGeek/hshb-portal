/**
 * The audit rows a progress write leaves (plans/student-progress.md §5): one
 * per row added, changed or deleted, with the values a reader needs to see
 * what happened. A row's own bookkeeping columns are left out.
 */
import type { AuditRow } from './action'
import { auditChanges } from './auditChanges'
import { TRACKING_FIELDS } from './progress'

type Row = { id: string } & Record<string, unknown>

function values(row: Row): Record<string, unknown> {
  return Object.fromEntries(
    Object.entries(row).filter(
      ([key]) => !(TRACKING_FIELDS as readonly string[]).includes(key),
    ),
  )
}

/** student_id and class_id, where the row has them, so the log can filter. */
function context(row: Row): Record<string, unknown> {
  const out: Record<string, unknown> = {}
  if ('student_id' in row) out.student_id = row.student_id
  if ('class_id' in row) out.class_id = row.class_id
  return out
}

/**
 * `extra` adds fields to `details` for what the row itself doesn't carry, so
 * the change log can filter by it: a homework or test mark has no class
 * column, so its class goes here.
 */
export function createdRow(
  entity: string,
  row: Row,
  extra: Record<string, unknown> = {},
): AuditRow {
  return {
    action: 'create',
    entity,
    entityId: row.id,
    details: { ...values(row), ...extra },
  }
}

/** Null when nothing but the bookkeeping changed, so the save writes nothing. */
export function updatedRow(
  entity: string,
  change: { before: Row; after: Row },
  extra: Record<string, unknown> = {},
): AuditRow | null {
  const changes = auditChanges(change.before, change.after, TRACKING_FIELDS)
  if (Object.keys(changes).length === 0) return null
  return {
    action: 'update',
    entity,
    entityId: change.after.id,
    details: { ...context(change.after), ...extra, changes },
  }
}

export function deletedRow(
  entity: string,
  row: Row,
  options: { undo?: boolean } = {},
  extra: Record<string, unknown> = {},
): AuditRow {
  return {
    action: 'delete',
    entity,
    entityId: row.id,
    details: {
      ...values(row),
      ...extra,
      ...(options.undo ? { undo: true } : {}),
    },
  }
}
