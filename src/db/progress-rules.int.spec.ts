import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { addDays } from '@/lib/compliance'
import { todayInSchoolTz } from '@/lib/datetime'
import { DbError } from '@/lib/db-error'

import { db } from './client'
import {
  assertRecordable,
  getClassRosterOn,
  getClassStudentsInYear,
  getProgressClass,
  getStudentInClass,
  type ProgressClass,
} from './progress-rules'
import { studentClasses } from './schema'
import { resetDatabase, SEED } from './test-db'

let alpha: ProgressClass

beforeAll(async () => {
  // Carol joins Alpha on 1 October as well as staying in Beta.
  await db.insert(studentClasses).values({
    studentId: SEED.students.carol,
    classId: SEED.classes.alpha,
    startDate: '2026-10-01',
  })
  alpha = (await getProgressClass(SEED.classes.alpha))!
})

afterAll(resetDatabase)

describe('getProgressClass', () => {
  it('reads a class with its year and grading scale', () => {
    expect(alpha).toEqual({
      id: SEED.classes.alpha,
      name: 'Alpha',
      year_group: 'Year 1',
      teacher_id: SEED.staff.teacher,
      active: true,
      academic_year_id: SEED.years.current,
      grading_scale: 'expectations',
      year: {
        code: '2026-27',
        start_date: '2026-09-01',
        end_date: '2027-08-31',
      },
    })
  })

  it('finds nothing for an unknown or malformed id', async () => {
    expect(
      await getProgressClass('10000000-0000-0000-0000-0000000000ff'),
    ).toBeNull()
    expect(await getProgressClass('not-a-uuid')).toBeNull()
  })
})

describe('getClassRosterOn', () => {
  it('lists who was enrolled on the date, by name', async () => {
    const before = await getClassRosterOn(SEED.classes.alpha, '2026-09-20')
    expect(before.map((s) => s.first_name)).toEqual(['Alice', 'Bob'])
    const after = await getClassRosterOn(SEED.classes.alpha, '2026-10-10')
    expect(after.map((s) => s.first_name)).toEqual(['Alice', 'Bob', 'Carol'])
    expect(after[0]).toMatchObject({
      allergies: 'Peanuts',
      photo_video_consent: false,
      may_leave_unaccompanied: false,
    })
  })

  it('is empty before anyone joined', async () => {
    expect(await getClassRosterOn(SEED.classes.alpha, '2026-08-01')).toEqual([])
  })
})

describe('assertRecordable', () => {
  it('accepts enrolled students on a date in the year', async () => {
    await expect(
      assertRecordable(
        db,
        alpha,
        [SEED.students.alice, SEED.students.bob],
        '2026-10-03',
      ),
    ).resolves.toBeUndefined()
  })

  it('rejects future dates and dates before the year', async () => {
    const tomorrow = addDays(todayInSchoolTz(), 1)
    for (const date of [tomorrow, '2026-08-31']) {
      const err = await assertRecordable(
        db,
        alpha,
        [SEED.students.alice],
        date,
      ).catch((e: unknown) => e)
      expect(err).toBeInstanceOf(DbError)
      expect((err as Error).message).toBe(
        "Choose a date in 2026-27 that isn't in the future.",
      )
    }
  })

  it('names a student who was not in the class that day', async () => {
    await expect(
      assertRecordable(db, alpha, [SEED.students.carol], '2026-09-20'),
    ).rejects.toThrow("Carol Student wasn't in Alpha on 20 Sept 2026.")
    await expect(
      assertRecordable(db, alpha, [SEED.students.carol], '2026-10-01'),
    ).resolves.toBeUndefined()
  })

  it('counts several missing students, and needs at least one', async () => {
    const beta = (await getProgressClass(SEED.classes.beta))!
    await expect(
      assertRecordable(
        db,
        beta,
        [SEED.students.alice, SEED.students.bob],
        '2026-10-03',
      ),
    ).rejects.toThrow("2 students weren't in Beta on 3 Oct 2026.")
    await expect(assertRecordable(db, beta, [], '2026-10-03')).rejects.toThrow(
      'Choose at least one student.',
    )
  })
})

describe('getStudentInClass', () => {
  it('finds a student who was in the class that year, and no one else', async () => {
    expect(
      (await getStudentInClass(alpha, SEED.students.carol))?.first_name,
    ).toBe('Carol')
    const beta = (await getProgressClass(SEED.classes.beta))!
    expect(await getStudentInClass(beta, SEED.students.alice)).toBeNull()
    expect(await getStudentInClass(beta, 'nonsense')).toBeNull()
  })
})

describe('getClassStudentsInYear', () => {
  it('lists everyone in the class that year, by name', async () => {
    expect(
      (await getClassStudentsInYear(alpha)).map((s) => s.first_name),
    ).toEqual(['Alice', 'Bob', 'Carol'])
  })
})
