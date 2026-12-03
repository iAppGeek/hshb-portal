import 'server-only'

import {
  and,
  asc,
  desc,
  eq,
  exists,
  gte,
  inArray,
  lte,
  not,
  or,
  sql,
  type SQL,
  type SQLWrapper,
} from 'drizzle-orm'
import { union } from 'drizzle-orm/pg-core'
import { cache } from 'react'

import { isUuid } from '@/lib/uuid'
import type {
  ClassAttendanceData,
  ClassPageData,
  FullAttendanceData,
  LessonDay,
  ReportClassSource,
  ReportScope,
} from '@/lib/fullAttendanceReport'

import { db } from './client'
import { enrolledOn, staysOverlapping } from './membership'
import {
  academicYears,
  attendance,
  attendanceRegisters,
  classes,
  staff,
  studentClasses,
  students,
} from './schema'

// The full attendance report (src/lib/fullAttendanceReport.ts has the rules
// and the row types). Every count is done here, in SQL.

/** A class, for its own attendance report: its teacher and academic year. */
export const getAttendanceReportClass = cache(
  async (
    id: string,
  ): Promise<{
    id: string
    name: string
    teacherId: string | null
    yearStart: string
    yearEnd: string
  } | null> => {
    // A malformed id finds nothing, rather than failing the uuid cast.
    if (!isUuid(id)) return null
    const [row] = await db
      .select({
        id: classes.id,
        name: classes.name,
        teacherId: classes.teacherId,
        yearStart: academicYears.startDate,
        yearEnd: academicYears.endDate,
      })
      .from(classes)
      .innerJoin(academicYears, eq(academicYears.id, classes.academicYearId))
      .where(eq(classes.id, id))
    return row ?? null
  },
)

/** Every class whose academic year overlaps [from, to], with its teacher. */
export async function getReportClasses(
  from: string,
  to: string,
): Promise<ReportClassSource[]> {
  return db
    .select({
      id: classes.id,
      name: classes.name,
      yearGroup: classes.yearGroup,
      roomNumber: classes.roomNumber,
      active: classes.active,
      teacher: sql<string | null>`nullif(trim(coalesce(
        nullif(${staff.displayName}, ''),
        concat_ws(' ', ${staff.title}, ${staff.firstName}, ${staff.lastName})
      )), '')`,
      academicYearCode: academicYears.code,
    })
    .from(classes)
    .innerJoin(academicYears, eq(academicYears.id, classes.academicYearId))
    .leftJoin(staff, eq(staff.id, classes.teacherId))
    .where(
      and(lte(academicYears.startDate, to), gte(academicYears.endDate, from)),
    )
}

function countAll(): SQL<number> {
  return sql<number>`count(*)`.mapWith(Number)
}

function countWhere(condition: SQLWrapper): SQL<number> {
  return sql<number>`count(*) filter (where ${condition})`.mapWith(Number)
}

/** A count from a left-joined subquery: 0 when there was no row. */
function count(value: SQLWrapper): SQL<number> {
  return sql<number>`coalesce(${value}, 0)`.mapWith(Number)
}

const isWed = (day: SQLWrapper) => sql`${day} = 'wed'`
const isSat = (day: SQLWrapper) => sql`${day} = 'sat'`

