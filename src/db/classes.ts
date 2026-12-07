import 'server-only'

import {
  and,
  asc,
  countDistinct,
  desc,
  eq,
  gte,
  inArray,
  lte,
  not,
  or,
  sql,
  type SQL,
} from 'drizzle-orm'

import type { EnrolmentRangeRow } from '@/lib/attendanceSummary'
import { sortClasses } from '@/lib/classes'
import { toClassEmailRoster, type ClassEmailRoster } from '@/lib/communication'
import { addDays } from '@/lib/compliance'
import { todayInSchoolTz } from '@/lib/datetime'
import { asDbError, DbError } from '@/lib/db-error'
import type { EnrolmentRow } from '@/lib/enrolment'
import { defaultGradingScale, type GradingScale } from '@/lib/progress'
import { isUuid } from '@/lib/uuid'

import { toCamel, toSnake, type Snake } from './casing'
import { db } from './client'
import { closeEnrolments, setEnrolments } from './enrolments'
import { enrolledOn, isCurrentStay, staysOverlapping } from './membership'
import { assertCanBeGivenClass } from './staff'
import { markLeaver } from './students'
import {
  academicYears,
  classes,
  studentClasses,
  students,
  type Class,
  type Guardian,
  type Staff,
  type Student,
} from './schema'

/** The fields a form needs to list a class as a choice. */
export type ClassOption = { id: string; name: string; year_group: string }

type TeacherSummary = Pick<
  Staff,
  'id' | 'firstName' | 'lastName' | 'displayName' | 'email'
>

/** A class with its teacher and its academic year's code. */
export type ClassRow = Snake<Class & { teacher: TeacherSummary | null }> & {
  academic_year: string
}

/** A class list row, with how many students the class has (see studentCount). */
export type ClassListRow = ClassRow & { student_count: number }

type ClassMember = Pick<
  Student,
  'id' | 'firstName' | 'lastName' | 'studentCode' | 'active' | 'leavingReason'
>

export type ClassWithMembers = ClassRow &
  Snake<{ studentClasses: { studentId: string; student: ClassMember }[] }>

type RosterGuardian = Pick<
  Guardian,
  'firstName' | 'lastName' | 'phone' | 'email'
>

export type ClassWithStudents = Omit<ClassRow, 'teacher'> &
  Snake<{
    teacher: Omit<TeacherSummary, 'id'> | null
    studentClasses: {
      student: Pick<
        Student,
        | 'id'
        | 'studentCode'
        | 'firstName'
        | 'lastName'
        | 'allergies'
        | 'photoVideoConsent'
      > & {
        primaryGuardian: RosterGuardian
        secondaryGuardian: RosterGuardian | null
      }
    }[]
    enrolmentHistory: {
      id: string
      startDate: string
      endDate: string | null
      student: Pick<Student, 'id' | 'firstName' | 'lastName'>
    }[]
  }> & { academic_year_start: string }

const teacherColumns = {
  id: true,
  firstName: true,
  lastName: true,
  displayName: true,
  email: true,
} as const

const classWith = {
  teacher: { columns: teacherColumns },
  academicYear: { columns: { code: true } },
} as const

/** The current academic year's id, as a subquery for `inArray`. */
const currentYearId = db
  .select({ id: academicYears.id })
  .from(academicYears)
  .where(eq(academicYears.isCurrent, true))

/**
 * A class's number of students, by distinct student. In the year containing
 * today it is who is in the class today (the same rule attendance uses, so
 * leavers and stays starting later are left out); in any other year, past or
 * future, it is everyone in the class at some point in that year.
 */
