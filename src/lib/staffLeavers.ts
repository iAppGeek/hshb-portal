import { addDays, addYears } from '@/lib/compliance'
import { formatCalendarDate } from '@/lib/datetime'

/**
 * How long a leaver's staff and HR record is kept after their last working
 * day. Six years is the usual period for personnel and payroll records.
 */
export const STAFF_RECORD_RETENTION_YEARS = 6

/**
 * The date a leaver's record has been kept for the full retention period and
 * is past it. Counted from the day before the leaving date and moved on a day,
 * so a 29 February leaving date ends on 1 March, never early on 28 February.
 */
export function retentionEndsOn(leftOn: string): string {
  return addDays(addYears(addDays(leftOn, -1), STAFF_RECORD_RETENTION_YEARS), 1)
}

/** Whether a leaver's record is past its retention period by `today`. */
export function isPastRetention(leftOn: string, today: string): boolean {
  return retentionEndsOn(leftOn) <= today
}

/** One period of employment: the first and last working days. */
export type EmploymentPeriod = { started_on: string; left_on: string | null }

// Two rules, each with a SQL twin in src/db/staff.ts:
//
// - "Has left" (`isLeaver` / `isCurrentStaff`) looks only at the latest
//   period. Someone who hasn't started yet, or is away with a return booked,
//   hasn't left: they stay in lists and pickers so classes can be planned.
// - "Employed on a date" (`employedBetween`) looks at every period. It decides
//   what they may do on that day: sign in to the portal, be signed in on the
//   sign-in sheet, get admin notifications.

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

/**
 * What sets a period apart from plain current employment, as people read it:
 * "Starts …" before its first day, "Leaving …" during notice and "Left …"
 * after. Null for an open period that has started.
 */
export function employmentNote(
  period: EmploymentPeriod,
  today: string,
): string | null {
  if (period.started_on > today)
    return `Starts ${formatCalendarDate(period.started_on)}`
  if (period.left_on === null) return null
  const verb = hasLeft(period.left_on, today) ? 'Left' : 'Leaving'
  return `${verb} ${formatCalendarDate(period.left_on)}`
}
