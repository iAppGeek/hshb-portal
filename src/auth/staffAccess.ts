import { getStaffEmployedOn, type StaffLookup, type StaffMember } from '@/db'
import { todayInSchoolTz } from '@/lib/datetime'

/**
 * The staff member who may use the portal today, or null. The one check
 * behind signing in, the session's periodic recheck and every write: one of
 * their employment periods must cover today. So nobody signs in before their
 * first day, after their last, or while away between two periods (a returner
 * has access again from their return date). Callers take the role from the
 * record returned, never from an older session.
 */
export async function getEntitledStaff(
  by: StaffLookup,
): Promise<StaffMember | null> {
  return getStaffEmployedOn(by, todayInSchoolTz())
}
