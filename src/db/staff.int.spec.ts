import { eq } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { asDbError, DbError } from '@/lib/db-error'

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
import { academicYears, classes, pushSubscriptions, staff } from './schema'
import {
  createStaff,
  getAllStaff,
  getAllStaffWithClasses,
  getLeavers,
  getLeaversPastRetention,
  getStaffByEmail,
  getStaffById,
  getStaffWorkingBetween,
  getTeachers,
  markStaffLeaver,
  updateStaff,
} from './staff'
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
    const all = await getAllStaffWithClasses()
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
    const teachers = await getTeachers()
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
  it('creates and updates a member, start date included', async () => {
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
    })

    await updateStaff(created.id, {
      ...newMember({ email: 'int.staff@test.hshb.local' }),
      title: 'Dr',
      last_name: 'Staffer',
      role: 'admin',
      display_name: 'Dr S',
      started_on: '2024-10-01',
    })
    expect(await getStaffById(created.id)).toMatchObject({
      title: 'Dr',
      last_name: 'Staffer',
      role: 'admin',
      display_name: 'Dr S',
      started_on: '2024-10-01',
    })
  })

  it('rejects a duplicate email and an unknown role', async () => {
    const duplicate = await createStaff(
      newMember({ email: 'admin@test.hshb.local', role: 'admin' }),
    ).catch((e: unknown) => e)
    expect(asDbError(duplicate)?.code).toBe('23505')

    const badRole = await createStaff(
      newMember({ email: 'bad.role@test.hshb.local', role: 'janitor' }),
    ).catch((e: unknown) => e)
    expect(asDbError(badRole)?.code).toBe('23514')
  })

  it('refuses a start date after a day they were already signed in', async () => {
    const member = await createStaff(
      newMember({ email: 'int.early@test.hshb.local' }),
    )
    await signInStaff(member.id, '2024-09-02', '2024-09-02T08:00:00Z')

    await expect(
      updateStaff(member.id, {
        ...newMember({ email: 'int.early@test.hshb.local' }),
        started_on: '2024-09-03',
      }),
    ).rejects.toThrow(
      "The start date can't be after 2024-09-02, when they were signed in.",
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
    await expect(
      markStaffLeaver({
        id: starterId,
        leftOn: '2026-11-30',
        today: '2026-12-05',
        markedBy: SEED.staff.admin,
      }),
    ).rejects.toThrow(
      `The leaving date can't be before their start date, ${STARTS}.`,
    )
  })
})

