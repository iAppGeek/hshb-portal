import { eq, inArray } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { asDbError, DbError } from '@/lib/db-error'

import { db } from './client'
import { getDashboardStats } from './dashboard'
import { getAdminSubscriptions } from './push-subscriptions'
import { classes, pushSubscriptions, staff } from './schema'
import {
  createStaff,
  getAllStaff,
  getAllStaffWithClasses,
  getLeaversPastRetention,
  getStaffByEmail,
  getStaffById,
  getTeachers,
  markStaffLeaver,
  updateStaff,
} from './staff'
import { getStaffPayrollList } from './staff-payroll'
import { SEED } from './test-db'

const NEW_EMAIL = 'int.staff@test.hshb.local'
const LEAVER_EMAIL = 'int.leaver@test.hshb.local'
const OLD_LEAVER_EMAIL = 'int.old.leaver@test.hshb.local'

afterAll(async () => {
  await db
    .delete(staff)
    .where(inArray(staff.email, [NEW_EMAIL, LEAVER_EMAIL, OLD_LEAVER_EMAIL]))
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
  it('creates and updates a member', async () => {
    const created = await createStaff({
      title: 'Mr',
      first_name: 'Int',
      last_name: 'Staff',
      email: NEW_EMAIL,
      role: 'secretary',
    })
    expect(created).toMatchObject({
      email: NEW_EMAIL,
      role: 'secretary',
      display_name: null,
    })

    await updateStaff(created.id, {
      title: 'Dr',
      first_name: 'Int',
      last_name: 'Staffer',
      email: NEW_EMAIL,
      role: 'admin',
      display_name: 'Dr S',
    })
    expect(await getStaffById(created.id)).toMatchObject({
      title: 'Dr',
      last_name: 'Staffer',
      role: 'admin',
      display_name: 'Dr S',
    })
  })

  it('rejects a duplicate email and an unknown role', async () => {
    const duplicate = await createStaff({
      title: 'Mr',
      first_name: 'Dup',
      last_name: 'Licate',
      email: 'admin@test.hshb.local',
      role: 'admin',
    }).catch((e: unknown) => e)
    expect(asDbError(duplicate)?.code).toBe('23505')

    const badRole = await createStaff({
      title: 'Mr',
      first_name: 'Bad',
      last_name: 'Role',
      email: 'bad.role@test.hshb.local',
      role: 'janitor',
    }).catch((e: unknown) => e)
    expect(asDbError(badRole)?.code).toBe('23514')
  })
})

describe('staff leavers', () => {
  const TODAY = '2026-11-30'
  let leaverId: string
  let leaverClassId: string

  beforeAll(async () => {
    const leaver = await createStaff({
      title: 'Ms',
      first_name: 'Lena',
      last_name: 'Leaver',
      email: LEAVER_EMAIL,
      role: 'headteacher',
    })
    leaverId = leaver.id
    const [cls] = await db
      .insert(classes)
      .values({
        name: 'Leaver Class',
        yearGroup: 'Year 2',
        teacherId: leaverId,
        academicYearId: SEED.years.current,
      })
      .returning({ id: classes.id })
    leaverClassId = cls.id
    await db.insert(pushSubscriptions).values({
      staffId: leaverId,
      endpoint: 'https://push.test/leaver',
      p256dh: 'p256dh',
      auth: 'auth',
    })
  })

  afterAll(async () => {
    await db.delete(classes).where(eq(classes.id, leaverClassId))
  })

  it('refuses a leaving date after today and changes nothing', async () => {
    await expect(
      markStaffLeaver(leaverId, '2026-12-01', TODAY),
    ).rejects.toThrow(DbError)
    expect((await getStaffById(leaverId))?.left_on).toBeNull()
  })

  it('refuses an unknown staff member', async () => {
    await expect(
      markStaffLeaver('00000000-0000-0000-0000-0000000000ff', TODAY, TODAY),
    ).rejects.toThrow('Staff member not found')
  })

  it('records the last working day and takes them off their classes', async () => {
    await markStaffLeaver(leaverId, '2026-11-20', TODAY)

    expect((await getStaffById(leaverId))?.left_on).toBe('2026-11-20')
    const [cls] = await db
      .select({ teacherId: classes.teacherId })
      .from(classes)
      .where(eq(classes.id, leaverClassId))
    expect(cls.teacherId).toBeNull()
  })

  it('refuses to mark someone who has already left', async () => {
    await expect(markStaffLeaver(leaverId, TODAY, TODAY)).rejects.toThrow(
      'This staff member has already left.',
    )
    expect((await getStaffById(leaverId))?.left_on).toBe('2026-11-20')
  })

  it('leaves them off current staff lists', async () => {
    expect((await getTeachers()).map((t) => t.id)).not.toContain(leaverId)
    expect((await getAllStaffWithClasses()).map((s) => s.id)).not.toContain(
      leaverId,
    )
    expect((await getStaffPayrollList()).map((s) => s.id)).not.toContain(
      leaverId,
    )
    expect((await getAdminSubscriptions()).map((s) => s.staffId)).not.toContain(
      leaverId,
    )
    const stats = await getDashboardStats(
      { role: 'admin', staffId: SEED.staff.admin },
      TODAY,
    )
    expect(stats.teacherCount).toBe(3)
  })

  it('still lists them with leavers included, and by id and email', async () => {
    expect((await getAllStaffWithClasses(true)).map((s) => s.id)).toContain(
      leaverId,
    )
    expect((await getAllStaff()).map((s) => s.id)).toContain(leaverId)
    expect((await getStaffByEmail(LEAVER_EMAIL))?.left_on).toBe('2026-11-20')
  })

  it('lists them for dates up to and including their last working day', async () => {
    const ids = async (date: string): Promise<string[]> =>
      (await getAllStaff({ notLeftBefore: date })).map((s) => s.id)

    expect(await ids('2026-11-19')).toContain(leaverId)
    expect(await ids('2026-11-20')).toContain(leaverId)
    expect(await ids('2026-11-21')).not.toContain(leaverId)
    expect(await ids('2026-11-21')).toContain(SEED.staff.admin)
  })
})

describe('getLeaversPastRetention', () => {
  let oldLeaverId: string

  beforeAll(async () => {
    const old = await createStaff({
      title: 'Mr',
      first_name: 'Ollie',
      last_name: 'Old',
      email: OLD_LEAVER_EMAIL,
      role: 'teacher',
    })
    oldLeaverId = old.id
    await markStaffLeaver(oldLeaverId, '2020-07-17', '2026-11-30')
  })

  it('lists a leaver once six years have passed since their last working day', async () => {
    expect(
      (await getLeaversPastRetention('2026-07-16')).map((l) => l.id),
    ).not.toContain(oldLeaverId)

    const due = await getLeaversPastRetention('2026-07-17')
    expect(due).toContainEqual({
      id: oldLeaverId,
      title: 'Mr',
      first_name: 'Ollie',
      last_name: 'Old',
      left_on: '2020-07-17',
    })
  })

  it('never lists current staff or recent leavers', async () => {
    const ids = (await getLeaversPastRetention('2026-11-30')).map((l) => l.id)
    expect(ids).toEqual([oldLeaverId])
  })
})
