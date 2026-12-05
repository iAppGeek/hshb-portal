import { eq } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { asDbError } from '@/lib/db-error'

import {
  getAttendanceByClassAndDate,
  getRegistersByDateRange,
  saveAttendance,
} from './attendance'
import {
  createClass,
  getClassById,
  getClassesByTeacher,
  migrateClass,
  updateClass,
} from './classes'
import { db } from './client'
import { getDashboardStats } from './dashboard'
import { createIncident, getIncidentById } from './incidents'
import { createLessonPlan, getLessonPlans } from './lesson-plans'
import { getAdminSubscriptions } from './push-subscriptions'
import {
  academicYears,
  classes,
  pushSubscriptions,
  staffEmployments,
} from './schema'
import {
  createStaff,
  getAllStaff,
  getAllStaffWithClasses,
  getLeavers,
  getLeaversPastRetention,
  getStaffByEmail,
  getStaffById,
  getStaffEmployedOn,
  getStaffWorkingBetween,
  getTeachers,
  updateStaff,
} from './staff'
import {
  addEmployment,
  deleteEmployment,
  getStaffEmployments,
  updateEmployment,
} from './staff-employment'
import {
  getStaffAttendanceByDateRange,
  signInStaff,
  signOutStaff,
} from './staff-attendance'
import { getStaffPayrollList } from './staff-payroll'
import { resetDatabase, SEED } from './test-db'

afterAll(resetDatabase)

const TODAY = '2026-11-30'

/** A new member with the fields the tests don't care about filled in. */
function newMember(
  overrides: Partial<Parameters<typeof createStaff>[0]> & { email: string },
): Parameters<typeof createStaff>[0] {
  return {
    title: 'Ms',
    first_name: 'Int',
    last_name: 'Staff',
    role: 'teacher',
    started_on: '2024-09-01',
    ...overrides,
  }
}

async function teacherOf(classId: string): Promise<string | null> {
  const [cls] = await db
    .select({ teacherId: classes.teacherId })
    .from(classes)
    .where(eq(classes.id, classId))
  return cls.teacherId
}

async function workingIds(from: string, to: string): Promise<string[]> {
  return (await getStaffWorkingBetween(from, to)).map((s) => s.id)
}

async function latestPeriod(
  staffId: string,
): Promise<Awaited<ReturnType<typeof getStaffEmployments>>[number]> {
  const periods = await getStaffEmployments(staffId)
  return periods[periods.length - 1]
}

/** Gives the member's latest period a last working day, as an admin. */
async function leave(
  staffId: string,
  leftOn: string,
  today: string = TODAY,
  actorId: string = SEED.staff.admin,
): Promise<Awaited<ReturnType<typeof updateEmployment>>> {
  const latest = await latestPeriod(staffId)
  return updateEmployment({
    employmentId: latest.id,
    startedOn: latest.started_on,
    leftOn,
    today,
    actorId,
  })
}

/** A year after the seed's current one (2026-27), for classes given in advance. */
let nextYearId: string
beforeAll(async () => {
  const [year] = await db
    .insert(academicYears)
    .values({ code: '2027-28', startDate: '2027-09-01', endDate: '2028-08-31' })
    .returning({ id: academicYears.id })
  nextYearId = year.id
})

describe('staff reads', () => {
  it('finds a member by email, case-insensitively, in the summary shape', async () => {
    expect(await getStaffByEmail('Teacher@Test.HSHB.local')).toStrictEqual({
      id: SEED.staff.teacher,
      email: 'teacher@test.hshb.local',
      title: 'Ms',
      first_name: 'Tom',
      last_name: 'Teacher',
      display_name: null,
      role: 'teacher',
      contact_number: '07700000002',
      personal_email: null,
      created_at: expect.any(String),
      left_on: null,
      started_on: '2020-09-01',
    })
    expect(await getStaffByEmail('nobody@test.hshb.local')).toBeNull()
  })

  it('finds a member by id, or null', async () => {
    expect((await getStaffById(SEED.staff.admin))?.first_name).toBe('Alice')
    expect(
      await getStaffById('00000000-0000-0000-0000-0000000000ff'),
    ).toBeNull()
    expect(await getStaffById('not-a-uuid')).toBeNull()
  })

  it('lists everyone by last name', async () => {
    const all = await getAllStaff()
    expect(all).toHaveLength(5)
    const lastNames = all.map((s) => s.last_name)
    expect(lastNames).toEqual([...lastNames].sort())
  })

  it('lists staff with the classes they teach', async () => {
    const all = await getAllStaffWithClasses(TODAY)
    const tom = all.find((s) => s.id === SEED.staff.teacher)
    expect(tom?.classes).toEqual([
      {
        id: SEED.classes.alpha,
        name: 'Alpha',
        room_number: 'R1',
        year_group: 'Year 1',
      },
    ])
    expect(all.find((s) => s.id === SEED.staff.admin)?.classes).toEqual([])
  })

  it('lists teaching staff only', async () => {
    const teachers = await getTeachers(TODAY)
    expect(teachers.map((t) => t.id).sort()).toEqual(
      [SEED.staff.teacher, SEED.staff.teacher2, SEED.staff.headteacher].sort(),
    )
    expect(Object.keys(teachers[0]).sort()).toEqual([
      'display_name',
      'first_name',
      'id',
      'last_name',
    ])
  })
})

