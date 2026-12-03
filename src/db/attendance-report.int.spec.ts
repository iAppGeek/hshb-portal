import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { eq, inArray } from 'drizzle-orm'

import { reportScope } from '@/lib/fullAttendanceReport'

import { getFullAttendanceReport, getReportClasses } from './attendance-report'
import { db } from './client'
import {
  attendance,
  attendanceRegisters,
  classes,
  studentClasses,
  students,
} from './schema'
import { resetDatabase, SEED } from './test-db'

// September 2026. Saturdays: 5, 12, 19, 26. Wednesdays: 2, 9, 16, 23, 30.
// Alpha (Year 1) and Beta (Year 2) have no Wednesday lessons; Gamma (Year 3)
// and Delta (Year 5) do.
const FROM = '2026-09-01'
const TO = '2026-09-30'

const DELTA = '10000000-0000-0000-0000-0000000000d1'
const TEST_CLASS = '10000000-0000-0000-0000-0000000000e1'
const DAVE = '30000000-0000-0000-0000-0000000000d1'
const ERIN = '30000000-0000-0000-0000-0000000000e1'

type Status = 'present' | 'late' | 'absent'

async function takeRegister(
  classId: string,
  date: string,
  marks: [string, Status][] = [],
) {
  await db.insert(attendanceRegisters).values({ classId, date })
  if (marks.length) {
    await db.insert(attendance).values(
      marks.map(([studentId, status]) => ({
        classId,
        studentId,
        date,
        status,
      })),
    )
  }
}

beforeAll(async () => {
  await resetDatabase()
  const { alpha, beta, gamma } = SEED.classes
  const { alice, bob, carol } = SEED.students

  await db.insert(classes).values([
    {
      id: DELTA,
      name: 'Delta',
      yearGroup: 'Year 5',
      academicYearId: SEED.years.current,
    },
    {
      id: TEST_CLASS,
      name: 'Example Class',
      yearGroup: 'Test',
      academicYearId: SEED.years.current,
    },
  ])
  await db
    .update(classes)
    .set({ createdAt: '2026-08-25T09:00:00+00:00' })
    .where(inArray(classes.id, [alpha, beta, gamma, DELTA, TEST_CLASS]))

  await db.insert(students).values([
    {
      id: DAVE,
      firstName: 'Dave',
      lastName: 'Pupil',
      primaryGuardianId: SEED.guardians.gary,
      addressGuardianId: SEED.guardians.gary,
    },
    {
      id: ERIN,
      firstName: 'Erin',
      lastName: 'Leaver',
      primaryGuardianId: SEED.guardians.gary,
      addressGuardianId: SEED.guardians.gary,
      active: false,
    },
  ])
  // Carol moves from Beta to Gamma on 15 Sept; Erin leaves Gamma on 20 Sept.
  await db
    .update(studentClasses)
    .set({ endDate: '2026-09-15' })
    .where(eq(studentClasses.studentId, carol))
  await db.insert(studentClasses).values([
    { studentId: carol, classId: gamma, startDate: '2026-09-15' },
    { studentId: DAVE, classId: gamma, startDate: '2026-09-01' },
    {
      studentId: ERIN,
      classId: gamma,
      startDate: '2026-09-01',
      endDate: '2026-09-20',
    },
  ])

  // Alpha: three Saturdays (forgot 26th), and a Wednesday it doesn't teach.
  await takeRegister(alpha, '2026-09-05', [
    [alice, 'present'],
    [bob, 'present'],
  ])
  await takeRegister(alpha, '2026-09-12', [
    [alice, 'late'],
    [bob, 'present'],
  ])
  await takeRegister(alpha, '2026-09-19', [[alice, 'absent']]) // Bob unmarked
  await takeRegister(alpha, '2026-09-09', [[alice, 'present']])

  // Gamma: every Saturday, Wednesdays 9–23 (forgot 30th), and a Thursday.
  await takeRegister(gamma, '2026-09-05', [
    [DAVE, 'present'],
    [ERIN, 'present'],
  ])
  await takeRegister(gamma, '2026-09-09', [[DAVE, 'present']])
  await takeRegister(gamma, '2026-09-10', [[DAVE, 'present']])
  await takeRegister(gamma, '2026-09-12', [
    [DAVE, 'present'],
    [ERIN, 'present'],
  ])
  await takeRegister(gamma, '2026-09-16', [
    [DAVE, 'absent'],
    [carol, 'present'],
  ])
  await takeRegister(gamma, '2026-09-19', [
    [DAVE, 'present'],
    [carol, 'present'],
  ])
  await takeRegister(gamma, '2026-09-23', [
    [DAVE, 'absent'],
    [carol, 'present'],
  ])
  await takeRegister(gamma, '2026-09-26', [
    [DAVE, 'present'],
    [carol, 'present'],
  ])

  // Delta: one Wednesday register, no students. Test class: ignored.
  await takeRegister(DELTA, '2026-09-30')
  await takeRegister(TEST_CLASS, '2026-09-02')
})

