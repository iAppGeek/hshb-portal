/** A field's value before and after a change, as the audit log records it. */
export type FieldChange = { from: unknown; to: unknown }

/**
 * The fields of `after` whose value differs from `before`, each with its old
 * and new value, so an update's audit entry says what it replaced. Fields
 * missing from `before` count as null.
 */
export function auditChanges(
  before: Record<string, unknown>,
  after: Record<string, unknown>,
): Record<string, FieldChange> {
  const changes: Record<string, FieldChange> = {}
  for (const [field, to] of Object.entries(after)) {
    const from = before[field] ?? null
    if ((to ?? null) !== from) changes[field] = { from, to: to ?? null }
  }
  return changes
}
