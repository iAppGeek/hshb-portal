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

/** One period of employment: the first and last working days. */
export type EmploymentPeriod = { started_on: string; left_on: string | null }

/**
 * Whether someone whose latest period ends on `leftOn` has left by `today`.
 * A leaving date still to come (notice given) or today itself doesn't count:
 * they are current staff until the day after their last working day.
 */
export function hasLeft(leftOn: string | null, today: string): boolean {
  return leftOn !== null && leftOn < today
}

/** Whether one of `periods` covers `date`, first and last days included. */
export function employedOn(periods: EmploymentPeriod[], date: string): boolean {
  return periods.some(
    (p) => p.started_on <= date && (p.left_on === null || p.left_on >= date),
  )
}

/** How many of `dates` fall in one of `periods`. */
export function countEmployedDays(
  periods: EmploymentPeriod[],
  dates: string[],
): number {
  return dates.filter((d) => employedOn(periods, d)).length
}