function studentCount(cls: {
  id: typeof classes.id
  academicYearId: typeof classes.academicYearId
}): SQL.Aliased<number> {
  const today = todayInSchoolTz()
  const yearIsCurrent = and(
    lte(academicYears.startDate, today),
    gte(academicYears.endDate, today),
  ) as SQL
  const counted = db
    .select({ n: countDistinct(studentClasses.studentId) })
    .from(studentClasses)
    .innerJoin(academicYears, eq(academicYears.id, cls.academicYearId))
    .where(
      and(
        eq(studentClasses.classId, cls.id),
        or(
          and(yearIsCurrent, enrolledOn(studentClasses, today)),
          and(
            not(yearIsCurrent),
            staysOverlapping(
              studentClasses,
              academicYears.startDate,
              academicYears.endDate,
            ),
          ),
        ),
      ),
    )
  // ::int, as a relational query skips mapWith on extras.
  return sql<number>`(${counted})::int`.as('student_count')
}

/** Keeps the flat `academic_year: string` shape display components already use. */
function withYearCode<T extends { academicYear: { code: string } }>(
  row: T,
): Omit<T, 'academicYear'> & { academicYear: string } {
  const { academicYear, ...rest } = row
  return { ...rest, academicYear: academicYear.code }
}

export async function getAllClasses(): Promise<ClassRow[]> {
  const rows = await db.query.classes.findMany({
    with: classWith,
    where: and(
      eq(classes.active, true),
      inArray(classes.academicYearId, currentYearId),
    ),
  })
  return sortClasses(toSnake(rows.map(withYearCode)))
}

/** Active classes in the current year, with the teacher school email and guardian emails. */
export async function getClassEmailRosters(): Promise<{
  yearCode: string
  classes: ClassEmailRoster[]
}> {
  const year = await db.query.academicYears.findFirst({
    where: eq(academicYears.isCurrent, true),
    columns: { code: true },
    with: {
      classes: {
        where: eq(classes.active, true),
        columns: { id: true, name: true, yearGroup: true },
        with: {
          teacher: {
            columns: {
              firstName: true,
              lastName: true,
              displayName: true,
              email: true,
            },
          },
          studentClasses: {
            where: isCurrentStay,
            columns: { id: true },
            with: {
              student: {
                columns: { id: true },
                with: {
                  primaryGuardian: { columns: { email: true } },
                  secondaryGuardian: { columns: { email: true } },
                },
              },
            },
          },
        },
      },
    },
  })
  if (!year) throw new Error('No current academic year is set')

  return {
    yearCode: year.code,
    classes: sortClasses(toSnake(year.classes)).map(toClassEmailRoster),
  }
}

export async function getClassesByAcademicYear(
  yearId: string,
): Promise<ClassListRow[]> {
  const rows = await db.query.classes.findMany({
    with: classWith,
    extras: (cls) => ({ studentCount: studentCount(cls) }),
    where: eq(classes.academicYearId, yearId),
  })
  return sortClasses(toSnake(rows.map(withYearCode)))
}

export type ClassYearOption = {
  id: string
  name: string
  year_group: string
  /** The class's academic year code, e.g. 2026-27. */
  year_code: string
}

/**
 * Every class of every year as a short list for a filter: newest year first,
 * each year in school order. Light on purpose (no teacher or student counts).
 */
export async function getClassOptionsAllYears(): Promise<ClassYearOption[]> {
  const rows = await db
    .select({
      id: classes.id,
      name: classes.name,
      year_group: classes.yearGroup,
      year_code: academicYears.code,
      year_start: academicYears.startDate,
    })
    .from(classes)
    .innerJoin(academicYears, eq(academicYears.id, classes.academicYearId))
    .orderBy(desc(academicYears.startDate))
  const byYear = new Map<string, typeof rows>()
  for (const row of rows) {
    byYear.set(row.year_start, [...(byYear.get(row.year_start) ?? []), row])
  }
  return [...byYear.values()].flatMap((year) =>
    sortClasses(year).map(({ id, name, year_group, year_code }) => ({
      id,
      name,
      year_group,
      year_code,
    })),
  )
}

