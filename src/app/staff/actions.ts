'use server'

import {
  addEmployment,
  createStaff,
  deleteEmployment,
  logAuditEvent,
  updateEmployment,
  updateStaff,
  type EmploymentChange,
} from '@/db'
import { runAction, type ActionResult } from '@/lib/action'
import { auditChanges } from '@/lib/auditChanges'
import { todayInSchoolTz } from '@/lib/datetime'
import { canCreateStaff, canEditStaff } from '@/lib/permissions'
import {
  createStaffSchema,
  staffEmploymentSchema,
  staffReturnSchema,
  staffSchema,
} from '@/lib/schemas'

export async function saveStaffAction(
  id: string | null,
  formData: FormData,
): Promise<ActionResult> {
  if (id === null) {
    return runAction({
      name: 'staff.create',
      permission: canCreateStaff,
      schema: createStaffSchema,
      formData,
      run: (input) => createStaff(input),
      audit: {
        entity: 'staff',
        action: 'create',
        entityId: (staff) => staff.id,
      },
      redirectTo: '/staff',
      fallbackError: 'Failed to create staff member. Please try again.',
    })
  }

  return runAction({
    name: 'staff.update',
    permission: canEditStaff,
    schema: staffSchema,
    formData,
    run: (input) => updateStaff(id, input),
    audit: {
      entity: 'staff',
      action: 'update',
      entityId: () => id,
      // Old and new values of the fields that changed.
      details: (before, input) => ({ changes: auditChanges(before, input) }),
    },
    redirectTo: '/staff',
    fallbackError: 'Failed to update staff member. Please try again.',
  })
}

/**
 * Every class a leaving date took the member off gets its own audit entry,
 * so the class's history shows its teacher being removed.
 */
function auditUnassignedClasses(
  change: EmploymentChange,
  actorId: string,
): void {
  for (const cls of change.unassigned) {
    logAuditEvent({
      staffId: actorId,
      action: 'update',
      entity: 'class',
      entityId: cls.id,
      details: {
        changes: { teacher_id: { from: change.staffId, to: null } },
        reason: 'teacher_left',
        left_on: change.leavingDate,
      },
    })
  }
}

/** The staff member's audit entry for an employment change. */
const employmentAudit = {
  entity: 'staff',
  action: 'update',
  entityId: (change: EmploymentChange) => change.staffId,
  details: (change: EmploymentChange) => ({
    employment: {
      id: change.employmentId,
      from: change.before,
      to: change.after,
    },
    unassigned_classes: change.unassigned,
  }),
} as const

/**
 * Changes a period's dates: corrects a start date, sets a last working day
 * (today, past or future, for someone who has given notice), moves one or
 * clears it.
 */
export async function updateEmploymentAction(
  staffId: string,
  employmentId: string,
  formData: FormData,
): Promise<ActionResult> {
  return runAction({
    name: 'staff.employment.update',
    permission: canEditStaff,
    schema: staffEmploymentSchema,
    formData,
    run: async ({ started_on, left_on }, { actor }) => {
      const change = await updateEmployment({
        employmentId,
        startedOn: started_on,
        leftOn: left_on,
        today: todayInSchoolTz(),
        actorId: actor.staffId,
      })
      auditUnassignedClasses(change, actor.staffId)
      return change
    },
    audit: employmentAudit,
    redirectTo: `/staff/${staffId}/edit`,
    fallbackError: 'Failed to save the employment dates. Please try again.',
  })
}

/** Records a leaver coming back, from their return date. */
export async function addEmploymentAction(
  staffId: string,
  formData: FormData,
): Promise<ActionResult> {
  return runAction({
    name: 'staff.employment.add',
    permission: canEditStaff,
    schema: staffReturnSchema,
    formData,
    run: ({ started_on }, { actor }) =>
      addEmployment({ staffId, startedOn: started_on, actorId: actor.staffId }),
    audit: employmentAudit,
    redirectTo: `/staff/${staffId}/edit`,
    fallbackError: 'Failed to record the return. Please try again.',
  })
}

/** Removes an employment period entered by mistake. */
export async function deleteEmploymentAction(
  staffId: string,
  employmentId: string,
): Promise<ActionResult> {
  return runAction({
    name: 'staff.employment.delete',
    permission: canEditStaff,
    formData: new FormData(),
    run: async (_input, { actor }) => {
      const change = await deleteEmployment({
        employmentId,
        today: todayInSchoolTz(),
        actorId: actor.staffId,
      })
      auditUnassignedClasses(change, actor.staffId)
      return change
    },
    audit: employmentAudit,
    redirectTo: `/staff/${staffId}/edit`,
    fallbackError: 'Failed to remove the employment period. Please try again.',
  })
}
