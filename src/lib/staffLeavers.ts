/**
 * How long a leaver's staff and HR record is kept after their last working
 * day. Six years is the usual period for personnel and payroll records.
 */
export const STAFF_RECORD_RETENTION_YEARS = 6

/**
 * The date a leaver's record has been kept for the full retention period and
 * can be removed. A 29 February leaving date ends on 1 March.
 */
export function retentionEndsOn(leftOn: string): string {
  const [year, month, day] = leftOn.split('-').map(Number)
  const end = new Date(
    Date.UTC(year + STAFF_RECORD_RETENTION_YEARS, month - 1, day),
  )
  return end.toISOString().slice(0, 10)
}
