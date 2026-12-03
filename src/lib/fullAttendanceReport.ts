// The full attendance report: one page for the whole school, then one page
// per class, for a date range. src/db/attendance-report.ts does the counting
// in SQL and returns the rows typed here; buildFullAttendanceReport arranges
// them for the printed pages.
//
// Rules (the SQL applies them; the notes on the school page explain them):
// * School days are the dates on which at least one class took a register:
//   Saturdays, and Wednesdays for classes with Wednesday lessons. Nursery,
//   Reception, Year 1 and Year 2 come on Saturdays only (hasWednesdayLessons).
// * A class is expected to take a register on every school day that applies
//   to it while it was running in the range.
// * A session is one student on one taken register (enrolled that day, or
//   marked). Present and late count as attended; absent and unmarked do not.
// * Students who have left the school are left out of every figure.
// * Test classes, and classes with no students or registers, are left out.

import { compareClasses, hasWednesdayLessons, isTestClass } from './classes'

export type LessonDay = 'wed' | 'sat'

export type SessionCounts = {
  possible: number
  attended: number
  wedPossible: number
  wedAttended: number
  satPossible: number
  satAttended: number
}

export type MarkCounts = { late: number; absent: number; unmarked: number }

export type RegisterCounts = {
  wedExpected: number
  wedTaken: number
  satExpected: number
  satTaken: number
}

/** A class whose academic year overlaps the report's range. */
export type ReportClassSource = {
  id: string
  name: string
  yearGroup: string
  roomNumber: string | null
  active: boolean
  teacher: string | null
  academicYearCode: string
}

/** The range and the classes the report query covers. */
export type ReportScope = {
  from: string
  to: string
  classIds: string[]
  wednesdayClassIds: string[]
}

/** A class that ran in the range, with its register and session counts. */
export type ReportClassRow = SessionCounts &
  MarkCounts &
  RegisterCounts & {
    classId: string
    /** First school day the class was expected to take a register. */
    fromDate: string
    currentStudents: number
    leavers: number
  }

/** One school day of one class: whether it took its register, and who came. */
export type ReportClassDayRow = {
  classId: string
  date: string
  day: LessonDay
  taken: boolean
  attended: number
  possible: number
}

/** One student's sessions in one class. */
export type ReportStudentRow = SessionCounts &
  MarkCounts & {
    classId: string
    studentId: string
    firstName: string
    lastName: string
    /** In this class on the last day of the range. */
    current: boolean
    /** The classes they are in on the last day of the range. */
    classes: string[]
  }

/** A school day, and how many of the classes due a register took one. */
export type ReportSchoolDayRow = {
  date: string
  day: LessonDay
  taken: number
  expected: number
}

/**
 * Whole-school figures. Sessions count student-days: a student on two
 * registers the same day is one session, attended if they came to either.
 */
export type ReportTotals = SessionCounts & {
  wedDays: number
  satDays: number
  /** Students in a reported class on the last day of the range. */
  students: number
  leavers: number
  late: number
  unmarked: number
  registersExpected: number
  registersTaken: number
  wedRegistersExpected: number
  wedRegistersTaken: number
  satRegistersExpected: number
  satRegistersTaken: number
}

/**
 * A student in the top 10, bottom 10 or on 100%, among students with
 * sessions on at least half the school days open to them.
 */
export type ReportRankedRow = {
  studentId: string
  firstName: string
  lastName: string
  classes: string[]
  possible: number
  attended: number
  topRank: number
  bottomRank: number
  rankedCount: number
  perfectCount: number
}

/** A register that doesn't count: Wednesday with no Wednesday lessons, or not a school day. */
export type ReportAnomalyRow = {
  classId: string
  date: string
  day: 'wed' | 'other'
}

/** The rows behind the class pages. */
export type ClassPageData = {
  classes: ReportClassRow[]
  classDays: ReportClassDayRow[]
  students: ReportStudentRow[]
}