export async function getClassById(
  id: string,
): Promise<ClassWithMembers | null> {
  // A malformed id finds nothing, rather than failing the uuid cast.
  if (!isUuid(id)) return null

  // Member details let the class form show a leaver still on the class,
  // who isn't in the selectable (active) student list.
  const row = await db.query.classes.findFirst({
    where: eq(classes.id, id),
    with: {
      ...classWith,
      studentClasses: {
        where: isCurrentStay,
        columns: { studentId: true },
        with: {
          student: {
            columns: {
              id: true,
              firstName: true,
              lastName: true,
              studentCode: true,
              active: true,
              leavingReason: true,
            },
          },
        },
      },
    },
  })
  return row ? toSnake(withYearCode(row)) : null
}

export async function getClassesByTeacher(
  teacherId: string,
): Promise<ClassListRow[]> {
  const rows = await db.query.classes.findMany({
    with: classWith,
    extras: (cls) => ({ studentCount: studentCount(cls) }),
    where: and(
      eq(classes.teacherId, teacherId),
      eq(classes.active, true),
      inArray(classes.academicYearId, currentYearId),
    ),
  })
  return sortClasses(toSnake(rows.map(withYearCode)))
}

export async function getClassWithStudents(
  id: string,
): Promise<ClassWithStudents | null> {
  const guardianColumns = {
    firstName: true,
    lastName: true,
    phone: true,
    email: true,
  } as const
  // Every stay, once: the roster is the current ones, the history all of them.
  const row = await db.query.classes.findFirst({
    where: eq(classes.id, id),
    with: {
      teacher: {
        columns: {
          firstName: true,
          lastName: true,
          displayName: true,
          email: true,
        },
      },
      academicYear: { columns: { code: true, startDate: true } },
      studentClasses: {
        columns: { id: true, startDate: true, endDate: true },
        with: {
          student: {
            columns: {
              id: true,
              studentCode: true,
              firstName: true,
              lastName: true,
              allergies: true,
              photoVideoConsent: true,
            },
            with: {
              primaryGuardian: { columns: guardianColumns },
              secondaryGuardian: { columns: guardianColumns },
            },
          },
        },
      },
    },
  })
  if (!row) return null

  const { studentClasses: stays, academicYear, ...cls } = row
  return toSnake({
    ...cls,
    academicYear: academicYear.code,
    academicYearStart: academicYear.startDate,
    studentClasses: stays
      .filter((stay) => stay.endDate === null)
      .map((stay) => ({ student: stay.student })),
    enrolmentHistory: stays.map((stay) => ({
      id: stay.id,
      startDate: stay.startDate,
      endDate: stay.endDate,
      student: {
        id: stay.student.id,
        firstName: stay.student.firstName,
        lastName: stay.student.lastName,
      },
    })),
  })
}

export async function getEnrolmentsForClass(
  classId: string,
): Promise<EnrolmentRow[]> {
  return db
    .select({
      classId: studentClasses.classId,
      studentId: studentClasses.studentId,
      startDate: studentClasses.startDate,
      endDate: studentClasses.endDate,
    })
    .from(studentClasses)
    .where(eq(studentClasses.classId, classId))
}

export async function getEnrolmentsInRange(
  start: string,
  end: string,
): Promise<EnrolmentRangeRow[]> {
  return db
    .select({
      classId: studentClasses.classId,
      studentId: studentClasses.studentId,
      startDate: studentClasses.startDate,
      endDate: studentClasses.endDate,
      class: {
        id: classes.id,
        name: classes.name,
        yearGroup: classes.yearGroup,
        active: classes.active,
        yearCode: academicYears.code,
      },
    })
    .from(studentClasses)
    .innerJoin(classes, eq(classes.id, studentClasses.classId))
    .innerJoin(academicYears, eq(academicYears.id, classes.academicYearId))
    .where(staysOverlapping(studentClasses, start, end))
    .orderBy(asc(studentClasses.id))
}