/** The common table expressions every report query builds on. */
function reportTables({ from, to, classIds, wednesdayClassIds }: ReportScope) {
  const hasWednesday = (classId: SQLWrapper) =>
    inArray(classId as SQL, wednesdayClassIds)
  const weekday = sql`extract(isodow from ${attendanceRegisters.date})`
  // Saturdays count for every class; Wednesdays only for Wednesday classes.
  const counts = sql<boolean>`(${weekday} = 6 or (${weekday} = 3 and ${hasWednesday(attendanceRegisters.classId)}))`
  const forClasses = inArray(attendanceRegisters.classId, classIds)

  /** Every register the classes took in the range, and whether it counts. */
  const regs = db.$with('regs').as(
    db
      .select({
        classId: attendanceRegisters.classId,
        date: attendanceRegisters.date,
        day: sql<
          LessonDay | 'other'
        >`case ${weekday} when 3 then 'wed' when 6 then 'sat' else 'other' end`.as(
          'reg_day',
        ),
        counted: counts.as('reg_counted'),
      })
      .from(attendanceRegisters)
      .where(
        and(
          forClasses,
          gte(attendanceRegisters.date, from),
          lte(attendanceRegisters.date, to),
        ),
      ),
  )
  const counted = sql`${regs.counted}`

  /** Dates on which at least one class took a register that counts. */
  const schoolDays = db.$with('school_days').as(
    db
      .select({
        date: regs.date,
        day: sql<LessonDay>`min(${regs.day})`.as('sd_day'),
      })
      .from(regs)
      .where(counted)
      .groupBy(regs.date),
  )

  /** Each class's first and last register that counts, in any range. */
  const classRegs = db.$with('class_regs').as(
    db
      .select({
        classId: attendanceRegisters.classId,
        firstReg: sql<string>`min(${attendanceRegisters.date})`.as('first_reg'),
        lastReg: sql<string>`max(${attendanceRegisters.date})`.as('last_reg'),
        inRange:
          sql<boolean>`bool_or(${attendanceRegisters.date} between ${from}::date and ${to}::date)`.as(
            'in_range',
          ),
      })
      .from(attendanceRegisters)
      .where(and(forClasses, counts))
      .groupBy(attendanceRegisters.classId),
  )

  // A class runs from when it was created (or its first register, if
  // earlier) to the end of its academic year, or to its last register if it
  // has been closed. Both are clipped to the range.
  const yearStart = academicYears.startDate
  const yearEnd = academicYears.endDate
  const fromDate = sql<string>`greatest(${from}::date, ${yearStart}, least(
    coalesce((${classes.createdAt} at time zone 'Europe/London')::date, ${yearStart}),
    coalesce(${classRegs.firstReg}, ${yearEnd})))`
  const toDate = sql<string>`least(${to}::date, ${yearEnd}, case
    when ${classes.active} then ${yearEnd}
    else coalesce(${classRegs.lastReg}, ${yearStart} - 1) end)`
  const hasStudents = exists(
    db
      .select({ id: studentClasses.id })
      .from(studentClasses)
      .innerJoin(
        students,
        and(
          eq(students.id, studentClasses.studentId),
          eq(students.active, true),
        ),
      )
      .where(
        and(
          eq(studentClasses.classId, classes.id),
          staysOverlapping(studentClasses, fromDate, toDate),
        ),
      ),
  )

  /** Classes that ran in the range: registers taken, or open with students. */
  const classWindow = db.$with('class_window').as(
    db
      .select({
        classId: classes.id,
        fromDate: fromDate.as('cw_from'),
        toDate: toDate.as('cw_to'),
      })
      .from(classes)
      .innerJoin(academicYears, eq(academicYears.id, classes.academicYearId))
      .leftJoin(classRegs, eq(classRegs.classId, classes.id))
      .where(
        and(
          inArray(classes.id, classIds),
          sql`${fromDate} <= ${toDate}`,
          or(
            sql`coalesce(${classRegs.inRange}, false)`,
            and(eq(classes.active, true), hasStudents),
          ),
        ),
      ),
  )

  /** Each school day a class should have taken a register, and if it did. */
  const classDays = db.$with('class_days').as(
    db
      .select({
        classId: classWindow.classId,
        date: schoolDays.date,
        day: sql<LessonDay>`${schoolDays.day}`.as('cd_day'),
        taken: sql<boolean>`${regs.classId} is not null`.as('cd_taken'),
      })
      .from(classWindow)
      .innerJoin(
        schoolDays,
        and(
          gte(schoolDays.date, classWindow.fromDate),
          lte(schoolDays.date, classWindow.toDate),
          or(isSat(schoolDays.day), hasWednesday(classWindow.classId)),
        ),
      )
      .leftJoin(
        regs,
        and(
          eq(regs.classId, classWindow.classId),
          eq(regs.date, schoolDays.date),
          counted,
        ),
      ),
  )

  // Who was on each register that counts: enrolled that day, or marked.
  const enrolled = db
    .select({
      classId: regs.classId,
      date: regs.date,
      day: regs.day,
      studentId: studentClasses.studentId,
    })
    .from(regs)
    .innerJoin(
      studentClasses,
      and(
        eq(studentClasses.classId, regs.classId),
        staysOverlapping(studentClasses, regs.date, regs.date),
      ),
    )
    .where(counted)
  const marked = db
    .select({
      classId: regs.classId,
      date: regs.date,
      day: regs.day,
      studentId: attendance.studentId,
    })
    .from(regs)
    .innerJoin(
      attendance,
      and(eq(attendance.classId, regs.classId), eq(attendance.date, regs.date)),
    )
    .where(counted)
  const roster = db.$with('roster').as(union(enrolled, marked))

  /** One student on one register, leavers left out. */
  const sessions = db.$with('sessions').as(
    db
      .select({
        classId: roster.classId,
        date: roster.date,
        day: sql<LessonDay>`${roster.day}`.as('se_day'),
        studentId: roster.studentId,
        status: attendance.status,
        attended:
          sql<boolean>`coalesce(${attendance.status} in ('present', 'late'), false)`.as(
            'se_attended',
          ),
      })
      .from(roster)
      .innerJoin(
        students,
        and(eq(students.id, roster.studentId), eq(students.active, true)),
      )
      .leftJoin(
        attendance,
        and(
          eq(attendance.classId, roster.classId),
          eq(attendance.date, roster.date),
          eq(attendance.studentId, roster.studentId),
        ),
      ),
  )

  /** One student on one school day, across their classes. */
  const studentDays = db.$with('student_days').as(
    db
      .select({
        studentId: sessions.studentId,
        date: sessions.date,
        day: sql<LessonDay>`${sessions.day}`.as('sdy_day'),
        attended: sql<boolean>`bool_or(${sessions.attended})`.as(
          'sdy_attended',
        ),
      })
      .from(sessions)
      .groupBy(sessions.studentId, sessions.date, sessions.day),
  )

  // Each class's students in the range (not leavers), and whether they are
  // still in it on the last day.
  const stays = db
    .select({
      classId: studentClasses.classId,
      studentId: studentClasses.studentId,
      isCurrent: sql<boolean>`(${enrolledOn(studentClasses, to)})`.as(
        'mr_current',
      ),
    })
    .from(studentClasses)
    .innerJoin(classWindow, eq(classWindow.classId, studentClasses.classId))
    .innerJoin(
      students,
      and(eq(students.id, studentClasses.studentId), eq(students.active, true)),
    )
    .where(
      staysOverlapping(
        studentClasses,
        classWindow.fromDate,
        classWindow.toDate,
      ),
    )
  const onRegister = db
    .selectDistinct({
      classId: sessions.classId,
      studentId: sessions.studentId,
      isCurrent: sql<boolean>`false`.as('mr_current'),
    })
    .from(sessions)
  const memberRows = db.$with('member_rows').as(union(stays, onRegister))
  const members = db.$with('members').as(
    db
      .select({
        classId: memberRows.classId,
        studentId: memberRows.studentId,
        isCurrent: sql<boolean>`bool_or(${memberRows.isCurrent})`.as(
          'm_current',
        ),
      })
      .from(memberRows)
      .groupBy(memberRows.classId, memberRows.studentId),
  )

  /** The reported classes each student is in on the last day. */
  const currentClasses = db.$with('current_classes').as(
    db
      .select({
        studentId: studentClasses.studentId,
        names: sql<
          string[]
        >`array_agg(${classes.name} order by ${classes.name})`.as('cc_names'),
      })
      .from(studentClasses)
      .innerJoin(classes, eq(classes.id, studentClasses.classId))
      .where(
        and(
          inArray(studentClasses.classId, classIds),
          enrolledOn(studentClasses, to),
        ),
      )
      .groupBy(studentClasses.studentId),
  )

  /** Students who left the school, per class, over each class's run. */
  const leaverStays = db.$with('leaver_stays').as(
    db
      .selectDistinct({
        classId: studentClasses.classId,
        studentId: studentClasses.studentId,
      })
      .from(studentClasses)
      .innerJoin(classWindow, eq(classWindow.classId, studentClasses.classId))
      .innerJoin(
        students,
        and(
          eq(students.id, studentClasses.studentId),
          eq(students.active, false),
        ),
      )
      .where(
        staysOverlapping(
          studentClasses,
          classWindow.fromDate,
          classWindow.toDate,
        ),
      ),
  )

  /** School-day counts, one row. */
  const dayTypeCounts = db
    .select({
      wedDays: countWhere(isWed(schoolDays.day)).as('dt_wed_days'),
      satDays: countWhere(isSat(schoolDays.day)).as('dt_sat_days'),
    })
    .from(schoolDays)
    .as('day_type_counts')

  /** Students' school-day totals, across classes. */
  const studentTotals = db.$with('student_totals').as(
    db
      .select({
        studentId: studentDays.studentId,
        possible: countAll().as('st_possible'),
        attended: countWhere(sql`${studentDays.attended}`).as('st_attended'),
      })
      .from(studentDays)
      .groupBy(studentDays.studentId),
  )

  // Ranked only with sessions on at least half the school days open to them
  // (Saturdays, plus Wednesdays if any of their classes has Wednesday
  // lessons), so a recent joiner on 2 out of 2 doesn't top the table.
  const inWednesdayClass = exists(
    db
      .select({ classId: members.classId })
      .from(members)
      .where(
        and(
          eq(members.studentId, studentTotals.studentId),
          hasWednesday(members.classId),
        ),
      ),
  )
  const ranked = db.$with('ranked').as(
    db
      .select({
        studentId: studentTotals.studentId,
        possible: sql<number>`${studentTotals.possible}`.as('rk_possible'),
        attended: sql<number>`${studentTotals.attended}`.as('rk_attended'),
        pct: sql<number>`round(100.0 * ${studentTotals.attended} / ${studentTotals.possible}, 1)`.as(
          'rk_pct',
        ),
      })
      .from(studentTotals)
      .crossJoin(dayTypeCounts)
      .where(
        sql`${studentTotals.possible} * 2 >= ${dayTypeCounts.satDays}
          + case when ${inWednesdayClass} then ${dayTypeCounts.wedDays} else 0 end`,
      ),
  )

  return {
    tables: [
      regs,
      schoolDays,
      classRegs,
      classWindow,
      classDays,
      roster,
      sessions,
      studentDays,
      memberRows,
      members,
      currentClasses,
      leaverStays,
      studentTotals,
      ranked,
    ] as const,
    regs,
    counted,
    schoolDays,
    classWindow,
    classDays,
    sessions,
    studentDays,
    members,
    currentClasses,
    leaverStays,
    dayTypeCounts,
    ranked,
  }
}