export type FullAttendanceData = ClassPageData & {
  schoolDays: ReportSchoolDayRow[]
  totals: ReportTotals
  ranked: ReportRankedRow[]
  anomalies: ReportAnomalyRow[]
}

/** One class's rows, and every class the full report would show. */
export type ClassAttendanceData = ClassPageData & {
  reportedClassIds: string[]
}

const TOP = 10

/** A student is flagged when they missed at least this many Wednesdays and came to none. */
const NO_WEDNESDAY_MIN = 4

/** Test classes are left out; every other class is reported. */
export function reportScope(
  from: string,
  to: string,
  sources: readonly ReportClassSource[],
): ReportScope {
  const included = sources.filter((c) => !isTestClass(sortable(c)))
  return {
    from,
    to,
    classIds: included.map((c) => c.id),
    wednesdayClassIds: included
      .filter((c) => hasWednesdayLessons(sortable(c)))
      .map((c) => c.id),
  }
}

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/

function isCalendarDate(value: unknown): value is string {
  if (typeof value !== 'string' || !ISO_DATE.test(value)) return false
  const date = new Date(`${value}T12:00:00Z`)
  return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(value)
}

/**
 * The report's range from `from` and `to` query values, ending no later than
 * `today`. Null when either is not a date, or the range starts after it ends.
 */
export function parseReportRange(
  from: unknown,
  to: unknown,
  today: string,
): { from: string; to: string } | null {
  if (!isCalendarDate(from) || !isCalendarDate(to)) return null
  const end = to < today ? to : today
  return from <= end ? { from, to: end } : null
}

function sortable(c: ReportClassSource) {
  return { name: c.name, year_group: c.yearGroup }
}

/** Whole percent (or to `digits` places), or null with nothing possible. */
export function percent(
  attended: number,
  possible: number,
  digits = 0,
): number | null {
  if (!possible) return null
  const scale = 10 ** digits
  return Math.round((attended / possible) * 100 * scale) / scale
}

export type AttendanceBand = 'good' | 'ok' | 'serious' | 'critical'

/** 95%+, 90–94%, 80–89%, below 80%. 90% is the DfE persistent-absence line. */
export function attendanceBand(value: number): AttendanceBand {
  if (value >= 95) return 'good'
  if (value >= 90) return 'ok'
  if (value >= 80) return 'serious'
  return 'critical'
}

export type ReportStudent = SessionCounts &
  MarkCounts & {
    studentId: string
    firstName: string
    lastName: string
    /** Where a student who moved out now is; null when in no class. */
    nowIn: string | null
  }

export type ReportClass = {
  id: string
  /** The class name, with its academic year when the range spans two. */
  name: string
  yearGroup: string
  room: string | null
  teacher: string | null
  active: boolean
  hasWednesday: boolean
  fromDate: string
  registers: RegisterCounts & { missing: { date: string; day: LessonDay }[] }
  totals: SessionCounts & MarkCounts
  days: ReportClassDayRow[]
  currentStudents: number
  leavers: number
  /** Students in the class on the last day of the range. */
  students: ReportStudent[]
  /** Students who moved to another class: their sessions while in this one. */
  moved: ReportStudent[]
}

export type RankedStudent = {
  studentId: string
  firstName: string
  lastName: string
  classes: string | null
  possible: number
  attended: number
}

export type FullAttendanceReport = {
  from: string
  to: string
  yearCodes: string[]
  school: ReportTotals & {
    days: ReportSchoolDayRow[]
    firstDay: string | null
    lastDay: string | null
    rankedCount: number
    perfectCount: number
    top: RankedStudent[]
    bottom: RankedStudent[]
    /** On 100% but not in the top 10, by surname (the first of them). */
    alsoPerfect: RankedStudent[]
    /** How many are on 100% but not in the top 10. */
    alsoPerfectCount: number
    /** Days when fewer than half the classes due a register took one. */
    lowRegisterDays: ReportSchoolDayRow[]
    /** Students still in a Wednesday class who came to no Wednesday lesson. */
    noWednesday: {
      studentId: string
      firstName: string
      lastName: string
      className: string
    }[]
    noWednesdayInBottom: number
    excludedClasses: { name: string; reason: string }[]
    anomalies: { className: string; date: string; reason: string }[]
  }
  classes: ReportClass[]
}