describe('staff writes', () => {
  it('creates a member with a first employment period, and updates their details', async () => {
    const created = await createStaff(
      newMember({
        title: 'Mr',
        email: 'int.staff@test.hshb.local',
        role: 'secretary',
      }),
    )
    expect(created).toMatchObject({
      email: 'int.staff@test.hshb.local',
      role: 'secretary',
      display_name: null,
      started_on: '2024-09-01',
      left_on: null,
    })
    expect(await getStaffEmployments(created.id)).toEqual([
      { id: expect.any(String), started_on: '2024-09-01', left_on: null },
    ])

    const before = await updateStaff(created.id, {
      ...newMember({ email: 'int.staff@test.hshb.local' }),
      title: 'Dr',
      last_name: 'Staffer',
      role: 'admin',
      display_name: 'Dr S',
    })
    // The values the save replaced, for the audit log.
    expect(before).toMatchObject({
      title: 'Mr',
      last_name: 'Staff',
      role: 'secretary',
      display_name: null,
    })
    expect(await getStaffById(created.id)).toMatchObject({
      title: 'Dr',
      last_name: 'Staffer',
      role: 'admin',
      display_name: 'Dr S',
      started_on: '2024-09-01',
    })
  })

  it('refuses to update an unknown member', async () => {
    await expect(
      updateStaff(
        '00000000-0000-0000-0000-0000000000ff',
        newMember({ email: 'nobody.here@test.hshb.local' }),
      ),
    ).rejects.toThrow('Staff member not found')
  })

  it('rejects a duplicate email and an unknown role, creating no period', async () => {
    const duplicate = await createStaff(
      newMember({ email: 'admin@test.hshb.local', role: 'admin' }),
    ).catch((e: unknown) => e)
    expect(asDbError(duplicate)?.code).toBe('23505')

    const badRole = await createStaff(
      newMember({ email: 'bad.role@test.hshb.local', role: 'janitor' }),
    ).catch((e: unknown) => e)
    expect(asDbError(badRole)?.code).toBe('23514')
    expect(await getStaffByEmail('bad.role@test.hshb.local')).toBeNull()
  })

  it('refuses moving a start date past a day they were already signed in', async () => {
    const member = await createStaff(
      newMember({ email: 'int.early@test.hshb.local' }),
    )
    await signInStaff(member.id, '2024-09-02', '2024-09-02T08:00:00Z')
    const period = await latestPeriod(member.id)

    await expect(
      updateEmployment({
        employmentId: period.id,
        startedOn: '2024-09-03',
        leftOn: null,
        today: TODAY,
        actorId: SEED.staff.admin,
      }),
    ).rejects.toThrow(
      'They were signed in on 2024-09-02, which would fall outside their employment.',
    )
    expect((await getStaffById(member.id))?.started_on).toBe('2024-09-01')
  })
})

describe('a new starter', () => {
  const STARTS = '2026-12-01'
  let starterId: string

  beforeAll(async () => {
    const starter = await createStaff(
      newMember({
        first_name: 'Nina',
        last_name: 'New',
        email: 'int.starter@test.hshb.local',
        started_on: STARTS,
      }),
    )
    starterId = starter.id
  })

  it('is left off staff lists and reports for days before they start', async () => {
    expect(await workingIds(TODAY, TODAY)).not.toContain(starterId)
    expect(await workingIds('2026-11-01', '2026-11-30')).not.toContain(
      starterId,
    )
    expect(await workingIds(STARTS, STARTS)).toContain(starterId)
    // A period they started part-way through includes them.
    expect(await workingIds('2026-11-15', '2026-12-15')).toContain(starterId)
  })

  it("can't be signed in before their first day, but can from it", async () => {
    await expect(
      signInStaff(starterId, TODAY, `${TODAY}T08:00:00Z`),
    ).rejects.toThrow(`This staff member's first working day is ${STARTS}.`)

    const row = await signInStaff(starterId, STARTS, `${STARTS}T08:00:00Z`)
    expect(row.date).toBe(STARTS)
  })

  it('can be given a class ahead of their first day', async () => {
    const cls = await createClass({
      name: 'Starter Class',
      year_group: 'Year 4',
      academic_year_id: SEED.years.current,
      teacher_id: starterId,
    })
    expect(cls.teacher_id).toBe(starterId)
  })

  it("can't leave before they started", async () => {
    await expect(leave(starterId, '2026-11-30', '2026-12-05')).rejects.toThrow(
      "The last working day can't be before the start date.",
    )
  })
})