/** Students listed in the top and bottom tables. */
const RANKED_SHOWN = 10
/** Students on 100% listed by name (the school page shows up to 30). */
const PERFECT_SHOWN = 60

type ReportTables = ReturnType<typeof reportTables>
type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0]
/** A query that starts with the report's common table expressions. */
type ReportQuery = () => ReturnType<Tx['with']>

/**
 * Runs `read` in one read-only snapshot, so every query sees the same
 * registers. `q()` starts a query with the report's tables.
 */
function readReport<T>(
  t: ReportTables,
  read: (q: ReportQuery, tx: Tx) => Promise<T>,
): Promise<T> {
  return db.transaction(
    async (tx) => {
      // The planner's JIT compiles a query this size for seconds; the data
      // is small enough that it never pays off.
      await tx.execute(sql`set local jit = off`)
      return read(() => tx.with(...t.tables), tx)
    },
    { isolationLevel: 'repeatable read', accessMode: 'read only' },
  )
}

const sessionCounts = (day: SQLWrapper, attended: SQLWrapper) => ({
  attended: countWhere(attended),
  wedPossible: countWhere(isWed(day)),
  wedAttended: countWhere(sql`${isWed(day)} and ${attended}`),
  satPossible: countWhere(isSat(day)),
  satAttended: countWhere(sql`${isSat(day)} and ${attended}`),
})