function groupByClass<T extends { classId: string }>(
  rows: readonly T[],
): Map<string, T[]> {
  const byClass = new Map<string, T[]>()
  for (const row of rows) {
    const list = byClass.get(row.classId)
    if (list) list.push(row)
    else byClass.set(row.classId, [row])
  }
  return byClass
}

function sessionCounts(row: SessionCounts): SessionCounts {
  return {
    possible: row.possible,
    attended: row.attended,
    wedPossible: row.wedPossible,
    wedAttended: row.wedAttended,
    satPossible: row.satPossible,
    satAttended: row.satAttended,
  }
}

function rankedStudent(row: ReportRankedRow): RankedStudent {
  return {
    studentId: row.studentId,
    firstName: row.firstName,
    lastName: row.lastName,
    classes: row.classes.length ? row.classes.join(', ') : null,
    possible: row.possible,
    attended: row.attended,
  }
}

/**
 * The class pages, in school order, and the academic years of the classes
 * the report shows (`reportedIds`): with more than one, class names carry
 * their year. Shared by the full report and a class's own report.
 */
function reportClasses(
  sources: readonly ReportClassSource[],
  data: ClassPageData,
  reportedIds: readonly string[],
) {
  const sourceById = new Map(sources.map((c) => [c.id, c]))
  const reported = data.classes
    .map((row) => ({ row, source: sourceById.get(row.classId) }))
    .filter(
      (c): c is { row: ReportClassRow; source: ReportClassSource } =>
        c.source !== undefined,
    )
    // By academic year when the range spans two, then in school order.
    .sort(
      (a, b) =>
        a.source.academicYearCode.localeCompare(b.source.academicYearCode) ||
        compareClasses(sortable(a.source), sortable(b.source)),
    )

  const yearCodes = [
    ...new Set(
      reportedIds.flatMap((id) => sourceById.get(id)?.academicYearCode ?? []),
    ),
  ].sort()
  const label = (c: ReportClassSource) =>
    yearCodes.length > 1 ? `${c.name} (${c.academicYearCode})` : c.name

  const daysByClass = groupByClass(data.classDays)
  const studentsByClass = groupByClass(data.students)

  const classes = reported.map(({ row, source }): ReportClass => {
    const days = daysByClass.get(row.classId) ?? []
    const rows = studentsByClass.get(row.classId) ?? []
    const student = (s: ReportStudentRow): ReportStudent => ({
      ...sessionCounts(s),
      late: s.late,
      absent: s.absent,
      unmarked: s.unmarked,
      studentId: s.studentId,
      firstName: s.firstName,
      lastName: s.lastName,
      nowIn: s.classes.length ? s.classes.join(', ') : null,
    })
    return {
      id: row.classId,
      name: label(source),
      yearGroup: source.yearGroup,
      room: source.roomNumber,
      teacher: source.teacher,
      active: source.active,
      hasWednesday: hasWednesdayLessons(sortable(source)),
      fromDate: row.fromDate,
      registers: {
        wedExpected: row.wedExpected,
        wedTaken: row.wedTaken,
        satExpected: row.satExpected,
        satTaken: row.satTaken,
        missing: days
          .filter((d) => !d.taken)
          .map((d) => ({ date: d.date, day: d.day })),
      },
      totals: {
        ...sessionCounts(row),
        late: row.late,
        absent: row.absent,
        unmarked: row.unmarked,
      },
      days,
      currentStudents: row.currentStudents,
      leavers: row.leavers,
      students: rows.filter((s) => s.current).map(student),
      moved: rows.filter((s) => !s.current).map(student),
    }
  })
  return { sourceById, yearCodes, label, classes }
}

/**
 * Arranges the report query's rows into the school page and the class pages,
 * classes in school order. `sources` are every class in the range, so test
 * classes and classes that never ran can be named as left out.
 */