describe('setting a leaving date', () => {
  it('refuses an admin changing their own dates, and changes nothing', async () => {
    await expect(
      leave(SEED.staff.admin, TODAY, TODAY, SEED.staff.admin),
    ).rejects.toThrow(
      "You can't change your own employment dates. Ask another admin to do it.",
    )
    await expect(
      addEmployment({
        staffId: SEED.staff.admin,
        startedOn: '2027-01-04',
        actorId: SEED.staff.admin,
      }),
    ).rejects.toThrow("You can't change your own employment dates.")
    expect((await getStaffById(SEED.staff.admin))?.left_on).toBeNull()
  })

  it('refuses an unknown period or member', async () => {
    await expect(
      updateEmployment({
        employmentId: '00000000-0000-0000-0000-0000000000ff',
        startedOn: '2024-09-01',
        leftOn: TODAY,
        today: TODAY,
        actorId: SEED.staff.admin,
      }),
    ).rejects.toThrow('Employment period not found')
    await expect(
      addEmployment({
        staffId: '00000000-0000-0000-0000-0000000000ff',
        startedOn: '2027-01-04',
        actorId: SEED.staff.admin,
      }),
    ).rejects.toThrow('Staff member not found')
  })

  it('refuses a leaving date before a day they were signed in, and changes nothing', async () => {
    const member = await createStaff(
      newMember({ email: 'int.signed@test.hshb.local' }),
    )
    const [cls] = await db
      .insert(classes)
      .values({
        name: 'Signed Class',
        yearGroup: 'Year 5',
        teacherId: member.id,
        academicYearId: SEED.years.current,
      })
      .returning({ id: classes.id })
    await signInStaff(member.id, '2026-11-25', '2026-11-25T08:00:00Z')

    await expect(leave(member.id, '2026-11-24')).rejects.toThrow(
      'They were signed in on 2026-11-25, which would fall outside their employment.',
    )
    expect((await getStaffById(member.id))?.left_on).toBeNull()
    expect(await teacherOf(cls.id)).toBe(member.id)
  })

  it('stops an admin who has left getting admin notifications', async () => {
    const member = await createStaff(
      newMember({ email: 'int.admin.leaver@test.hshb.local', role: 'admin' }),
    )
    await db.insert(pushSubscriptions).values({
      staffId: member.id,
      endpoint: 'https://push.test/admin-leaver',
      p256dh: 'p256dh',
      auth: 'auth',
    })
    expect(
      (await getAdminSubscriptions(TODAY)).map((s) => s.staffId),
    ).toContain(member.id)

    await leave(member.id, '2026-11-27')

    expect(
      (await getAdminSubscriptions(TODAY)).map((s) => s.staffId),
    ).not.toContain(member.id)
  })

  it('refuses a start date after the last working day', async () => {
    const member = await createStaff(
      newMember({ email: 'int.left.start@test.hshb.local' }),
    )
    const period = await latestPeriod(member.id)
    await expect(
      updateEmployment({
        employmentId: period.id,
        startedOn: '2026-11-01',
        leftOn: '2026-10-31',
        today: TODAY,
        actorId: SEED.staff.admin,
      }),
    ).rejects.toThrow("The last working day can't be before the start date.")
  })
})

/**
 * Sarah teaches Beta (Carol's class) this year and taught a class last year.
 * She takes registers, writes a lesson plan and records an incident, then
 * leaves mid-year; Tom takes Beta over.
 */