describe('marking a leaver', () => {
  it('refuses an admin marking themselves, and changes nothing', async () => {
    await expect(
      markStaffLeaver({
        id: SEED.staff.admin,
        leftOn: TODAY,
        today: TODAY,
        markedBy: SEED.staff.admin,
      }),
    ).rejects.toThrow(
      "You can't mark yourself as a leaver. Ask another admin to do it.",
    )
    expect((await getStaffById(SEED.staff.admin))?.left_on).toBeNull()
  })

  it('refuses a leaving date after today', async () => {
    await expect(
      markStaffLeaver({
        id: SEED.staff.secretary,
        leftOn: '2026-12-01',
        today: TODAY,
        markedBy: SEED.staff.admin,
      }),
    ).rejects.toThrow(DbError)
    expect((await getStaffById(SEED.staff.secretary))?.left_on).toBeNull()
  })

  it('refuses an unknown staff member', async () => {
    await expect(
      markStaffLeaver({
        id: '00000000-0000-0000-0000-0000000000ff',
        leftOn: TODAY,
        today: TODAY,
        markedBy: SEED.staff.admin,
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

    await expect(
      markStaffLeaver({
        id: member.id,
        leftOn: '2026-11-24',
        today: TODAY,
        markedBy: SEED.staff.admin,
      }),
    ).rejects.toThrow(
      "The leaving date can't be before 2026-11-25, when they were signed in.",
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
    expect((await getAdminSubscriptions()).map((s) => s.staffId)).toContain(
      member.id,
    )

    await markStaffLeaver({
      id: member.id,
      leftOn: TODAY,
      today: TODAY,
      markedBy: SEED.staff.admin,
    })

    expect((await getAdminSubscriptions()).map((s) => s.staffId)).not.toContain(
      member.id,
    )
  })

  it('refuses a start date after their last working day', async () => {
    const member = await createStaff(
      newMember({ email: 'int.left.start@test.hshb.local' }),
    )
    await markStaffLeaver({
      id: member.id,
      leftOn: '2026-10-31',
      today: TODAY,
      markedBy: SEED.staff.admin,
    })

    await expect(
      updateStaff(member.id, {
        ...newMember({ email: 'int.left.start@test.hshb.local' }),
        started_on: '2026-11-01',
      }),
    ).rejects.toThrow("The start date can't be after the last working day.")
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
  let unassigned: Awaited<ReturnType<typeof markStaffLeaver>>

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
    unassigned = await markStaffLeaver({
      id: SARAH,
      leftOn: LEFT,
      today: TODAY,
      markedBy: SEED.staff.admin,
    })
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

  it('refuses to mark them again', async () => {
    await expect(
      markStaffLeaver({
        id: SARAH,
        leftOn: TODAY,
        today: TODAY,
        markedBy: SEED.staff.admin,
      }),
    ).rejects.toThrow('This staff member has already left.')
    expect((await getStaffById(SARAH))?.left_on).toBe(LEFT)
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
    const leaverError =
      'This teacher has left, so a class cannot be given to them.'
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
    const [nextYear] = await db
      .insert(academicYears)
      .values({
        code: '2027-28',
        startDate: '2027-09-01',
        endDate: '2028-08-31',
      })
      .returning({ id: academicYears.id })
    await expect(
      migrateClass({
        sourceClassId: SEED.classes.gamma,
        studentActions: {},
        newClass: {
          name: 'Gamma Next',
          year_group: 'Year 4',
          room_number: null,
          academic_year_id: nextYear.id,
          teacher_id: SARAH,
        },
      }),
    ).rejects.toThrow(leaverError)
    expect(await teacherOf(BETA)).toBeNull()
    // The failed migration changed nothing.
    expect((await getClassById(SEED.classes.gamma))?.active).toBe(true)
  })

  it('drops off current staff lists and teacher counts', async () => {
    expect((await getTeachers()).map((t) => t.id)).not.toContain(SARAH)
    expect((await getAllStaffWithClasses()).map((s) => s.id)).not.toContain(
      SARAH,
    )
    expect((await getStaffPayrollList()).map((s) => s.id)).not.toContain(SARAH)
    const stats = await getDashboardStats(
      { role: 'admin', staffId: SEED.staff.admin },
      TODAY,
    )
    expect(stats.teacherCount).toBe((await getTeachers()).length)
  })

  it('is still found with leavers included, by id and by email, and on the leavers list', async () => {
    expect((await getAllStaffWithClasses(true)).map((s) => s.id)).toContain(
      SARAH,
    )
    expect((await getAllStaff()).map((s) => s.id)).toContain(SARAH)
    expect((await getStaffByEmail('teacher2@test.hshb.local'))?.left_on).toBe(
      LEFT,
    )
    expect(await getLeavers()).toContainEqual({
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
    await markStaffLeaver({
      id: julyId,
      leftOn: '2020-07-17',
      today: TODAY,
      markedBy: SEED.staff.admin,
    })

    const leap = await createStaff(
      newMember({
        first_name: 'Lea',
        last_name: 'Leap',
        email: 'int.leap.leaver@test.hshb.local',
        started_on: '2015-09-01',
      }),
    )
    leapId = leap.id
    await markStaffLeaver({
      id: leapId,
      leftOn: '2024-02-29',
      today: TODAY,
      markedBy: SEED.staff.admin,
    })
  })

  it('lists a leaver once six years have passed since their last working day', async () => {
    expect(
      (await getLeaversPastRetention('2026-07-16')).map((l) => l.id),
    ).not.toContain(julyId)

    expect(await getLeaversPastRetention('2026-07-17')).toContainEqual({
      id: julyId,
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
    const leftOn = (await getLeavers()).map((l) => l.left_on)
    expect(leftOn).toEqual([...leftOn].sort().reverse())
  })
})

describe('the staff start date', () => {
  it("can't be after the last working day", async () => {
    const err = await db
      .insert(staff)
      .values({
        email: 'int.backwards@test.hshb.local',
        firstName: 'Back',
        lastName: 'Wards',
        role: 'teacher',
        startedOn: '2026-11-02',
        leftOn: '2026-11-01',
      })
      .catch((e: unknown) => e)
    expect(asDbError(err)?.constraint).toBe('staff_left_on_check')
  })
})
