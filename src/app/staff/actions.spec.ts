import { describe, it, expect, vi, beforeEach } from 'vitest'

import { getActor } from '@/auth/require'
import {
  addEmployment,
  createStaff,
  deleteEmployment,
  logAuditEvent,
  updateEmployment,
  updateStaff,
} from '@/db'
import { DbError } from '@/lib/db-error'

import {
  addEmploymentAction,
  deleteEmploymentAction,
  saveStaffAction,
  updateEmploymentAction,
} from './actions'

vi.mock('@/auth/require', () => ({ getActor: vi.fn() }))

vi.mock('next/navigation', async (importOriginal) => ({
  ...(await importOriginal<typeof import('next/navigation')>()),
  redirect: vi.fn().mockImplementation((url: string) => {
    throw new Error(`NEXT_REDIRECT:${url}`)
  }),
}))

vi.mock('@/db', () => ({
  createStaff: vi.fn(),
  updateStaff: vi.fn(),
  updateEmployment: vi.fn(),
  addEmployment: vi.fn(),
  deleteEmployment: vi.fn(),
  logAuditEvent: vi.fn(),
}))

const adminSession = {
  staffId: 'admin-1',
  role: 'admin',
  name: null,
  email: '',
}

beforeEach(() => {
  vi.clearAllMocks()
  vi.mocked(getActor).mockResolvedValue(adminSession as any)
})

function makeFormData(fields: Record<string, string>): FormData {
  const fd = new FormData()
  for (const [key, value] of Object.entries(fields)) {
    fd.append(key, value)
  }
  return fd
}

const createFields = {
  title: 'Mr',
  first_name: 'Alice',
  last_name: 'Smith',
  email: 'alice@school.com',
  role: 'teacher',
  display_name: '',
  contact_number: '',
  personal_email: '',
  started_on: '2026-09-01',
}

const { started_on: _startedOn, ...editFields } = createFields

const updateFields = {
  ...editFields,
  display_name: 'Ms Smith',
  contact_number: '07700 900001',
  personal_email: 'alice@gmail.com',
}

describe('saveStaffAction (create)', () => {
  it('returns error when not authenticated', async () => {
    vi.mocked(getActor).mockResolvedValue(null as any)

    const result = await saveStaffAction(null, makeFormData(createFields))
    expect(result).toEqual({ error: 'Not authenticated' })
    expect(createStaff).not.toHaveBeenCalled()
  })

  it('returns error when not authorised', async () => {
    vi.mocked(getActor).mockResolvedValue({
      staffId: 'teacher-1',
      role: 'teacher',
      name: null,
      email: '',
    } as any)

    const result = await saveStaffAction(null, makeFormData(createFields))
    expect(result).toEqual({ error: 'Not authorised' })
    expect(createStaff).not.toHaveBeenCalled()
  })

  it('calls createStaff with correct fields', async () => {
    vi.mocked(createStaff).mockResolvedValue({} as any)

    await expect(
      saveStaffAction(null, makeFormData(createFields)),
    ).rejects.toThrow('NEXT_REDIRECT:/staff')

    expect(createStaff).toHaveBeenCalledWith({
      title: 'Mr',
      first_name: 'Alice',
      last_name: 'Smith',
      email: 'alice@school.com',
      role: 'teacher',
      display_name: null,
      contact_number: null,
      personal_email: null,
      started_on: '2026-09-01',
    })
  })

  it('redirects to /staff on success', async () => {
    vi.mocked(createStaff).mockResolvedValue({} as any)

    await expect(
      saveStaffAction(null, makeFormData(createFields)),
    ).rejects.toThrow('NEXT_REDIRECT:/staff')
  })

  it('refuses a new member without a start date', async () => {
    const result = await saveStaffAction(
      null,
      makeFormData({ ...createFields, started_on: '' }),
    )
    expect(result).toMatchObject({
      fieldErrors: { started_on: expect.any(String) },
    })
    expect(createStaff).not.toHaveBeenCalled()
  })

  it('returns error when createStaff throws', async () => {
    vi.mocked(createStaff).mockRejectedValue(new Error('DB error'))

    const result = await saveStaffAction(null, makeFormData(createFields))
    expect(result).toEqual({
      error: 'Failed to create staff member. Please try again.',
    })
  })

  it('audits the create against the new staff id', async () => {
    vi.mocked(createStaff).mockResolvedValue({ id: 'staff-9' } as any)

    await expect(
      saveStaffAction(null, makeFormData(createFields)),
    ).rejects.toThrow('NEXT_REDIRECT:/staff')

    expect(logAuditEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'create',
        entity: 'staff',
        entityId: 'staff-9',
      }),
    )
  })
})