describe('a teacher leaving mid-year', () => {
  const SARAH = SEED.staff.teacher2
  const TOM = SEED.staff.teacher
  const BETA = SEED.classes.beta
  const CAROL = SEED.students.carol
  const TAUGHT = '2026-11-02'
  const LEFT = '2026-11-20'
  let priorClassId: string
  let lessonPlanId: string
  let incidentId: string
  let unassigned: Awaited<ReturnType<typeof leave>>['unassigned']

  function betaMark(
    date: string,
    status: 'present' | 'absent' | 'late',
    by: string,
  ): Parameters<typeof saveAttendance>[0][number] {
    return {
      class_id: BETA,
      student_id: CAROL,
      date,
      status,
      notes: null,
      recorded_by: by,
    }
  }

  beforeAll(async () => {
    const [prior] = await db
      .insert(classes)
      .values({
        name: 'Beta 2025',
        yearGroup: 'Year 1',
        teacherId: SARAH,
        academicYearId: SEED.years.prior,
        active: false,
      })
      .returning({ id: classes.id })
    priorClassId = prior.id

    await signInStaff(SARAH, TAUGHT, `${TAUGHT}T08:00:00Z`)
    await saveAttendance([betaMark(TAUGHT, 'present', SARAH)], {
      classId: BETA,
      date: TAUGHT,
      notes: 'Sarah took this one',
      updatedBy: SARAH,
    })
    lessonPlanId = (
      await createLessonPlan({
        class_id: BETA,
        lesson_date: TAUGHT,
        description: 'Fractions',
        created_by: SARAH,
      })
    ).id
    incidentId = (
      await createIncident({
        type: 'medical',
        student_id: CAROL,
        title: 'Grazed knee',
        description: 'Cleaned and plastered.',
        incident_date: TAUGHT,
        created_by: SARAH,
      })
    ).id
    unassigned = (await leave(SARAH, LEFT)).unassigned
  })

  it('records the last working day', async () => {
    expect((await getStaffById(SARAH))?.left_on).toBe(LEFT)
  })

  it("takes them off this year's class, which shows no teacher until reassigned", async () => {
    expect(unassigned).toEqual([{ id: BETA, name: 'Beta' }])
    expect(await teacherOf(BETA)).toBeNull()
    expect(await getClassesByTeacher(SARAH)).toEqual([])
  })

  it("keeps them as teacher of last year's class, so history says who taught it", async () => {
    expect(await teacherOf(priorClassId)).toBe(SARAH)
    expect((await getClassById(priorClassId))?.teacher).toMatchObject({
      first_name: 'Sarah',
      last_name: 'Teacher',
    })
  })

  it("refuses a return that doesn't start after their last working day", async () => {
    await expect(
      addEmployment({
        staffId: SARAH,
        startedOn: LEFT,
        actorId: SEED.staff.admin,
      }),
    ).rejects.toThrow(
      `The return date must be after their last working day, ${LEFT}.`,
    )
    expect(await getStaffEmployments(SARAH)).toHaveLength(1)
  })

  it('keeps the registers they took, with the marks and who recorded them', async () => {
    const marks = await getAttendanceByClassAndDate(BETA, TAUGHT)
    expect(marks).toEqual([
      expect.objectContaining({
        student_id: CAROL,
        status: 'present',
        recorded_by: SARAH,
      }),
    ])
  })

  it('keeps their lesson plans and incidents, still showing their name', async () => {
    const plans = await getLessonPlans({ classId: BETA })
    expect(plans.find((p) => p.id === lessonPlanId)?.creator).toMatchObject({
      first_name: 'Sarah',
      last_name: 'Teacher',
    })
    expect((await getIncidentById(incidentId))?.creator).toMatchObject({
      first_name: 'Sarah',
      last_name: 'Teacher',
    })
  })

  it('keeps their staff attendance, and lists them for days up to and including their last', async () => {
    const rows = await getStaffAttendanceByDateRange(TAUGHT, TAUGHT)
    expect(rows.map((r) => r.staff_id)).toContain(SARAH)

    expect(await workingIds(TAUGHT, TAUGHT)).toContain(SARAH)
    expect(await workingIds(LEFT, LEFT)).toContain(SARAH)
    expect(await workingIds('2026-11-21', '2026-11-21')).not.toContain(SARAH)
    // A period they worked part of still includes them.
    expect(await workingIds('2026-11-01', '2026-11-30')).toContain(SARAH)
    expect(await workingIds('2026-12-01', '2026-12-31')).not.toContain(SARAH)
  })

  it('lets their attendance be corrected up to their last day, but nothing recorded after it', async () => {
    const out = await signOutStaff(SARAH, TAUGHT, `${TAUGHT}T16:00:00Z`)
    expect(out?.signed_out_at).toBeTruthy()
    await expect(
      signInStaff(SARAH, LEFT, `${LEFT}T08:00:00Z`),
    ).resolves.toMatchObject({ date: LEFT })

    const after = `This staff member left on ${LEFT}, so nothing can be recorded for them after that.`
    await expect(
      signInStaff(SARAH, '2026-11-21', '2026-11-21T08:00:00Z'),
    ).rejects.toThrow(after)
    await expect(
      signOutStaff(SARAH, '2026-11-21', '2026-11-21T16:00:00Z'),
    ).rejects.toThrow(after)
  })

  it('cannot be given a class', async () => {
    const leaverError = `This teacher left on ${LEFT}, so a class cannot be given to them. Choose a current teacher.`
    await expect(
      createClass({
        name: 'Never',
        year_group: 'Year 6',
        academic_year_id: SEED.years.current,
        teacher_id: SARAH,
      }),
    ).rejects.toThrow(leaverError)
    await expect(updateClass(BETA, { teacher_id: SARAH })).rejects.toThrow(
      leaverError,
    )
    await expect(
      migrateClass({
        sourceClassId: SEED.classes.gamma,
        studentActions: {},
        newClass: {
          name: 'Gamma Next',
          year_group: 'Year 4',
          room_number: null,
          academic_year_id: nextYearId,
          teacher_id: SARAH,
        },
      }),
    ).rejects.toThrow(leaverError)
    expect(await teacherOf(BETA)).toBeNull()
    // The failed migration changed nothing.
    expect((await getClassById(SEED.classes.gamma))?.active).toBe(true)
  })

  it("won't save a class still showing them as teacher until it has a current one", async () => {
    // As after a notice period ends: the class kept them until their last day.
    await db
      .update(classes)
      .set({ teacherId: SARAH })
      .where(eq(classes.id, BETA))
    try {
      await expect(
        updateClass(BETA, { room_number: '12', teacher_id: SARAH }),
      ).rejects.toThrow('so a class cannot be given to them')
      expect(await teacherOf(BETA)).toBe(SARAH)
    } finally {
      await db
        .update(classes)
        .set({ teacherId: null })
        .where(eq(classes.id, BETA))
    }
  })

  it('drops off current staff lists and teacher counts', async () => {
    expect((await getTeachers(TODAY)).map((t) => t.id)).not.toContain(SARAH)
    expect(
      (await getAllStaffWithClasses(TODAY)).map((s) => s.id),
    ).not.toContain(SARAH)
    expect((await getStaffPayrollList(TODAY)).map((s) => s.id)).not.toContain(
      SARAH,
    )
    const stats = await getDashboardStats(
      { role: 'admin', staffId: SEED.staff.admin },
      TODAY,
    )
    expect(stats.teacherCount).toBe((await getTeachers(TODAY)).length)
  })

  it('is still found with leavers included, by id and by email, and on the leavers list', async () => {
    expect(
      (await getAllStaffWithClasses(TODAY, true)).map((s) => s.id),
    ).toContain(SARAH)
    expect((await getAllStaff()).map((s) => s.id)).toContain(SARAH)
    expect((await getStaffByEmail('teacher2@test.hshb.local'))?.left_on).toBe(
      LEFT,
    )
    expect(await getLeavers(TODAY)).toContainEqual({
      id: SARAH,
      title: 'Ms',
      first_name: 'Sarah',
      last_name: 'Teacher',
      role: 'teacher',
      left_on: LEFT,
    })
  })

  describe('once Tom takes the class over', () => {
    beforeAll(async () => {
      await updateClass(BETA, { teacher_id: TOM })
    })

    it('gives Tom the class with its whole history', async () => {
      expect((await getClassesByTeacher(TOM)).map((c) => c.id)).toContain(BETA)
      expect(await getAttendanceByClassAndDate(BETA, TAUGHT)).toHaveLength(1)
    })

    it('lets Tom take registers today and in future, and correct a past one Sarah took', async () => {
      await saveAttendance([betaMark(TODAY, 'late', TOM)], {
        classId: BETA,
        date: TODAY,
        notes: undefined,
        updatedBy: TOM,
      })
      await saveAttendance([betaMark('2026-12-07', 'present', TOM)], {
        classId: BETA,
        date: '2026-12-07',
        notes: undefined,
        updatedBy: TOM,
      })
      await saveAttendance([betaMark(TAUGHT, 'absent', TOM)], {
        classId: BETA,
        date: TAUGHT,
        notes: undefined,
        updatedBy: TOM,
      })

      const registers = await getRegistersByDateRange(
        '2026-11-01',
        '2026-12-31',
      )
      expect(
        registers
          .filter((r) => r.classId === BETA)
          .map((r) => r.date)
          .sort(),
      ).toEqual([TAUGHT, TODAY, '2026-12-07'])
      expect(await getAttendanceByClassAndDate(BETA, TAUGHT)).toEqual([
        expect.objectContaining({ status: 'absent', recorded_by: TOM }),
      ])
      expect(await getAttendanceByClassAndDate(BETA, TODAY)).toEqual([
        expect.objectContaining({ status: 'late' }),
      ])
    })
  })
})