/** What a session or class day can be, as SQL conditions. */
function sessionMarks({ sessions, classDays }: ReportTables) {
  return {
    attended: sql`${sessions.attended}`,
    late: sql`${sessions.status} = 'late'`,
    absent: sql`${sessions.status} = 'absent'`,
    taken: sql`${classDays.taken}`,
  }
}

/**
 * The rows behind the class pages: one per class, per class and school day,
 * and per class and student. With `classId`, that class's rows only. The
 * full report and a class's own report both read them here, from the same
 * tables, so a class's report always matches its page in the full report.
 */
async function classPageRows(
  t: ReportTables,
  q: ReportQuery,
  classId?: string,
): Promise<ClassPageData> {
  const { sessions, classDays, classWindow, members } = t
  const { attended, late, absent, taken } = sessionMarks(t)

  const registerCounts = db
    .select({
      classId: classDays.classId,
      wedExpected: countWhere(isWed(classDays.day)).as('rc_wed_expected'),
      wedTaken: countWhere(sql`${isWed(classDays.day)} and ${taken}`).as(
        'rc_wed_taken',
      ),
      satExpected: countWhere(isSat(classDays.day)).as('rc_sat_expected'),
      satTaken: countWhere(sql`${isSat(classDays.day)} and ${taken}`).as(
        'rc_sat_taken',
      ),
    })
    .from(classDays)
    .groupBy(classDays.classId)
    .as('register_counts')
  const classSessions = (() => {
    const c = sessionCounts(sessions.day, attended)
    return db
      .select({
        classId: sessions.classId,
        possible: countAll().as('cs_possible'),
        attended: c.attended.as('cs_attended'),
        wedPossible: c.wedPossible.as('cs_wed_possible'),
        wedAttended: c.wedAttended.as('cs_wed_attended'),
        satPossible: c.satPossible.as('cs_sat_possible'),
        satAttended: c.satAttended.as('cs_sat_attended'),
        late: countWhere(late).as('cs_late'),
        absent: countWhere(absent).as('cs_absent'),
        unmarked: countWhere(sql`${sessions.status} is null`).as('cs_unmarked'),
      })
      .from(sessions)
      .groupBy(sessions.classId)
      .as('class_sessions')
  })()
  const memberCounts = db
    .select({
      classId: members.classId,
      currentStudents: countWhere(sql`${members.isCurrent}`).as('mc_current'),
    })
    .from(members)
    .groupBy(members.classId)
    .as('member_counts')
  const leaverCounts = db
    .select({
      classId: t.leaverStays.classId,
      leavers: countAll().as('lc_leavers'),
    })
    .from(t.leaverStays)
    .groupBy(t.leaverStays.classId)
    .as('leaver_counts')
  const dayCounts = db
    .select({
      classId: sessions.classId,
      date: sessions.date,
      possible: countAll().as('dc_possible'),
      attended: countWhere(attended).as('dc_attended'),
    })
    .from(sessions)
    .groupBy(sessions.classId, sessions.date)
    .as('day_counts')

  const classRows = await q()
    .select({
      classId: classWindow.classId,
      fromDate: classWindow.fromDate,
      wedExpected: count(registerCounts.wedExpected),
      wedTaken: count(registerCounts.wedTaken),
      satExpected: count(registerCounts.satExpected),
      satTaken: count(registerCounts.satTaken),
      possible: count(classSessions.possible),
      attended: count(classSessions.attended),
      wedPossible: count(classSessions.wedPossible),
      wedAttended: count(classSessions.wedAttended),
      satPossible: count(classSessions.satPossible),
      satAttended: count(classSessions.satAttended),
      late: count(classSessions.late),
      absent: count(classSessions.absent),
      unmarked: count(classSessions.unmarked),
      currentStudents: count(memberCounts.currentStudents),
      leavers: count(leaverCounts.leavers),
    })
    .from(classWindow)
    .leftJoin(registerCounts, eq(registerCounts.classId, classWindow.classId))
    .leftJoin(classSessions, eq(classSessions.classId, classWindow.classId))
    .leftJoin(memberCounts, eq(memberCounts.classId, classWindow.classId))
    .leftJoin(leaverCounts, eq(leaverCounts.classId, classWindow.classId))
    .where(classId ? eq(classWindow.classId, classId) : undefined)

  const classDayRows = await q()
    .select({
      classId: classDays.classId,
      date: classDays.date,
      day: classDays.day,
      taken: classDays.taken,
      attended: count(dayCounts.attended),
      possible: count(dayCounts.possible),
    })
    .from(classDays)
    .leftJoin(
      dayCounts,
      and(
        eq(dayCounts.classId, classDays.classId),
        eq(dayCounts.date, classDays.date),
      ),
    )
    .where(classId ? eq(classDays.classId, classId) : undefined)
    .orderBy(classDays.classId, classDays.date)

  const c = sessionCounts(sessions.day, attended)
  const studentRows = await q()
    .select({
      classId: members.classId,
      studentId: members.studentId,
      firstName: students.firstName,
      lastName: students.lastName,
      current: members.isCurrent,
      classes: sql<string[]>`coalesce(${t.currentClasses.names}, '{}')`,
      possible: sql<number>`count(${sessions.date})`.mapWith(Number),
      ...c,
      late: countWhere(late),
      absent: countWhere(absent),
      unmarked: countWhere(
        sql`${sessions.date} is not null and ${sessions.status} is null`,
      ),
    })
    .from(members)
    .innerJoin(students, eq(students.id, members.studentId))
    .leftJoin(
      t.currentClasses,
      eq(t.currentClasses.studentId, members.studentId),
    )
    .leftJoin(
      sessions,
      and(
        eq(sessions.classId, members.classId),
        eq(sessions.studentId, members.studentId),
      ),
    )
    .where(classId ? eq(members.classId, classId) : undefined)
    .groupBy(
      members.classId,
      members.studentId,
      members.isCurrent,
      students.id,
      t.currentClasses.names,
    )
    .orderBy(
      members.classId,
      desc(members.isCurrent),
      asc(students.lastName),
      asc(students.firstName),
    )

  return { classes: classRows, classDays: classDayRows, students: studentRows }
}

