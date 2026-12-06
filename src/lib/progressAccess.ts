/**
 * Which classes and entries a staff member can see and change in the
 * Progress area (plans/student-progress.md §7). Pure, so pages, actions and
 * client components share one answer.
 */
import type { StaffRole } from '@/types/next-auth'

import { isClassOpen } from './classes'
import {
  canEditAnyProgress,
  canRecordProgress,
  canViewPastYearProgress,
  isTeacher,
} from './permissions'
import { undoMsLeft, withinTeacherEditWindow } from './progress'

export type ProgressActor = { staffId: string; role: StaffRole }

export type AccessClass = {
  teacher_id: string | null
  active: boolean
  academic_year_id: string
}

/** The fields of an entry the rules look at. */
export type AccessEntry = {
  created_by: string
  created_at: string
  /** The lesson date. */
  date: string
}

/**
 * Teachers see their own classes in the current year, the secretary every
 * class in the current year, admin and headteacher every class in any year.
 */
export function canViewClassProgress(
  actor: ProgressActor,
  cls: AccessClass,
  currentYearId: string,
): boolean {
  if (canViewPastYearProgress(actor.role)) return true
  if (cls.academic_year_id !== currentYearId) return false
  if (isTeacher(actor.role)) return cls.teacher_id === actor.staffId
  return true
}

/**
 * Teachers record only in their own open class (active, current year).
 * Admin and headteacher record in any class, in any year.
 */
export function canRecordForClass(
  actor: ProgressActor,
  cls: AccessClass,
  currentYearId: string,
): boolean {
  if (!canRecordProgress(actor.role)) return false
  if (canEditAnyProgress(actor.role)) return true
  return (
    cls.teacher_id === actor.staffId && isClassOpen(cls, { id: currentYearId })
  )
}

/**
 * Admin and headteacher change any entry. A teacher changes only their own,
 * in a class they can still record for, up to 14 days after its lesson date.
 */
export function canEditEntry(
  actor: ProgressActor,
  entry: AccessEntry,
  cls: AccessClass,
  currentYearId: string,
  today: string,
): boolean {
  if (canEditAnyProgress(actor.role)) return true
  return (
    canRecordForClass(actor, cls, currentYearId) &&
    entry.created_by === actor.staffId &&
    withinTeacherEditWindow(entry.date, today)
  )
}

/**
 * For 5 minutes after it was added, an entry can be undone by whoever added
 * it (even if the class has since closed) and by anyone who can change any
 * entry.
 */
export function canUndoEntry(
  actor: ProgressActor,
  entry: Pick<AccessEntry, 'created_by' | 'created_at'>,
  now: Date,
): boolean {
  if (undoMsLeft(entry.created_at, now) === 0) return false
  return entry.created_by === actor.staffId || canEditAnyProgress(actor.role)
}
