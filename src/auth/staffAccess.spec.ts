import { beforeEach, describe, expect, it, vi } from 'vitest'

import { getStaffEmployedOn } from '@/db'
import { todayInSchoolTz } from '@/lib/datetime'

import { getEntitledStaff } from './staffAccess'

vi.mock('@/db', () => ({ getStaffEmployedOn: vi.fn() }))
vi.mock('@/lib/datetime', () => ({ todayInSchoolTz: vi.fn() }))

beforeEach(() => {
  vi.clearAllMocks()
  vi.mocked(todayInSchoolTz).mockReturnValue('2026-12-05')
})

describe('getEntitledStaff', () => {
  it('looks the member up as employed today, in the school timezone', async () => {
    const member = { id: 'staff-1', role: 'admin' }
    vi.mocked(getStaffEmployedOn).mockResolvedValue(member as never)

    await expect(getEntitledStaff({ email: 'a@school.com' })).resolves.toBe(
      member,
    )
    expect(getStaffEmployedOn).toHaveBeenCalledWith(
      { email: 'a@school.com' },
      '2026-12-05',
    )
  })

  it('is null when no period covers today', async () => {
    vi.mocked(getStaffEmployedOn).mockResolvedValue(null)

    await expect(getEntitledStaff({ id: 'staff-1' })).resolves.toBeNull()
  })
})