export function buildFullAttendanceReport({
  from,
  to,
  sources,
  data,
}: {
  from: string
  to: string
  sources: readonly ReportClassSource[]
  data: FullAttendanceData
}): FullAttendanceReport {
  const { sourceById, yearCodes, label, classes } = reportClasses(
    sources,
    data,
    data.classes.map((c) => c.classId),
  )

  const top = data.ranked
    .filter((r) => r.topRank <= TOP)
    .sort((a, b) => a.topRank - b.topRank)
  const bottom = data.ranked
    .filter((r) => r.bottomRank <= TOP)
    .sort((a, b) => a.bottomRank - b.bottomRank)
  const alsoPerfect = data.ranked
    .filter((r) => r.topRank > TOP && r.attended === r.possible)
    .sort(
      (a, b) =>
        a.lastName.localeCompare(b.lastName, 'en') ||
        a.firstName.localeCompare(b.firstName, 'en'),
    )

  const noWednesday = classes.flatMap((c) =>
    c.hasWednesday
      ? c.students
          .filter(
            (s) => s.wedPossible >= NO_WEDNESDAY_MIN && s.wedAttended === 0,
          )
          .map((s) => ({
            studentId: s.studentId,
            firstName: s.firstName,
            lastName: s.lastName,
            className: c.name,
          }))
      : [],
  )
  const bottomIds = new Set(bottom.map((s) => s.studentId))

  const reportedIds = new Set(classes.map((c) => c.id))
  const excludedClasses = sources
    .filter((c) => !reportedIds.has(c.id))
    .filter((c) => isTestClass(sortable(c)) || c.active)
    .sort((a, b) => compareClasses(sortable(a), sortable(b)))
    .map((c) => ({
      name: label(c),
      reason: isTestClass(sortable(c))
        ? 'test class'
        : 'no students or registers',
    }))

  const anomalies = data.anomalies
    .map((a) => ({ a, source: sourceById.get(a.classId) }))
    .filter(
      (x): x is { a: ReportAnomalyRow; source: ReportClassSource } =>
        x.source !== undefined,
    )
    .map(({ a, source }) => ({
      className: label(source),
      date: a.date,
      reason:
        a.day === 'wed' ? 'class has no Wednesday lessons' : 'not a school day',
    }))

  const schoolDays = data.schoolDays
  const perfectCount = data.ranked[0]?.perfectCount ?? 0
  return {
    from,
    to,
    yearCodes,
    school: {
      ...data.totals,
      days: schoolDays,
      firstDay: schoolDays[0]?.date ?? null,
      lastDay: schoolDays.at(-1)?.date ?? null,
      rankedCount: data.ranked[0]?.rankedCount ?? 0,
      perfectCount,
      top: top.map(rankedStudent),
      bottom: bottom.map(rankedStudent),
      alsoPerfect: alsoPerfect.map(rankedStudent),
      alsoPerfectCount:
        perfectCount - top.filter((r) => r.attended === r.possible).length,
      lowRegisterDays: schoolDays.filter((d) => d.taken * 2 < d.expected),
      noWednesday,
      noWednesdayInBottom: noWednesday.filter((s) => bottomIds.has(s.studentId))
        .length,
      excludedClasses,
      anomalies,
    },
    classes,
  }
}

/** One class's page of the full report, for the class's own report. */
export type ClassAttendanceReport = {
  from: string
  to: string
  yearCodes: string[]
  cls: ReportClass
}

/**
 * Arranges one class's rows exactly as its page in the full report, or null
 * when the full report would not show the class.
 */
export function buildClassAttendanceReport({
  from,
  to,
  sources,
  data,
  classId,
}: {
  from: string
  to: string
  sources: readonly ReportClassSource[]
  data: ClassAttendanceData
  classId: string
}): ClassAttendanceReport | null {
  const { yearCodes, classes } = reportClasses(
    sources,
    data,
    data.reportedClassIds,
  )
  const cls = classes.find((c) => c.id === classId)
  return cls ? { from, to, yearCodes, cls } : null
}