type ClassInsert = {
  name: string
  year_group: string
  room_number?: string | null
  academic_year_id: string
  teacher_id: string
  active?: boolean
  /** Defaults from the class's name or year group (defaultGradingScale). */
  grading_scale?: GradingScale
}

/** Throws if the teacher has left, or leaves before the class's year starts. */
export async function createClass(data: ClassInsert): Promise<Snake<Class>> {
  return db.transaction(async (tx) => {
    await assertCanBeGivenClass(tx, data.teacher_id, data.academic_year_id)
    const [row] = await tx
      .insert(classes)
      .values(
        toCamel({
          ...data,
          grading_scale: data.grading_scale ?? defaultGradingScale(data),
        }),
      )
      .returning()
    return toSnake(row)
  })
}

/** A class's academic year is fixed once created; deactivation only happens
 * via migration, so `active` is not accepted here either. */
export async function updateClass(
  id: string,
  data: Partial<Omit<ClassInsert, 'academic_year_id' | 'active'>>,
): Promise<void> {
  // The type already leaves the year out; this stops a cast getting past it.
  if ('academic_year_id' in data)
    throw new DbError("A class's academic year cannot be changed")
  await db.transaction(async (tx) => {
    if (data.teacher_id !== undefined) {
      const [cls] = await tx
        .select({ academicYearId: classes.academicYearId })
        .from(classes)
        .where(eq(classes.id, id))
      if (cls)
        await assertCanBeGivenClass(tx, data.teacher_id, cls.academicYearId)
    }
    await tx.update(classes).set(toCamel(data)).where(eq(classes.id, id))
  })
}

export type MigrationAction =
  'move' | 'none' | 'left' | 'graduated' | 'transferred'

const MIGRATION_ACTIONS: readonly string[] = [
  'move',
  'none',
  'left',
  'graduated',
  'transferred',
] satisfies MigrationAction[]

type MigrateClassInput = {
  name: string
  year_group: string
  room_number: string | null
  academic_year_id: string
  teacher_id: string
}

export type MigrateClassResult = {
  new_class_id: string | null
  moved: number
  unassigned: number
  leavers: number
}

/** The rules a migration breaks, raised as constraint errors by its writes. */
function migrationError(err: unknown, name: string | undefined): unknown {
  switch (asDbError(err)?.code) {
    case '23505':
      return new DbError(
        `Class name "${name}" already exists for this academic year`,
      )
    case '23503':
      return new DbError(
        'Invalid teacher or student reference — a record may have been deleted',
      )
    case '23514':
      return new DbError(
        'Invalid data for class creation — check required fields',
      )
    default:
      return err
  }
}

/**
 * Retires a class at the end of its academic year: optionally creates next
 * year's class, then applies each active student's action — move into the new
 * class, leave unassigned, or mark as a leaver — and deactivates the source.
 * Every stay in the source class ends the day after its year ends; moved
 * students start on the first day of the target year.
 */
