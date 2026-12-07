import 'server-only'

import { and, asc, eq, inArray } from 'drizzle-orm'

import { formatCalendarDate, todayInSchoolTz } from '@/lib/datetime'
import { DbError } from '@/lib/db-error'
import { personName } from '@/lib/format'
import { isRecordableDate, type GradingScale } from '@/lib/progress'
import { isUuid } from '@/lib/uuid'

import { db, type Queryable } from './client'
import { enrolledOn, staysOverlapping } from './membership'
import { academicYears, classes, studentClasses, students } from './schema'

/** What the progress pages and rules need to know about a class. */
export type ProgressClass = {
  id: string
  name: string
  year_group: string
  teacher_id: string | null
  active: boolean
  academic_year_id: string
  grading_scale: GradingScale
  year: { code: string; start_date: string; end_date: string }
}

export async function getProgressClass(
  id: string,
  tx: Queryable = db,
): Promise<ProgressClass | null> {
  if (!isUuid(id)) return null
  const [row] = await tx
    .select({
      id: classes.id,
      name: classes.name,
      year_group: classes.yearGroup,
      teacher_id: classes.teacherId,
      active: classes.active,
      academic_year_id: classes.academicYearId,
      grading_scale: classes.gradingScale,
      year: {
        code: academicYears.code,
        start_date: academicYears.startDate,
        end_date: academicYears.endDate,
      },
    })
    .from(classes)
    .innerJoin(academicYears, eq(academicYears.id, classes.academicYearId))
    .where(eq(classes.id, id))
  return row ?? null
}

/** A student on a class's roster for a date, with what the lesson alerts show. */
export type RosterStudent = {
  id: string
  first_name: string
  last_name: string
  date_of_birth: string | null
  allergies: string | null
  photo_video_consent: boolean
  may_leave_unaccompanied: boolean
}

/**
 * Everyone enrolled in the class on `date`, by name. A newcomer isn't listed
 * for dates before they joined, and a leaver not after their stay ended.
 */
export async function getClassRosterOn(
  classId: string,
  date: string,
): Promise<RosterStudent[]> {
  return db
    .selectDistinct({
      id: students.id,
      first_name: students.firstName,
      last_name: students.lastName,
      date_of_birth: students.dateOfBirth,
      allergies: students.allergies,
      photo_video_consent: students.photoVideoConsent,
      may_leave_unaccompanied: students.mayLeaveUnaccompanied,
    })
    .from(studentClasses)
    .innerJoin(students, eq(students.id, studentClasses.studentId))
    .where(
      and(
        eq(studentClasses.classId, classId),
        enrolledOn(studentClasses, date),
      ),
    )
    .orderBy(asc(students.lastName), asc(students.firstName), asc(students.id))
}

/**
 * Throws a DbError unless `date` is a day the class's year allows (its start
 * to the earlier of its end and today) and every student was enrolled in the
 * class on that day.
 */
export async function assertRecordable(
  tx: Queryable,
  cls: ProgressClass,
  studentIds: readonly string[],
  date: string,
): Promise<void> {
  if (!isRecordableDate(date, cls.year, todayInSchoolTz())) {
    throw new DbError(
      `Choose a date in ${cls.year.code} that isn't in the future.`,
    )
  }
  const ids = [...new Set(studentIds)]
  if (ids.length === 0) throw new DbError('Choose at least one student.')
  const enrolled = await tx
    .selectDistinct({ id: studentClasses.studentId })
    .from(studentClasses)
    .where(
      and(
        eq(studentClasses.classId, cls.id),
        inArray(studentClasses.studentId, ids),
        enrolledOn(studentClasses, date),
      ),
    )
  const enrolledIds = new Set(enrolled.map((r) => r.id))
  const missing = ids.filter((id) => !enrolledIds.has(id))
  if (missing.length === 0) return
  const named = await tx
    .select({ first_name: students.firstName, last_name: students.lastName })
    .from(students)
    .where(inArray(students.id, missing))
  const who =
    named.length === 1 ? personName(named[0]) : `${missing.length} students`
  throw new DbError(
    `${who} ${missing.length === 1 ? "wasn't" : "weren't"} in ${cls.name} on ${formatCalendarDate(date, { day: 'numeric', month: 'short', year: 'numeric' })}.`,
  )
}

/**
 * The student, if they were in the class at any time in its academic year;
 * null otherwise (so a class page can't be used to read any student).
 */
export async function getStudentInClass(
  cls: ProgressClass,
  studentId: string,
): Promise<RosterStudent | null> {
  if (!isUuid(studentId)) return null
  const [row] = await db
    .selectDistinct({
      id: students.id,
      first_name: students.firstName,
      last_name: students.lastName,
      date_of_birth: students.dateOfBirth,
      allergies: students.allergies,
      photo_video_consent: students.photoVideoConsent,
      may_leave_unaccompanied: students.mayLeaveUnaccompanied,
    })
    .from(studentClasses)
    .innerJoin(students, eq(students.id, studentClasses.studentId))
    .where(
      and(
        eq(studentClasses.classId, cls.id),
        eq(studentClasses.studentId, studentId),
        staysOverlapping(
          studentClasses,
          cls.year.start_date,
          cls.year.end_date,
        ),
      ),
    )
  return row ?? null
}

/** Everyone in the class at any time in its academic year, by name. */
export async function getClassStudentsInYear(
  cls: ProgressClass,
): Promise<{ id: string; first_name: string; last_name: string }[]> {
  return db
    .selectDistinct({
      id: students.id,
      first_name: students.firstName,
      last_name: students.lastName,
    })
    .from(studentClasses)
    .innerJoin(students, eq(students.id, studentClasses.studentId))
    .where(
      and(
        eq(studentClasses.classId, cls.id),
        staysOverlapping(
          studentClasses,
          cls.year.start_date,
          cls.year.end_date,
        ),
      ),
    )
    .orderBy(asc(students.lastName), asc(students.firstName), asc(students.id))
}
