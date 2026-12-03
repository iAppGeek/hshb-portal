import { describe, expect, it } from 'vitest'

import {
  attendanceBand,
  buildFullAttendanceReport,
  parseReportRange,
  percent,
  reportScope,
  type FullAttendanceData,
  type ReportClassRow,
  type ReportClassSource,
  type ReportRankedRow,
  type ReportStudentRow,
  type ReportTotals,
} from './fullAttendanceReport'

function source(
  id: string,
  name: string,
  yearGroup: string,
  extra: Partial<ReportClassSource> = {},
): ReportClassSource {
  return {
    id,
    name,
    yearGroup,
    roomNumber: null,
    active: true,
    teacher: null,
    academicYearCode: '2026-27',
    ...extra,
  }
}

const counts = {
  possible: 0,
  attended: 0,
  wedPossible: 0,
  wedAttended: 0,
  satPossible: 0,
  satAttended: 0,
}

function classRow(
  classId: string,
  extra: Partial<ReportClassRow> = {},
): ReportClassRow {
  return {
    ...counts,
    classId,
    fromDate: '2026-09-01',
    wedExpected: 0,
    wedTaken: 0,
    satExpected: 0,
    satTaken: 0,
    late: 0,
    absent: 0,
    unmarked: 0,
    currentStudents: 0,
    leavers: 0,
    ...extra,
  }
}

function studentRow(
  classId: string,
  studentId: string,
  extra: Partial<ReportStudentRow> = {},
): ReportStudentRow {
  return {
    ...counts,
    classId,
    studentId,
    firstName: studentId,
    lastName: 'Pupil',
    current: true,
    classes: [],
    late: 0,
    absent: 0,
    unmarked: 0,
    ...extra,
  }
}

function ranked(
  studentId: string,
  topRank: number,
  bottomRank: number,
  attended: number,
  possible: number,
): ReportRankedRow {
  return {
    studentId,
    firstName: studentId,
    lastName: 'Pupil',
    classes: ['Year 3'],
    possible,
    attended,
    topRank,
    bottomRank,
    rankedCount: 12,
    perfectCount: 11,
  }
}

const totals: ReportTotals = {
  ...counts,
  wedDays: 0,
  satDays: 0,
  students: 0,
  leavers: 0,
  late: 0,
  unmarked: 0,
  registersExpected: 0,
  registersTaken: 0,
  wedRegistersExpected: 0,
  wedRegistersTaken: 0,
  satRegistersExpected: 0,
  satRegistersTaken: 0,
}

function data(extra: Partial<FullAttendanceData> = {}): FullAttendanceData {
  return {
    classes: [],
    classDays: [],
    students: [],
    schoolDays: [],
    totals,
    ranked: [],
    anomalies: [],
    ...extra,
  }
}

describe('reportScope', () => {
  it('leaves out test classes and marks Wednesday classes', () => {
    const scope = reportScope('2026-09-01', '2026-12-02', [
      source('n', 'Nursery', 'pre-school'),
      source('y2', 'Year 2', '2'),
      source('y3', 'Year 3', '3'),
      source('gcse', 'GCSE I', 'GCSE'),
      source('t', 'Example Class', 'Test'),
    ])
    expect(scope).toEqual({
      from: '2026-09-01',
      to: '2026-12-02',
      classIds: ['n', 'y2', 'y3', 'gcse'],
      wednesdayClassIds: ['y3', 'gcse'],
    })
  })
})

describe('percent', () => {
  it('rounds to whole percent, or to the digits asked for', () => {
    expect(percent(2, 3)).toBe(67)
    expect(percent(2, 3, 1)).toBe(66.7)
    expect(percent(0, 4)).toBe(0)
  })

  it('is null with nothing possible', () => {
    expect(percent(0, 0)).toBeNull()
  })
})

describe('attendanceBand', () => {
  it.each([
    [100, 'good'],
    [95, 'good'],
    [94.9, 'ok'],
    [90, 'ok'],
    [89.9, 'serious'],
    [80, 'serious'],
    [79.9, 'critical'],
    [0, 'critical'],
  ] as const)('puts %s%% in %s', (value, band) => {
    expect(attendanceBand(value)).toBe(band)
  })
})