describe('leaver retention', () => {
  let julyId: string
  let leapId: string

  beforeAll(async () => {
    const july = await createStaff(
      newMember({
        first_name: 'Ollie',
        last_name: 'Old',
        email: 'int.old.leaver@test.hshb.local',
        started_on: '2015-09-01',
      }),
    )
    julyId = july.id
    await leave(julyId, '2020-07-17')

    const leap = await createStaff(
      newMember({
        first_name: 'Lea',
        last_name: 'Leap',
        email: 'int.leap.leaver@test.hshb.local',
        started_on: '2015-09-01',
      }),
    )
    leapId = leap.id
    await leave(leapId, '2024-02-29')
  })

  it('lists a leaver once six years have passed since their last working day', async () => {
    expect(
      (await getLeaversPastRetention('2026-07-16')).map((l) => l.id),
    ).not.toContain(julyId)

    expect(await getLeaversPastRetention('2026-07-17')).toContainEqual({
      id: julyId,
      role: 'teacher',
      title: 'Ms',
      first_name: 'Ollie',
      last_name: 'Old',
      left_on: '2020-07-17',
    })
  })

  it('keeps a 29 February leaver until 1 March, as the leavers list says', async () => {
    expect(
      (await getLeaversPastRetention('2030-02-28')).map((l) => l.id),
    ).not.toContain(leapId)
    expect(
      (await getLeaversPastRetention('2030-03-01')).map((l) => l.id),
    ).toContain(leapId)
  })

  it('never lists current staff or recent leavers', async () => {
    const ids = (await getLeaversPastRetention(TODAY)).map((l) => l.id)
    expect(ids).toEqual([julyId])
  })

  it('lists leavers most recent first', async () => {
    const leftOn = (await getLeavers(TODAY)).map((l) => l.left_on)
    expect(leftOn).toEqual([...leftOn].sort().reverse())
  })
})

describe('employment periods in the database', () => {
  it("can't end before they start", async () => {
    const err = await db
      .insert(staffEmployments)
      .values({
        staffId: SEED.staff.secretary,
        startedOn: '2030-11-02',
        leftOn: '2030-11-01',
      })
      .catch((e: unknown) => e)
    expect(asDbError(err)?.constraint).toBe('staff_employments_left_on_check')
  })

  it('allow only one open period per member', async () => {
    const err = await db
      .insert(staffEmployments)
      .values({ staffId: SEED.staff.secretary, startedOn: '2030-01-01' })
      .catch((e: unknown) => e)
    expect(asDbError(err)?.constraint).toBe('staff_employments_one_open_key')
  })
})

/**
 * Bea taught a class all last year (2025-26, which ended 31 August) and has
 * one this year. Her leaving date is only recorded in November, back-dated to
 * 20 August: before last year ended.
 */