/** The member's details before the edit, as updateStaff returns them. */
const previous = {
  title: 'Mr',
  first_name: 'Alice',
  last_name: 'Smith',
  email: 'alice@school.com',
  role: 'teacher',
  display_name: null,
  contact_number: null,
  personal_email: null,
}

describe('saveStaffAction (update)', () => {
  it('returns error when not authenticated', async () => {
    vi.mocked(getActor).mockResolvedValue(null as any)

    const result = await saveStaffAction('staff-1', makeFormData(updateFields))
    expect(result).toEqual({ error: 'Not authenticated' })
    expect(updateStaff).not.toHaveBeenCalled()
  })

  it('returns error when not authorised', async () => {
    vi.mocked(getActor).mockResolvedValue({
      staffId: 'teacher-1',
      role: 'teacher',
      name: null,
      email: '',
    } as any)

    const result = await saveStaffAction('staff-1', makeFormData(updateFields))
    expect(result).toEqual({ error: 'Not authorised' })
    expect(updateStaff).not.toHaveBeenCalled()
  })

  it('calls updateStaff with correct fields', async () => {
    vi.mocked(updateStaff).mockResolvedValue(previous)

    await expect(
      saveStaffAction('staff-1', makeFormData(updateFields)),
    ).rejects.toThrow('NEXT_REDIRECT:/staff')

    expect(updateStaff).toHaveBeenCalledWith('staff-1', {
      title: 'Mr',
      first_name: 'Alice',
      last_name: 'Smith',
      email: 'alice@school.com',
      role: 'teacher',
      display_name: 'Ms Smith',
      contact_number: '07700 900001',
      personal_email: 'alice@gmail.com',
    })
  })

  it('treats empty optional fields as null', async () => {
    vi.mocked(updateStaff).mockResolvedValue(previous)

    const fields = {
      ...updateFields,
      display_name: '',
      contact_number: '',
      personal_email: '',
    }

    await expect(
      saveStaffAction('staff-1', makeFormData(fields)),
    ).rejects.toThrow('NEXT_REDIRECT:/staff')

    expect(updateStaff).toHaveBeenCalledWith(
      'staff-1',
      expect.objectContaining({
        display_name: null,
        contact_number: null,
        personal_email: null,
      }),
    )
  })

  it('redirects to /staff on success', async () => {
    vi.mocked(updateStaff).mockResolvedValue(previous)

    await expect(
      saveStaffAction('staff-1', makeFormData(updateFields)),
    ).rejects.toThrow('NEXT_REDIRECT:/staff')
  })

  it('returns error when updateStaff throws', async () => {
    vi.mocked(updateStaff).mockRejectedValue(new Error('DB error'))

    const result = await saveStaffAction('staff-1', makeFormData(updateFields))
    expect(result).toEqual({
      error: 'Failed to update staff member. Please try again.',
    })
  })

  it('audits the update against the edited staff id', async () => {
    vi.mocked(updateStaff).mockResolvedValue(previous)

    await expect(
      saveStaffAction('staff-1', makeFormData(updateFields)),
    ).rejects.toThrow('NEXT_REDIRECT:/staff')

    expect(logAuditEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'update',
        entity: 'staff',
        entityId: 'staff-1',
      }),
    )
  })

  it('audits the old and new value of each field that changed', async () => {
    vi.mocked(updateStaff).mockResolvedValue(previous)

    await expect(
      saveStaffAction('staff-1', makeFormData(updateFields)),
    ).rejects.toThrow('NEXT_REDIRECT:/staff')

    expect(logAuditEvent).toHaveBeenCalledWith({
      staffId: 'admin-1',
      action: 'update',
      entity: 'staff',
      entityId: 'staff-1',
      details: {
        changes: {
          display_name: { from: null, to: 'Ms Smith' },
          contact_number: { from: null, to: '07700 900001' },
          personal_email: { from: null, to: 'alice@gmail.com' },
        },
      },
    })
  })
})