describe('parseReportRange', () => {
  it('accepts a range that has started', () => {
    expect(parseReportRange('2026-09-01', '2026-10-31', '2026-12-02')).toEqual({
      from: '2026-09-01',
      to: '2026-10-31',
    })
  })

  it('ends a range that runs past today at today', () => {
    expect(parseReportRange('2026-09-01', '2027-07-31', '2026-12-02')).toEqual({
      from: '2026-09-01',
      to: '2026-12-02',
    })
  })

  it('rejects a missing, malformed or impossible date', () => {
    expect(parseReportRange(undefined, '2026-10-31', '2026-12-02')).toBeNull()
    expect(parseReportRange('2026-9-1', '2026-10-31', '2026-12-02')).toBeNull()
    expect(
      parseReportRange('2026-02-30', '2026-10-31', '2026-12-02'),
    ).toBeNull()
    expect(
      parseReportRange(['2026-09-01'], '2026-10-31', '2026-12-02'),
    ).toBeNull()
  })

  it('rejects a range that starts after it ends, or after today', () => {
    expect(
      parseReportRange('2026-10-31', '2026-09-01', '2026-12-02'),
    ).toBeNull()
    expect(
      parseReportRange('2026-12-05', '2026-12-31', '2026-12-02'),
    ).toBeNull()
  })
})