describe('a leaving date recorded after a past year has ended', () => {
  let beaId: string
  let lastYearClass: string
  let thisYearClass: string
  let unassigned: Awaited<ReturnType<typeof leave>>['unassigned']

  beforeAll(async () => {
    beaId = (await createStaff(newMember({ email: 'int.bea@test.hshb.local' })))
      .id
    ;[{ id: lastYearClass }, { id: thisYearClass }] = await db
      .insert(classes)
      .values([
        {
          name: 'Bea 2025',
          yearGroup: 'Year 2',
          teacherId: beaId,
          academicYearId: SEED.years.prior,
          active: false,
        },
        {
          name: 'Bea 2026',
          yearGroup: 'Year 3',
          teacherId: beaId,
          academicYearId: SEED.years.current,
        },
      ])
      .returning({ id: classes.id })
    unassigned = (await leave(beaId, '2026-08-20')).unassigned
  })

  it("keeps her as teacher of the finished year's class, which can't be edited any more", async () => {
    expect(await teacherOf(lastYearClass)).toBe(beaId)
  })

  it("takes her off this year's class so it can be given to someone else", async () => {
    expect(await teacherOf(thisYearClass)).toBeNull()
    expect(unassigned).toEqual([{ id: thisYearClass, name: 'Bea 2026' }])
  })
})

/**
 * Nora gives notice in November that her last day is 20 July 2027, near the
 * end of this academic year. She already has a class for next year.
 */
describe('a leaving date set in advance', () => {
  const LAST_DAY = '2027-07-20'
  let noraId: string
  let thisYearClass: string
  let nextYearClass: string
  let unassigned: Awaited<ReturnType<typeof leave>>['unassigned']

  beforeAll(async () => {
    noraId = (
      await createStaff(newMember({ email: 'int.nora@test.hshb.local' }))
    ).id
    ;[{ id: thisYearClass }, { id: nextYearClass }] = await db
      .insert(classes)
      .values([
        {
          name: 'Nora 2026',
          yearGroup: 'Year 4',
          teacherId: noraId,
          academicYearId: SEED.years.current,
        },
        {
          name: 'Nora 2027',
          yearGroup: 'Year 5',
          teacherId: noraId,
          academicYearId: nextYearId,
        },
      ])
      .returning({ id: classes.id })
    unassigned = (await leave(noraId, LAST_DAY)).unassigned
  })

  it("keeps this year's class until she goes, and takes her off next year's", async () => {
    expect(await teacherOf(thisYearClass)).toBe(noraId)
    expect(await teacherOf(nextYearClass)).toBeNull()
    expect(unassigned).toEqual([{ id: nextYearClass, name: 'Nora 2027' }])
  })

  it('leaves her current staff, in lists and HR compliance, until her last day', async () => {
    expect((await getStaffById(noraId))?.left_on).toBe(LAST_DAY)
    expect((await getTeachers(TODAY)).map((t) => t.id)).toContain(noraId)
    expect((await getStaffPayrollList(TODAY)).map((s) => s.id)).toContain(
      noraId,
    )
    expect((await getLeavers(TODAY)).map((l) => l.id)).not.toContain(noraId)
    expect((await getLeavers(LAST_DAY)).map((l) => l.id)).not.toContain(noraId)
  })

  it('makes her a leaver from the day after it', async () => {
    const after = '2027-07-21'
    expect((await getTeachers(after)).map((t) => t.id)).not.toContain(noraId)
    expect((await getStaffPayrollList(after)).map((s) => s.id)).not.toContain(
      noraId,
    )
    expect((await getLeavers(after)).map((l) => l.id)).toContain(noraId)
    expect(
      (await getAllStaffWithClasses(after)).map((s) => s.id),
    ).not.toContain(noraId)
  })

  it('lets her be signed in up to her last day, not after', async () => {
    await expect(
      signInStaff(noraId, TODAY, `${TODAY}T08:00:00Z`),
    ).resolves.toMatchObject({ date: TODAY })
    await expect(
      signInStaff(noraId, LAST_DAY, `${LAST_DAY}T08:00:00Z`),
    ).resolves.toMatchObject({ date: LAST_DAY })
    await expect(
      signInStaff(noraId, '2027-07-21', '2027-07-21T08:00:00Z'),
    ).rejects.toThrow(
      `This staff member left on ${LAST_DAY}, so nothing can be recorded for them after that.`,
    )
  })

  it("can be given a class this year, but not in a year starting after she's gone", async () => {
    await expect(
      createClass({
        name: 'Nora Extra',
        year_group: 'Year 4',
        academic_year_id: SEED.years.current,
        teacher_id: noraId,
      }),
    ).resolves.toMatchObject({ teacher_id: noraId })
    await expect(
      createClass({
        name: 'Nora Never',
        year_group: 'Year 5',
        academic_year_id: nextYearId,
        teacher_id: noraId,
      }),
    ).rejects.toThrow(
      `This teacher's last working day is ${LAST_DAY}, before this academic year starts, so a class in it cannot be given to them.`,
    )
    await expect(
      updateClass(nextYearClass, { teacher_id: noraId }),
    ).rejects.toThrow('before this academic year starts')
  })

  it("can't be moved before a day she was signed in", async () => {
    await expect(leave(noraId, '2026-11-29')).rejects.toThrow(
      'They were signed in on 2026-11-30, which would fall outside their employment.',
    )
  })

  it('can be withdrawn, leaving her classes as they are', async () => {
    const period = await latestPeriod(noraId)
    const change = await updateEmployment({
      employmentId: period.id,
      startedOn: period.started_on,
      leftOn: null,
      today: TODAY,
      actorId: SEED.staff.admin,
    })
    expect(change).toMatchObject({
      before: { left_on: LAST_DAY },
      after: { left_on: null },
      unassigned: [],
      leavingDate: null,
    })
    expect((await getStaffById(noraId))?.left_on).toBeNull()
    expect(await teacherOf(thisYearClass)).toBe(noraId)
  })
})