export async function migrateClass({
  sourceClassId,
  studentActions,
  newClass,
}: {
  sourceClassId: string
  studentActions: Record<string, MigrationAction>
  newClass: MigrateClassInput | null
}): Promise<MigrateClassResult> {
  const actions = Object.entries(studentActions)
  try {
    return await db.transaction(async (tx) => {
      const [source] = await tx
        .select({
          active: classes.active,
          startDate: academicYears.startDate,
          endDate: academicYears.endDate,
        })
        .from(classes)
        .innerJoin(academicYears, eq(academicYears.id, classes.academicYearId))
        .where(eq(classes.id, sourceClassId))
      if (!source) throw new DbError('Source class not found')
      if (!source.active) throw new DbError('Source class is already inactive')

      if (
        newClass &&
        (!newClass.academic_year_id ||
          !newClass.year_group ||
          !newClass.teacher_id)
      )
        throw new DbError('Fill in the new class details')
      if (!newClass && actions.some(([, action]) => action === 'move'))
        throw new DbError('Students can only move when a new class is created')

      // Only active students need an action. A leaver still on the class
      // (e.g. after a manual fix) has no choice to make; their stay ends with
      // the rest.
      const expected = await tx
        .select({ studentId: studentClasses.studentId })
        .from(studentClasses)
        .innerJoin(students, eq(students.id, studentClasses.studentId))
        .where(
          and(
            eq(studentClasses.classId, sourceClassId),
            isCurrentStay(studentClasses),
            eq(students.active, true),
          ),
        )
      const expectedIds = expected.map((row) => row.studentId).sort()
      const actualIds = actions.map(([studentId]) => studentId).sort()
      if (expectedIds.join() !== actualIds.join())
        throw new DbError(
          'The class changed since the form was loaded. Reload and try again.',
        )

      if (actions.some(([, action]) => !MIGRATION_ACTIONS.includes(action)))
        throw new DbError('Invalid action for a student')

      let newClassId: string | null = null
      let targetStart: string | null = null
      if (newClass) {
        const [target] = await tx
          .select({ startDate: academicYears.startDate })
          .from(academicYears)
          .where(eq(academicYears.id, newClass.academic_year_id))
        const [current] = await tx
          .select({ startDate: academicYears.startDate })
          .from(academicYears)
          .where(eq(academicYears.isCurrent, true))
        // An unknown target year falls through to the insert's foreign key.
        targetStart = target?.startDate ?? null
        if (targetStart !== null && targetStart <= source.startDate)
          throw new DbError(
            "Target academic year must be after the source class's academic year",
          )
        if (targetStart !== null && current && targetStart < current.startDate)
          throw new DbError("Students can't be moved into a past academic year")

        await assertCanBeGivenClass(
          tx,
          newClass.teacher_id,
          newClass.academic_year_id,
        )
        const [created] = await tx
          .insert(classes)
          .values({
            name: newClass.name,
            yearGroup: newClass.year_group,
            roomNumber: newClass.room_number,
            academicYearId: newClass.academic_year_id,
            teacherId: newClass.teacher_id,
            active: true,
            gradingScale: defaultGradingScale(newClass),
          })
          .returning({ id: classes.id })
        newClassId = created.id
      }

      // Migration is a year-boundary change, so its dates come from the
      // academic years, not the day it runs.
      const stays = await tx
        .select({ id: studentClasses.id })
        .from(studentClasses)
        .where(
          and(
            eq(studentClasses.classId, sourceClassId),
            isCurrentStay(studentClasses),
          ),
        )
      await closeEnrolments(
        tx,
        stays.map((stay) => stay.id),
        addDays(source.endDate, 1),
      )

      const moving = actions.filter(([, action]) => action === 'move')
      if (newClassId !== null && targetStart !== null && moving.length > 0) {
        const classId = newClassId
        const startDate = targetStart
        await tx
          .insert(studentClasses)
          .values(
            moving.map(([studentId]) => ({ studentId, classId, startDate })),
          )
      }
      const leaving = actions.filter(
        ([, action]) => action !== 'move' && action !== 'none',
      )
      for (const [studentId, reason] of leaving)
        await markLeaver(tx, studentId, reason)

      await tx
        .update(classes)
        .set({ active: false })
        .where(eq(classes.id, sourceClassId))

      return {
        new_class_id: newClassId,
        moved: moving.length,
        unassigned: actions.filter(([, action]) => action === 'none').length,
        leavers: leaving.length,
      }
    })
  } catch (err) {
    throw migrationError(err, newClass?.name)
  }
}

/** Makes `studentIds` the class's current students; see setEnrolments. */
export async function setClassStudents(
  classId: string,
  studentIds: string[],
): Promise<void> {
  await db.transaction((tx) => setEnrolments(tx, { classId }, studentIds))
}