describe('buildFullAttendanceReport', () => {
  const sources = [
    source('y3', 'Year 3', '3', { teacher: 'Ms A Teacher', roomNumber: '5' }),
    source('rec', 'Reception', 'pre-school'),
    source('dance', 'Dance', 'Dance'),
    source('old', 'Old class', '4', { active: false }),
    source('t', 'Example Class', 'Test'),
  ]

  it('orders classes youngest first and splits students who moved out', () => {
    const report = buildFullAttendanceReport({
      from: '2026-09-01',
      to: '2026-12-02',
      sources,
      data: data({
        classes: [
          classRow('y3', { satExpected: 2, satTaken: 1 }),
          classRow('rec'),
        ],
        classDays: [
          {
            classId: 'y3',
            date: '2026-09-05',
            day: 'sat',
            taken: true,
            attended: 1,
            possible: 1,
          },
          {
            classId: 'y3',
            date: '2026-09-12',
            day: 'sat',
            taken: false,
            attended: 0,
            possible: 0,
          },
        ],
        students: [
          studentRow('y3', 'ann', { classes: ['Year 3'] }),
          studentRow('y3', 'ben', { current: false, classes: ['Year 4'] }),
          studentRow('y3', 'cat', { current: false }),
        ],
      }),
    })

    expect(report.classes.map((c) => c.name)).toEqual(['Reception', 'Year 3'])
    const y3 = report.classes[1]
    expect(y3).toMatchObject({
      teacher: 'Ms A Teacher',
      room: '5',
      hasWednesday: true,
      registers: {
        satExpected: 2,
        satTaken: 1,
        missing: [{ date: '2026-09-12', day: 'sat' }],
      },
    })
    expect(y3.students.map((s) => s.studentId)).toEqual(['ann'])
    expect(y3.moved.map((s) => [s.studentId, s.nowIn])).toEqual([
      ['ben', 'Year 4'],
      ['cat', null],
    ])
    expect(report.classes[0].hasWednesday).toBe(false)
  })

  it('names the classes left out: test classes and open classes that never ran', () => {
    const report = buildFullAttendanceReport({
      from: '2026-09-01',
      to: '2026-12-02',
      sources,
      data: data({ classes: [classRow('y3')] }),
    })
    // The closed class that never ran is not worth a mention.
    expect(report.school.excludedClasses).toEqual([
      { name: 'Reception', reason: 'no students or registers' },
      { name: 'Dance', reason: 'no students or registers' },
      { name: 'Example Class', reason: 'test class' },
    ])
  })

  it('adds the academic year to class names when the range spans two', () => {
    const report = buildFullAttendanceReport({
      from: '2026-07-01',
      to: '2026-09-30',
      sources: [
        source('a', 'Year 3', '3', { academicYearCode: '2025-26' }),
        source('b', 'Year 3', '3'),
      ],
      data: data({ classes: [classRow('b'), classRow('a')] }),
    })
    expect(report.yearCodes).toEqual(['2025-26', '2026-27'])
    expect(report.classes.map((c) => c.name)).toEqual([
      'Year 3 (2025-26)',
      'Year 3 (2026-27)',
    ])
  })

  it('splits the ranking into top 10, bottom 10 and the rest on 100%', () => {
    const rows = [
      ...Array.from({ length: 11 }, (_, i) =>
        ranked(`p${String(i).padStart(2, '0')}`, i + 1, 12 - i, 10, 10),
      ),
      ranked('low', 12, 1, 2, 10),
    ]
    const report = buildFullAttendanceReport({
      from: '2026-09-01',
      to: '2026-12-02',
      sources,
      data: data({ ranked: rows.reverse() }),
    })
    expect(report.school.top.map((s) => s.studentId)).toEqual(
      rows
        .slice()
        .reverse()
        .slice(0, 10)
        .map((r) => r.studentId),
    )
    expect(report.school.bottom[0]).toMatchObject({
      studentId: 'low',
      classes: 'Year 3',
    })
    expect(report.school.bottom).toHaveLength(10)
    expect(report.school.alsoPerfect.map((s) => s.studentId)).toEqual(['p10'])
    expect(report.school).toMatchObject({
      rankedCount: 12,
      perfectCount: 11,
      alsoPerfectCount: 1,
    })
  })

  it('flags students in Wednesday classes who came to no Wednesday', () => {
    const report = buildFullAttendanceReport({
      from: '2026-09-01',
      to: '2026-12-02',
      sources,
      data: data({
        classes: [classRow('y3'), classRow('rec')],
        students: [
          studentRow('y3', 'ann', { wedPossible: 6, wedAttended: 0 }),
          studentRow('y3', 'ben', { wedPossible: 6, wedAttended: 1 }),
          studentRow('y3', 'cat', { wedPossible: 3, wedAttended: 0 }),
          studentRow('y3', 'dan', {
            current: false,
            wedPossible: 6,
            wedAttended: 0,
          }),
        ],
        ranked: [ranked('ann', 2, 1, 5, 12), ranked('ben', 1, 2, 11, 12)],
      }),
    })
    expect(report.school.noWednesday).toEqual([
      {
        studentId: 'ann',
        firstName: 'ann',
        lastName: 'Pupil',
        className: 'Year 3',
      },
    ])
    expect(report.school.noWednesdayInBottom).toBe(1)
  })

  it('lists days when fewer than half the classes took a register', () => {
    const report = buildFullAttendanceReport({
      from: '2026-09-01',
      to: '2026-12-02',
      sources,
      data: data({
        schoolDays: [
          { date: '2026-09-05', day: 'sat', taken: 4, expected: 4 },
          { date: '2026-09-09', day: 'wed', taken: 1, expected: 3 },
          { date: '2026-09-12', day: 'sat', taken: 2, expected: 4 },
        ],
      }),
    })
    expect(report.school.firstDay).toBe('2026-09-05')
    expect(report.school.lastDay).toBe('2026-09-12')
    expect(report.school.lowRegisterDays.map((d) => d.date)).toEqual([
      '2026-09-09',
    ])
  })

  it('explains registers that do not count', () => {
    const report = buildFullAttendanceReport({
      from: '2026-09-01',
      to: '2026-12-02',
      sources,
      data: data({
        anomalies: [
          { classId: 'rec', date: '2026-09-09', day: 'wed' },
          { classId: 'y3', date: '2026-09-10', day: 'other' },
        ],
      }),
    })
    expect(report.school.anomalies).toEqual([
      {
        className: 'Reception',
        date: '2026-09-09',
        reason: 'class has no Wednesday lessons',
      },
      { className: 'Year 3', date: '2026-09-10', reason: 'not a school day' },
    ])
  })
})