/**
 * Rita teaches until 30 September, is away in October and comes back on
 * 2 November.
 */
describe('a teacher who leaves and comes back', () => {
  const LEFT = '2026-09-30'
  const BACK = '2026-11-02'
  const AWAY = '2026-10-15'
  let ritaId: string
  let returnId: string

  beforeAll(async () => {
    ritaId = (
      await createStaff(newMember({ email: 'int.rita@test.hshb.local' }))
    ).id
    await signInStaff(ritaId, '2026-09-07', '2026-09-07T08:00:00Z')
    await leave(ritaId, LEFT)
    returnId = (
      await addEmployment({
        staffId: ritaId,
        startedOn: BACK,
        actorId: SEED.staff.admin,
      })
    ).employmentId
  })

  it('keeps both periods, and shows the current one', async () => {
    expect(await getStaffEmployments(ritaId)).toEqual([
      { id: expect.any(String), started_on: '2024-09-01', left_on: LEFT },
      { id: returnId, started_on: BACK, left_on: null },
    ])
    expect(await getStaffById(ritaId)).toMatchObject({
      started_on: BACK,
      left_on: null,
    })
  })

  it('is left off sign-in sheets and reports while away, and back on from her return', async () => {
    expect(await workingIds(AWAY, AWAY)).not.toContain(ritaId)
    expect(await workingIds(LEFT, LEFT)).toContain(ritaId)
    expect(await workingIds(BACK, BACK)).toContain(ritaId)

    const term = await getStaffWorkingBetween('2026-09-01', '2026-11-30')
    expect(term.find((s) => s.id === ritaId)?.employments).toEqual([
      { started_on: '2024-09-01', left_on: LEFT },
      { started_on: BACK, left_on: null },
    ])
  })

  it("can't be signed in while away", async () => {
    await expect(
      signInStaff(ritaId, AWAY, `${AWAY}T08:00:00Z`),
    ).rejects.toThrow(
      `This staff member wasn't working here on ${AWAY}: it falls between their employment periods.`,
    )
    await expect(
      signInStaff(ritaId, BACK, `${BACK}T08:00:00Z`),
    ).resolves.toMatchObject({ date: BACK })
  })

  it('is current staff again: not a leaver, and can be given a class', async () => {
    expect((await getTeachers(TODAY)).map((t) => t.id)).toContain(ritaId)
    expect((await getLeavers(TODAY)).map((l) => l.id)).not.toContain(ritaId)
    expect(
      (await getLeaversPastRetention('2040-01-01')).map((l) => l.id),
    ).not.toContain(ritaId)
    await expect(
      createClass({
        name: 'Rita Returns',
        year_group: 'Year 6',
        academic_year_id: SEED.years.current,
        teacher_id: ritaId,
      }),
    ).resolves.toMatchObject({ teacher_id: ritaId })
  })

  it("refuses a second return while she's employed, and periods that overlap or leave an earlier one open", async () => {
    await expect(
      addEmployment({
        staffId: ritaId,
        startedOn: '2027-01-04',
        actorId: SEED.staff.admin,
      }),
    ).rejects.toThrow(
      'They are still employed. Give them a last working day before adding a return.',
    )

    const [first] = await getStaffEmployments(ritaId)
    await expect(
      updateEmployment({
        employmentId: first.id,
        startedOn: first.started_on,
        leftOn: '2026-11-05',
        today: TODAY,
        actorId: SEED.staff.admin,
      }),
    ).rejects.toThrow(
      "Employment periods can't overlap: one ends on 2026-11-05 and the next starts on 2026-11-02.",
    )
    await expect(
      updateEmployment({
        employmentId: first.id,
        startedOn: first.started_on,
        leftOn: null,
        today: TODAY,
        actorId: SEED.staff.admin,
      }),
    ).rejects.toThrow('Only the latest employment can be open')
    expect((await getStaffEmployments(ritaId))[0].left_on).toBe(LEFT)
  })

  it("won't remove a period with a day she was signed in", async () => {
    await expect(
      deleteEmployment({
        employmentId: returnId,
        today: TODAY,
        actorId: SEED.staff.admin,
      }),
    ).rejects.toThrow(
      `They were signed in on ${BACK}, which would fall outside their employment.`,
    )
    expect(await getStaffEmployments(ritaId)).toHaveLength(2)
  })
})