afterAll(resetDatabase)

async function report(from = FROM, to = TO) {
  const sources = await getReportClasses(from, to)
  return getFullAttendanceReport(reportScope(from, to, sources))
}

describe('getReportClasses', () => {
  it('returns the classes whose academic year overlaps the range', async () => {
    const rows = await getReportClasses(FROM, TO)
    expect(rows.map((c) => c.name).sort()).toEqual([
      'Alpha',
      'Beta',
      'Delta',
      'Example Class',
      'Gamma',
    ])
    expect(rows.find((c) => c.id === SEED.classes.alpha)).toMatchObject({
      yearGroup: 'Year 1',
      roomNumber: 'R1',
      teacher: 'Ms Tom Teacher',
      academicYearCode: '2026-27',
      active: true,
    })
    expect(rows.find((c) => c.id === DELTA)?.teacher).toBeNull()
  })

  it('returns nothing for a range outside every academic year', async () => {
    expect(await getReportClasses('2030-01-01', '2030-01-31')).toEqual([])
  })
})

describe('getFullAttendanceReport', () => {
  it('counts school days only from registers that count', async () => {
    const data = await report()
    // Alpha's Wednesday, Gamma's Thursday and the test class's Wednesday
    // don't make school days.
    expect(data.schoolDays).toEqual([
      { date: '2026-09-05', day: 'sat', taken: 2, expected: 4 },
      { date: '2026-09-09', day: 'wed', taken: 1, expected: 2 },
      { date: '2026-09-12', day: 'sat', taken: 2, expected: 4 },
      { date: '2026-09-16', day: 'wed', taken: 1, expected: 2 },
      { date: '2026-09-19', day: 'sat', taken: 2, expected: 4 },
      { date: '2026-09-23', day: 'wed', taken: 1, expected: 2 },
      { date: '2026-09-26', day: 'sat', taken: 1, expected: 4 },
      { date: '2026-09-30', day: 'wed', taken: 1, expected: 2 },
    ])
  })

  it('lists the registers that do not count', async () => {
    const data = await report()
    expect(data.anomalies).toEqual([
      { classId: SEED.classes.alpha, date: '2026-09-09', day: 'wed' },
      { classId: SEED.classes.gamma, date: '2026-09-10', day: 'other' },
    ])
  })

  it('counts each class’s registers and sessions', async () => {
    const data = await report()
    const byId = new Map(data.classes.map((c) => [c.classId, c]))
    expect(byId.has(TEST_CLASS)).toBe(false)

    expect(byId.get(SEED.classes.alpha)).toEqual({
      classId: SEED.classes.alpha,
      fromDate: FROM,
      wedExpected: 0,
      wedTaken: 0,
      satExpected: 4,
      satTaken: 3,
      possible: 6,
      attended: 4,
      wedPossible: 0,
      wedAttended: 0,
      satPossible: 6,
      satAttended: 4,
      late: 1,
      absent: 1,
      unmarked: 1,
      currentStudents: 2,
      leavers: 0,
    })
    // Gamma: Erin has left, so her sessions don't count anywhere.
    expect(byId.get(SEED.classes.gamma)).toMatchObject({
      wedExpected: 4,
      wedTaken: 3,
      satExpected: 4,
      satTaken: 4,
      possible: 11,
      attended: 9,
      wedPossible: 5,
      wedAttended: 3,
      satPossible: 6,
      satAttended: 6,
      late: 0,
      absent: 2,
      unmarked: 0,
      currentStudents: 2,
      leavers: 1,
    })
    // Beta took no registers but has a student, so it is still due them.
    expect(byId.get(SEED.classes.beta)).toMatchObject({
      satExpected: 4,
      satTaken: 0,
      possible: 0,
      currentStudents: 0,
    })
    expect(byId.get(DELTA)).toMatchObject({
      wedExpected: 4,
      wedTaken: 1,
      satExpected: 4,
      satTaken: 0,
      currentStudents: 0,
    })
  })

  it('gives each class its school days, taken or not', async () => {
    const data = await report()
    const gamma = data.classDays.filter((d) => d.classId === SEED.classes.gamma)
    expect(gamma.map((d) => [d.date, d.taken, d.attended, d.possible])).toEqual(
      [
        ['2026-09-05', true, 1, 1],
        ['2026-09-09', true, 1, 1],
        ['2026-09-12', true, 1, 1],
        ['2026-09-16', true, 1, 2],
        ['2026-09-19', true, 2, 2],
        ['2026-09-23', true, 1, 2],
        ['2026-09-26', true, 2, 2],
        ['2026-09-30', false, 0, 0],
      ],
    )
    const alpha = data.classDays.filter((d) => d.classId === SEED.classes.alpha)
    expect(alpha.map((d) => d.date)).toEqual([
      '2026-09-05',
      '2026-09-12',
      '2026-09-19',
      '2026-09-26',
    ])
  })

  it('gives each student’s sessions per class, leavers left out', async () => {
    const data = await report()
    const rows = data.students.map((s) => ({
      classId: s.classId,
      name: s.firstName,
      current: s.current,
      classes: s.classes,
      possible: s.possible,
      attended: s.attended,
      wed: `${s.wedAttended}/${s.wedPossible}`,
      sat: `${s.satAttended}/${s.satPossible}`,
      marks: [s.late, s.absent, s.unmarked],
    }))
    expect(rows).toEqual(
      expect.arrayContaining([
        {
          classId: SEED.classes.alpha,
          name: 'Alice',
          current: true,
          classes: ['Alpha'],
          possible: 3,
          attended: 2,
          wed: '0/0',
          sat: '2/3',
          marks: [1, 1, 0],
        },
        {
          classId: SEED.classes.alpha,
          name: 'Bob',
          current: true,
          classes: ['Alpha'],
          possible: 3,
          attended: 2,
          wed: '0/0',
          sat: '2/3',
          marks: [0, 0, 1],
        },
        {
          classId: SEED.classes.beta,
          name: 'Carol',
          current: false,
          classes: ['Gamma'],
          possible: 0,
          attended: 0,
          wed: '0/0',
          sat: '0/0',
          marks: [0, 0, 0],
        },
        {
          classId: SEED.classes.gamma,
          name: 'Carol',
          current: true,
          classes: ['Gamma'],
          possible: 4,
          attended: 4,
          wed: '2/2',
          sat: '2/2',
          marks: [0, 0, 0],
        },
        {
          classId: SEED.classes.gamma,
          name: 'Dave',
          current: true,
          classes: ['Gamma'],
          possible: 7,
          attended: 5,
          wed: '1/3',
          sat: '4/4',
          marks: [0, 2, 0],
        },
      ]),
    )
    expect(rows).toHaveLength(5)
    expect(rows.some((r) => r.name === 'Erin')).toBe(false)
  })

  it('totals the school by student-day', async () => {
    const data = await report()
    expect(data.totals).toEqual({
      wedDays: 4,
      satDays: 4,
      possible: 17,
      attended: 13,
      wedPossible: 5,
      wedAttended: 3,
      satPossible: 12,
      satAttended: 10,
      students: 4,
      leavers: 1,
      late: 1,
      unmarked: 1,
      registersExpected: 24,
      registersTaken: 11,
      wedRegistersExpected: 8,
      wedRegistersTaken: 4,
      satRegistersExpected: 16,
      satRegistersTaken: 7,
    })
  })

  it('ranks students best and worst', async () => {
    const data = await report()
    const ranks = data.ranked.map((r) => [
      r.firstName,
      r.topRank,
      r.bottomRank,
      `${r.attended}/${r.possible}`,
    ])
    expect(ranks).toEqual([
      ['Carol', 1, 4, '4/4'],
      ['Dave', 2, 3, '5/7'],
      ['Alice', 3, 1, '2/3'],
      ['Bob', 4, 2, '2/3'],
    ])
    expect(data.ranked[0]).toMatchObject({
      classes: ['Gamma'],
      rankedCount: 4,
      perfectCount: 1,
    })
  })

  it('leaves out of the ranking students on fewer than half their school days', async () => {
    // To 19 Sept: 3 Saturdays and 2 Wednesdays. Carol joined Gamma (a
    // Wednesday class) on the 15th: 2 sessions of 5 days, so not ranked.
    const data = await report(FROM, '2026-09-19')
    expect(data.totals).toMatchObject({ wedDays: 2, satDays: 3 })
    expect(data.ranked.map((r) => r.firstName)).toEqual([
      'Dave',
      'Alice',
      'Bob',
    ])
    expect(data.ranked[0]).toMatchObject({ rankedCount: 3, perfectCount: 0 })
  })

  it('clips classes to the range', async () => {
    const data = await report('2026-09-13', '2026-09-20')
    const alpha = data.classes.find((c) => c.classId === SEED.classes.alpha)
    expect(alpha).toMatchObject({
      fromDate: '2026-09-13',
      satExpected: 1,
      satTaken: 1,
      possible: 2,
    })
    expect(data.anomalies).toEqual([])
  })

  it('ends a closed class at its last register', async () => {
    await db
      .update(classes)
      .set({ active: false })
      .where(eq(classes.id, SEED.classes.alpha))
    try {
      const data = await report()
      const alpha = data.classes.find((c) => c.classId === SEED.classes.alpha)
      expect(alpha).toMatchObject({ satExpected: 3, satTaken: 3 })
    } finally {
      await db
        .update(classes)
        .set({ active: true })
        .where(eq(classes.id, SEED.classes.alpha))
    }
  })

  it('returns an empty report when there are no classes', async () => {
    const data = await getFullAttendanceReport({
      from: FROM,
      to: TO,
      classIds: [],
      wednesdayClassIds: [],
    })
    expect(data.classes).toEqual([])
    expect(data.schoolDays).toEqual([])
    expect(data.ranked).toEqual([])
    expect(data.totals).toMatchObject({ possible: 0, registersExpected: 0 })
  })
})