describe('updateEmploymentAction', () => {
  const change = {
    staffId: 'staff-1',
    employmentId: 'emp-1',
    before: { started_on: '2024-09-01', left_on: null },
    after: { started_on: '2024-09-01', left_on: '2027-07-20' },
    unassigned: [{ id: 'class-2', name: 'Beta' }],
    leavingDate: '2027-07-20',
  }

  it('returns error when not authorised', async () => {
    vi.mocked(getActor).mockResolvedValue({
      staffId: 'teacher-1',
      role: 'teacher',
      name: null,
      email: '',
    } as any)

    const result = await updateEmploymentAction(
      'staff-1',
      'emp-1',
      makeFormData({ started_on: '2024-09-01', left_on: '2026-11-20' }),
    )
    expect(result).toEqual({ error: 'Not authorised' })
    expect(updateEmployment).not.toHaveBeenCalled()
  })

  it('rejects a missing start date', async () => {
    const result = await updateEmploymentAction(
      'staff-1',
      'emp-1',
      makeFormData({ started_on: '', left_on: '' }),
    )
    expect(result).toMatchObject({
      fieldErrors: { started_on: expect.any(String) },
    })
    expect(updateEmployment).not.toHaveBeenCalled()
  })

  it('sets a leaving date in the future, by the signed-in admin, and goes back to the edit page', async () => {
    vi.mocked(updateEmployment).mockResolvedValue(change)

    await expect(
      updateEmploymentAction(
        'staff-1',
        'emp-1',
        makeFormData({ started_on: '2024-09-01', left_on: '2027-07-20' }),
      ),
    ).rejects.toThrow('NEXT_REDIRECT:/staff/staff-1/edit')

    expect(updateEmployment).toHaveBeenCalledWith({
      employmentId: 'emp-1',
      startedOn: '2024-09-01',
      leftOn: '2027-07-20',
      today: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/),
      actorId: 'admin-1',
    })
  })

  it('clears the leaving date when the field is empty', async () => {
    vi.mocked(updateEmployment).mockResolvedValue({
      ...change,
      after: { started_on: '2024-09-01', left_on: null },
      unassigned: [],
      leavingDate: null,
    })

    await expect(
      updateEmploymentAction(
        'staff-1',
        'emp-1',
        makeFormData({ started_on: '2024-09-01', left_on: '' }),
      ),
    ).rejects.toThrow('NEXT_REDIRECT:/staff/staff-1/edit')

    expect(updateEmployment).toHaveBeenCalledWith(
      expect.objectContaining({ leftOn: null }),
    )
  })

  it("audits the period's old and new dates on the staff member, and the teacher removal on each class by id", async () => {
    vi.mocked(updateEmployment).mockResolvedValue(change)

    await expect(
      updateEmploymentAction(
        'staff-1',
        'emp-1',
        makeFormData({ started_on: '2024-09-01', left_on: '2027-07-20' }),
      ),
    ).rejects.toThrow('NEXT_REDIRECT')

    expect(logAuditEvent).toHaveBeenCalledWith({
      staffId: 'admin-1',
      action: 'update',
      entity: 'staff',
      entityId: 'staff-1',
      details: {
        employment: {
          id: 'emp-1',
          from: { started_on: '2024-09-01', left_on: null },
          to: { started_on: '2024-09-01', left_on: '2027-07-20' },
        },
        unassigned_classes: [{ id: 'class-2', name: 'Beta' }],
      },
    })
    expect(logAuditEvent).toHaveBeenCalledWith({
      staffId: 'admin-1',
      action: 'update',
      entity: 'class',
      entityId: 'class-2',
      details: {
        changes: { teacher_id: { from: 'staff-1', to: null } },
        reason: 'teacher_left',
        left_on: '2027-07-20',
      },
    })
  })

  it('shows the message of a rule the input breaks', async () => {
    vi.mocked(updateEmployment).mockRejectedValue(
      new DbError(
        "You can't change your own employment dates. Ask another admin to do it.",
      ),
    )

    const result = await updateEmploymentAction(
      'admin-1',
      'emp-1',
      makeFormData({ started_on: '2024-09-01', left_on: '2026-11-20' }),
    )
    expect(result).toEqual({
      error:
        "You can't change your own employment dates. Ask another admin to do it.",
    })
    expect(logAuditEvent).not.toHaveBeenCalled()
  })
})