/**
 * Everything the full attendance report shows for `scope`, read in one
 * snapshot. Classes, days and students come back unordered by class; the
 * caller arranges them (buildFullAttendanceReport).
 */
export async function getFullAttendanceReport(
  scope: ReportScope,
): Promise<FullAttendanceData> {
  const t = reportTables(scope)
  const { sessions, classDays, members, schoolDays } = t
  const { late, taken } = sessionMarks(t)

  const dayTotals = (() => {
    const attendedDay = sql`${t.studentDays.attended}`
    const c = sessionCounts(t.studentDays.day, attendedDay)
    return db
      .select({
        possible: countAll().as('dt_possible'),
        attended: c.attended.as('dt_attended'),
        wedPossible: c.wedPossible.as('dt_wed_possible'),
        wedAttended: c.wedAttended.as('dt_wed_attended'),
        satPossible: c.satPossible.as('dt_sat_possible'),
        satAttended: c.satAttended.as('dt_sat_attended'),
      })
      .from(t.studentDays)
      .as('day_totals')
  })()
  const markTotals = db
    .select({
      late: countWhere(late).as('mt_late'),
      unmarked: countWhere(sql`${sessions.status} is null`).as('mt_unmarked'),
    })
    .from(sessions)
    .as('mark_totals')
  const registerTotals = db
    .select({
      expected: countAll().as('rt_expected'),
      taken: countWhere(taken).as('rt_taken'),
      wedExpected: countWhere(isWed(classDays.day)).as('rt_wed_expected'),
      wedTaken: countWhere(sql`${isWed(classDays.day)} and ${taken}`).as(
        'rt_wed_taken',
      ),
      satExpected: countWhere(isSat(classDays.day)).as('rt_sat_expected'),
      satTaken: countWhere(sql`${isSat(classDays.day)} and ${taken}`).as(
        'rt_sat_taken',
      ),
    })
    .from(classDays)
    .as('register_totals')
  const studentTotals = db
    .select({
      students:
        sql<number>`count(distinct ${members.studentId}) filter (where ${members.isCurrent})`
          .mapWith(Number)
          .as('rt_students'),
    })
    .from(members)
    .as('roll_totals')
  const leaverTotals = db
    .select({
      leavers: sql<number>`count(distinct ${t.leaverStays.studentId})`
        .mapWith(Number)
        .as('lt_leavers'),
    })
    .from(t.leaverStays)
    .as('leaver_totals')

  const { ranked } = t
  const byName = sql`${students.lastName}, ${students.firstName}`
  const rankedRows = db.$with('ranked_rows').as(
    db
      .select({
        studentId: ranked.studentId,
        firstName: students.firstName,
        lastName: students.lastName,
        possible: sql<number>`${ranked.possible}`.as('rr_possible'),
        attended: sql<number>`${ranked.attended}`.as('rr_attended'),
        topRank:
          sql<number>`row_number() over (order by ${ranked.pct} desc, ${ranked.possible} desc, ${byName})`.as(
            'rr_top',
          ),
        bottomRank:
          sql<number>`row_number() over (order by ${ranked.pct}, ${ranked.possible} - ${ranked.attended} desc, ${byName})`.as(
            'rr_bottom',
          ),
        perfectRank:
          sql<number>`row_number() over (partition by ${ranked.attended} = ${ranked.possible} order by ${byName})`.as(
            'rr_perfect',
          ),
        rankedCount: sql<number>`count(*) over ()`.as('rr_count'),
        perfectCount:
          sql<number>`count(*) filter (where ${ranked.attended} = ${ranked.possible}) over ()`.as(
            'rr_perfect_count',
          ),
      })
      .from(ranked)
      .innerJoin(students, eq(students.id, ranked.studentId)),
  )

  return readReport(t, async (q, tx) => {
    const classRows = await classPageRows(t, q)

    const schoolDayRows = await q()
      .select({
        date: schoolDays.date,
        day: schoolDays.day,
        taken: countWhere(taken),
        expected: sql<number>`count(${classDays.classId})`.mapWith(Number),
      })
      .from(schoolDays)
      .leftJoin(classDays, eq(classDays.date, schoolDays.date))
      .groupBy(schoolDays.date, schoolDays.day)
      .orderBy(schoolDays.date)

    const [totals] = await q()
      .select({
        wedDays: count(t.dayTypeCounts.wedDays),
        satDays: count(t.dayTypeCounts.satDays),
        possible: count(dayTotals.possible),
        attended: count(dayTotals.attended),
        wedPossible: count(dayTotals.wedPossible),
        wedAttended: count(dayTotals.wedAttended),
        satPossible: count(dayTotals.satPossible),
        satAttended: count(dayTotals.satAttended),
        students: count(studentTotals.students),
        leavers: count(leaverTotals.leavers),
        late: count(markTotals.late),
        unmarked: count(markTotals.unmarked),
        registersExpected: count(registerTotals.expected),
        registersTaken: count(registerTotals.taken),
        wedRegistersExpected: count(registerTotals.wedExpected),
        wedRegistersTaken: count(registerTotals.wedTaken),
        satRegistersExpected: count(registerTotals.satExpected),
        satRegistersTaken: count(registerTotals.satTaken),
      })
      .from(t.dayTypeCounts)
      .crossJoin(dayTotals)
      .crossJoin(markTotals)
      .crossJoin(registerTotals)
      .crossJoin(studentTotals)
      .crossJoin(leaverTotals)

    const rankedList = await tx
      .with(...t.tables, rankedRows)
      .select({
        studentId: rankedRows.studentId,
        firstName: rankedRows.firstName,
        lastName: rankedRows.lastName,
        classes: sql<string[]>`coalesce(${t.currentClasses.names}, '{}')`,
        possible: count(rankedRows.possible),
        attended: count(rankedRows.attended),
        topRank: count(rankedRows.topRank),
        bottomRank: count(rankedRows.bottomRank),
        rankedCount: count(rankedRows.rankedCount),
        perfectCount: count(rankedRows.perfectCount),
      })
      .from(rankedRows)
      .leftJoin(
        t.currentClasses,
        eq(t.currentClasses.studentId, rankedRows.studentId),
      )
      .where(
        or(
          lte(rankedRows.topRank, RANKED_SHOWN),
          lte(rankedRows.bottomRank, RANKED_SHOWN),
          and(
            sql`${rankedRows.attended} = ${rankedRows.possible}`,
            lte(rankedRows.perfectRank, PERFECT_SHOWN),
          ),
        ),
      )
      .orderBy(rankedRows.topRank)

    const anomalies = await q()
      .select({
        classId: t.regs.classId,
        date: t.regs.date,
        day: sql<'wed' | 'other'>`${t.regs.day}`,
      })
      .from(t.regs)
      .where(not(t.counted))
      .orderBy(t.regs.date)

    return {
      ...classRows,
      schoolDays: schoolDayRows,
      totals: totals!,
      ranked: rankedList,
      anomalies,
    }
  })
}

/**
 * One class's page of the full report for `scope`: the same rows, read the
 * same way, for `classId` alone. `reportedClassIds` are the classes the full
 * report would show, which decide whether class names carry their year.
 */
export async function getClassAttendanceReport(
  scope: ReportScope,
  classId: string,
): Promise<ClassAttendanceData> {
  const t = reportTables(scope)
  return readReport(t, async (q) => {
    const reported = await q()
      .select({ classId: t.classWindow.classId })
      .from(t.classWindow)
    return {
      reportedClassIds: reported.map((row) => row.classId),
      ...(await classPageRows(t, q, classId)),
    }
  })
}
