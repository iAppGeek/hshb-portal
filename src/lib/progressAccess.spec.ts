import { describe, expect, it } from 'vitest'

import type { StaffRole } from '@/types/next-auth'

import {
  canEditAnyProgress,
  canManageProgressSettings,
  canRecordProgress,
  canViewPastYearProgress,
  canViewProgress,
  canViewProgressChangeLog,
} from './permissions'
import {
  canEditEntry,
  canRecordForClass,
  canUndoEntry,
  canViewClassProgress,
  type AccessClass,
} from './progressAccess'

const CURRENT = 'year-now'
const ME = 'staff-me'
const OTHER = 'staff-other'

const actor = (role: StaffRole): { staffId: string; role: StaffRole } => ({
  staffId: ME,
  role,
})

const own: AccessClass = {
  teacher_id: ME,
  active: true,
  academic_year_id: CURRENT,
}
const others: AccessClass = { ...own, teacher_id: OTHER }
const closed: AccessClass = { ...own, active: false }
const pastYear: AccessClass = { ...own, academic_year_id: 'year-before' }

describe('progress role permissions', () => {
  it.each([
    ['teacher', true, true, false, false, false, false],
    ['admin', true, true, true, true, true, true],
    ['headteacher', true, true, true, true, true, true],
    ['secretary', true, false, false, false, false, false],
  ] as const)(
    '%s',
    (role, view, record, editAny, pastYears, settings, changeLog) => {
      expect(canViewProgress(role)).toBe(view)
      expect(canRecordProgress(role)).toBe(record)
      expect(canEditAnyProgress(role)).toBe(editAny)
      expect(canViewPastYearProgress(role)).toBe(pastYears)
      expect(canManageProgressSettings(role)).toBe(settings)
      expect(canViewProgressChangeLog(role)).toBe(changeLog)
    },
  )
})

describe('canViewClassProgress', () => {
  it('lets a teacher see only their own class in the current year', () => {
    expect(canViewClassProgress(actor('teacher'), own, CURRENT)).toBe(true)
    expect(canViewClassProgress(actor('teacher'), closed, CURRENT)).toBe(true)
    expect(canViewClassProgress(actor('teacher'), others, CURRENT)).toBe(false)
    expect(canViewClassProgress(actor('teacher'), pastYear, CURRENT)).toBe(
      false,
    )
  })

  it('lets the secretary see every class, current year only', () => {
    expect(canViewClassProgress(actor('secretary'), others, CURRENT)).toBe(true)
    expect(canViewClassProgress(actor('secretary'), pastYear, CURRENT)).toBe(
      false,
    )
  })

  it('lets admin and headteacher see any class in any year', () => {
    for (const role of ['admin', 'headteacher'] as const) {
      expect(canViewClassProgress(actor(role), others, CURRENT)).toBe(true)
      expect(canViewClassProgress(actor(role), pastYear, CURRENT)).toBe(true)
    }
  })
})

describe('canRecordForClass', () => {
  it('lets a teacher record only in their own open class', () => {
    expect(canRecordForClass(actor('teacher'), own, CURRENT)).toBe(true)
    expect(canRecordForClass(actor('teacher'), others, CURRENT)).toBe(false)
    expect(canRecordForClass(actor('teacher'), closed, CURRENT)).toBe(false)
    expect(canRecordForClass(actor('teacher'), pastYear, CURRENT)).toBe(false)
  })

  it('lets admin and headteacher record anywhere, and never the secretary', () => {
    expect(canRecordForClass(actor('admin'), pastYear, CURRENT)).toBe(true)
    expect(canRecordForClass(actor('headteacher'), closed, CURRENT)).toBe(true)
    expect(canRecordForClass(actor('secretary'), own, CURRENT)).toBe(false)
  })
})

describe('canEditEntry', () => {
  const mine = {
    created_by: ME,
    created_at: '2026-12-05T10:00:00Z',
    date: '2026-12-01',
  }

  it('lets a teacher change their own entry for 14 days after the lesson', () => {
    const teacher = actor('teacher')
    expect(canEditEntry(teacher, mine, own, CURRENT, '2026-12-15')).toBe(true)
    expect(canEditEntry(teacher, mine, own, CURRENT, '2026-12-16')).toBe(false)
  })

  it("never lets a teacher change someone else's entry or a closed class's", () => {
    const teacher = actor('teacher')
    const theirs = { ...mine, created_by: OTHER }
    expect(canEditEntry(teacher, theirs, own, CURRENT, '2026-12-02')).toBe(
      false,
    )
    expect(canEditEntry(teacher, mine, closed, CURRENT, '2026-12-02')).toBe(
      false,
    )
    expect(canEditEntry(teacher, mine, others, CURRENT, '2026-12-02')).toBe(
      false,
    )
  })

  it('lets admin and headteacher change anything, and not the secretary', () => {
    const theirs = { ...mine, created_by: OTHER }
    expect(
      canEditEntry(actor('admin'), theirs, pastYear, CURRENT, '2028-01-01'),
    ).toBe(true)
    expect(
      canEditEntry(actor('headteacher'), theirs, closed, CURRENT, '2028-01-01'),
    ).toBe(true)
    expect(
      canEditEntry(actor('secretary'), mine, own, CURRENT, '2026-12-02'),
    ).toBe(false)
  })
})

describe('canUndoEntry', () => {
  const entry = { created_by: ME, created_at: '2026-12-05T10:00:00Z' }
  const soon = new Date('2026-12-05T10:04:59Z')
  const late = new Date('2026-12-05T10:05:00Z')

  it('lets the creator undo for five minutes', () => {
    expect(canUndoEntry(actor('teacher'), entry, soon)).toBe(true)
    expect(canUndoEntry(actor('teacher'), entry, late)).toBe(false)
  })

  it("lets admin and headteacher undo someone else's new entry", () => {
    const theirs = { ...entry, created_by: OTHER }
    expect(canUndoEntry(actor('admin'), theirs, soon)).toBe(true)
    expect(canUndoEntry(actor('headteacher'), theirs, soon)).toBe(true)
    expect(canUndoEntry(actor('teacher'), theirs, soon)).toBe(false)
    expect(canUndoEntry(actor('secretary'), theirs, soon)).toBe(false)
  })
})