describe('addEmploymentAction', () => {
  it('records the return from its date and audits the new period', async () => {
    vi.mocked(addEmployment).mockResolvedValue({
      staffId: 'staff-1',
      employmentId: 'emp-2',
      before: null,
      after: { started_on: '2027-01-04', left_on: null },
      unassigned: [],
      leavingDate: null,
    })

    await expect(
      addEmploymentAction(
        'staff-1',
        makeFormData({ started_on: '2027-01-04' }),
      ),
    ).rejects.toThrow('NEXT_REDIRECT:/staff/staff-1/edit')

    expect(addEmployment).toHaveBeenCalledWith({
      staffId: 'staff-1',
      startedOn: '2027-01-04',
      actorId: 'admin-1',
    })
    expect(logAuditEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        entity: 'staff',
        entityId: 'staff-1',
        details: {
          employment: {
            id: 'emp-2',
            from: null,
            to: { started_on: '2027-01-04', left_on: null },
          },
          unassigned_classes: [],
        },
      }),
    )
  })

  it('requires a return date', async () => {
    const result = await addEmploymentAction(
      'staff-1',
      makeFormData({ started_on: '' }),
    )
    expect(result).toMatchObject({
      fieldErrors: { started_on: expect.any(String) },
    })
    expect(addEmployment).not.toHaveBeenCalled()
  })
})

describe('deleteEmploymentAction', () => {
  it('returns error when not authorised', async () => {
    vi.mocked(getActor).mockResolvedValue({
      staffId: 'teacher-1',
      role: 'teacher',
      name: null,
      email: '',
    } as any)

    expect(await deleteEmploymentAction('staff-1', 'emp-2')).toEqual({
      error: 'Not authorised',
    })
    expect(deleteEmployment).not.toHaveBeenCalled()
  })

  it('removes the period and audits it, with any classes it took them off', async () => {
    vi.mocked(deleteEmployment).mockResolvedValue({
      staffId: 'staff-1',
      employmentId: 'emp-2',
      before: { started_on: '2027-01-04', left_on: null },
      after: null,
      unassigned: [{ id: 'class-3', name: 'Gamma' }],
      leavingDate: '2026-10-31',
    })

    await expect(deleteEmploymentAction('staff-1', 'emp-2')).rejects.toThrow(
      'NEXT_REDIRECT:/staff/staff-1/edit',
    )

    expect(deleteEmployment).toHaveBeenCalledWith({
      employmentId: 'emp-2',
      today: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/),
      actorId: 'admin-1',
    })
    expect(logAuditEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        entity: 'class',
        entityId: 'class-3',
        details: expect.objectContaining({ left_on: '2026-10-31' }),
      }),
    )
  })
})
