import type { StaffRole } from '@/types/next-auth'

// ── Identity ────────────────────────────────────────────────────────────────

export function isTeacher(role: StaffRole): boolean {
  return role === 'teacher'
}

export function isAdmin(role: StaffRole): boolean {
  return role === 'admin'
}

// ── Data visibility ─────────────────────────────────────────────────────────

export function canSeeAllData(role: StaffRole): boolean {
  return role === 'admin' || role === 'headteacher' || role === 'secretary'
}

// ── CRUD permissions ────────────────────────────────────────────────────────

export function canCreateStudents(role: StaffRole): boolean {
  return role === 'admin'
}

export function canEditStudents(role: StaffRole): boolean {
  return role === 'admin'
}

export function canCreateStaff(role: StaffRole): boolean {
  return role === 'admin'
}

export function canEditStaff(role: StaffRole): boolean {
  return role === 'admin'
}

export function canCreateClasses(role: StaffRole): boolean {
  return role === 'admin' || role === 'headteacher'
}

export function canEditClasses(role: StaffRole): boolean {
  return role === 'admin' || role === 'headteacher'
}

export function canEditIncidents(role: StaffRole): boolean {
  return role === 'admin' || role === 'headteacher'
}

export function canViewGuardians(role: StaffRole): boolean {
  return role === 'admin' // guardian list and family view — contact data for every family
}

export function canEditGuardians(role: StaffRole): boolean {
  return role === 'admin'
}

export function canCreateLessonPlans(role: StaffRole): boolean {
  return role === 'teacher' || role === 'admin' || role === 'headteacher'
}

export function canEditLessonPlans(role: StaffRole): boolean {
  return role === 'teacher' || role === 'admin' || role === 'headteacher'
}

export function canUpdateAttendance(role: StaffRole): boolean {
  return role === 'admin' || role === 'headteacher' || role === 'teacher'
}

export function canManageStaffAttendance(role: StaffRole): boolean {
  return role === 'admin' || role === 'headteacher'
}

// ── Feature access ──────────────────────────────────────────────────────────

export function canAccessReports(role: StaffRole): boolean {
  return role === 'admin' || role === 'headteacher' || role === 'secretary'
}

export function canSeeStaffContact(role: StaffRole): boolean {
  return role === 'admin' || role === 'headteacher' || role === 'secretary'
}

export function canSeeStudentMedical(role: StaffRole): boolean {
  return role === 'admin' || role === 'headteacher' || role === 'secretary'
}

export function receivesNotifications(role: StaffRole): boolean {
  return role === 'admin' || role === 'headteacher'
}

export function canMigrateClasses(role: StaffRole): boolean {
  return role === 'admin'
}

export function canAccessAdminTasks(role: StaffRole): boolean {
  return role === 'admin'
}

export function canManageFinance(role: StaffRole): boolean {
  return role === 'admin' // student fees and fee plans — view and edit
}

export function canManageHr(role: StaffRole): boolean {
  return role === 'admin' // staff payroll, bank details and compliance — view and edit
}

export function canReviewRegistrations(role: StaffRole): boolean {
  return role === 'admin' || role === 'headteacher' || role === 'secretary'
}

export function canApproveRegistrations(role: StaffRole): boolean {
  return role === 'admin' // creates/updates a student — same bar as canCreateStudents
}

// ── Student progress (plans/student-progress.md) ────────────────────────────
// Which classes and entries: src/lib/progressAccess.ts.

export function canViewProgress(role: StaffRole): boolean {
  // Teachers see their own classes; the secretary the current year only.
  return (
    role === 'teacher' ||
    role === 'admin' ||
    role === 'headteacher' ||
    role === 'secretary'
  )
}

export function canRecordProgress(role: StaffRole): boolean {
  return role === 'teacher' || role === 'admin' || role === 'headteacher'
}

export function canEditAnyProgress(role: StaffRole): boolean {
  return role === 'admin' || role === 'headteacher'
}

export function canViewPastYearProgress(role: StaffRole): boolean {
  return role === 'admin' || role === 'headteacher'
}

export function canManageProgressSettings(role: StaffRole): boolean {
  return role === 'admin' || role === 'headteacher'
}

export function canViewProgressChangeLog(role: StaffRole): boolean {
  return role === 'admin' || role === 'headteacher'
}

// ── Data classification ─────────────────────────────────────────────────────

export function isTeachingStaff(role: StaffRole): boolean {
  return role === 'teacher' || role === 'headteacher'
}

export function showsOnSignInSheet(role: StaffRole): boolean {
  return role !== 'admin'
}

// ── Role-group arrays (for DB queries) ──────────────────────────────────────

export const TEACHING_ROLES: StaffRole[] = ['teacher', 'headteacher']
export const NOTIFICATION_ROLES: StaffRole[] = ['admin', 'headteacher']
