'use server'

import { createStaff, markStaffLeaver, updateStaff } from '@/db'
import { runAction, type ActionResult } from '@/lib/action'
import { todayInSchoolTz } from '@/lib/datetime'
import { canCreateStaff, canEditStaff } from '@/lib/permissions'
import { staffLeaverSchema, staffSchema } from '@/lib/schemas'

export async function saveStaffAction(
  id: string | null,
  formData: FormData,
): Promise<ActionResult> {
  const isCreate = id === null

  return runAction({
    name: isCreate ? 'staff.create' : 'staff.update',
    permission: isCreate ? canCreateStaff : canEditStaff,
    schema: staffSchema,
    formData,
    run: async (input) => {
      if (isCreate) return createStaff(input)
      await updateStaff(id, input)
      return { id }
    },
    audit: {
      entity: 'staff',
      action: isCreate ? 'create' : 'update',
      entityId: (staff) => staff.id,
    },
    redirectTo: '/staff',
    fallbackError: isCreate
      ? 'Failed to create staff member. Please try again.'
      : 'Failed to update staff member. Please try again.',
  })
}

export async function markStaffLeaverAction(
  staffId: string,
  formData: FormData,
): Promise<ActionResult> {
  return runAction({
    name: 'staff.mark-leaver',
    permission: canEditStaff,
    schema: staffLeaverSchema,
    formData,
    run: ({ left_on }, { actor }) =>
      markStaffLeaver({
        id: staffId,
        leftOn: left_on,
        today: todayInSchoolTz(),
        markedBy: actor.staffId,
      }),
    audit: {
      entity: 'staff',
      action: 'update',
      entityId: () => staffId,
      details: (unassigned, input) => ({
        left_on: input.left_on,
        unassigned_classes: unassigned.map((c) => c.name),
      }),
    },
    redirectTo: '/staff',
    fallbackError: 'Failed to mark staff member as a leaver. Please try again.',
  })
}