/** Dee's return is entered by mistake, then removed. */
describe('removing a return entered by mistake', () => {
  let deeId: string
  let classId: string
  let change: Awaited<ReturnType<typeof deleteEmployment>>

  beforeAll(async () => {
    deeId = (await createStaff(newMember({ email: 'int.dee@test.hshb.local' })))
      .id
    await leave(deeId, '2026-10-31')
    const { employmentId } = await addEmployment({
      staffId: deeId,
      startedOn: '2027-01-04',
      actorId: SEED.staff.admin,
    })
    classId = (
      await createClass({
        name: 'Dee Class',
        year_group: 'Year 1',
        academic_year_id: SEED.years.current,
        teacher_id: deeId,
      })
    ).id
    change = await deleteEmployment({
      employmentId,
      today: TODAY,
      actorId: SEED.staff.admin,
    })
  })

  it('makes her a leaver again, taking her off the class given in the meantime', async () => {
    expect(await getStaffById(deeId)).toMatchObject({ left_on: '2026-10-31' })
    expect((await getLeavers(TODAY)).map((l) => l.id)).toContain(deeId)
    expect(await teacherOf(classId)).toBeNull()
    expect(change).toMatchObject({
      before: { started_on: '2027-01-04', left_on: null },
      after: null,
      unassigned: [{ id: classId, name: 'Dee Class' }],
      leavingDate: '2026-10-31',
    })
  })

  it("won't remove her only remaining period", async () => {
    const [only] = await getStaffEmployments(deeId)
    await expect(
      deleteEmployment({
        employmentId: only.id,
        today: TODAY,
        actorId: SEED.staff.admin,
      }),
    ).rejects.toThrow(
      "A staff member's only employment period can't be removed.",
    )
  })
})

/**
 * Who may use the portal on a day: one of their periods must cover it. Sign-in,
 * the session recheck and every write go through getStaffEmployedOn.
 */
describe('access to the portal', () => {
  const LEFT = '2026-09-30'
  const AWAY = '2026-10-15'
  const BACK = '2026-12-07'
  let returnerId: string
  let starterId: string

  beforeAll(async () => {
    returnerId = (
      await createStaff(
        newMember({ email: 'int.away@test.hshb.local', role: 'admin' }),
      )
    ).id
    await leave(returnerId, LEFT, AWAY)
    // The return is booked before it happens.
    await addEmployment({
      staffId: returnerId,
      startedOn: BACK,
      actorId: SEED.staff.admin,
    })
    await db.insert(pushSubscriptions).values({
      staffId: returnerId,
      endpoint: 'https://push.test/admin-away',
      p256dh: 'p256dh',
      auth: 'auth',
    })
    starterId = (
      await createStaff(
        newMember({
          email: 'int.starter2@test.hshb.local',
          started_on: '2027-01-04',
        }),
      )
    ).id
  })

  it('is given to current staff, found by id or by email in any case', async () => {
    await expect(
      getStaffEmployedOn({ id: SEED.staff.teacher }, TODAY),
    ).resolves.toMatchObject({ id: SEED.staff.teacher, role: 'teacher' })
    await expect(
      getStaffEmployedOn({ email: 'TEACHER@test.hshb.local' }, TODAY),
    ).resolves.toMatchObject({ id: SEED.staff.teacher })
  })

  it('is refused to an unknown member or a malformed id', async () => {
    await expect(
      getStaffEmployedOn({ email: 'nobody@test.hshb.local' }, TODAY),
    ).resolves.toBeNull()
    await expect(
      getStaffEmployedOn({ id: 'not-a-uuid' }, TODAY),
    ).resolves.toBeNull()
  })

  it('runs to the last working day and stops after it', async () => {
    await expect(
      getStaffEmployedOn({ id: returnerId }, LEFT),
    ).resolves.not.toBeNull()
    await expect(
      getStaffEmployedOn({ id: returnerId }, '2026-10-01'),
    ).resolves.toBeNull()
  })

  it('is refused while away with a return booked, and given back from the return date', async () => {
    await expect(
      getStaffEmployedOn({ id: returnerId }, AWAY),
    ).resolves.toBeNull()
    await expect(
      getStaffEmployedOn({ id: returnerId }, BACK),
    ).resolves.toMatchObject({ id: returnerId, started_on: BACK })
  })

  it('keeps someone away current staff, so they can be given classes ahead of their return', async () => {
    expect((await getLeavers(AWAY)).map((l) => l.id)).not.toContain(returnerId)
    expect((await getAllStaffWithClasses(AWAY)).map((s) => s.id)).toContain(
      returnerId,
    )
  })

  it('sends no admin notifications while away, and does again from the return', async () => {
    expect(
      (await getAdminSubscriptions(AWAY)).map((s) => s.staffId),
    ).not.toContain(returnerId)
    expect((await getAdminSubscriptions(BACK)).map((s) => s.staffId)).toContain(
      returnerId,
    )
  })

  it('is refused to a new starter before their first day, though they are listed', async () => {
    await expect(
      getStaffEmployedOn({ id: starterId }, TODAY),
    ).resolves.toBeNull()
    await expect(
      getStaffEmployedOn({ id: starterId }, '2027-01-04'),
    ).resolves.not.toBeNull()
    expect((await getTeachers(TODAY)).map((t) => t.id)).toContain(starterId)
  })

  it('lists staff with classes with the same latest-period dates as other reads', async () => {
    const listed = (await getAllStaffWithClasses(AWAY)).find(
      (s) => s.id === returnerId,
    )
    expect(listed).toMatchObject({ started_on: BACK, left_on: null })
    expect(listed?.classes).toEqual([])
  })
})
