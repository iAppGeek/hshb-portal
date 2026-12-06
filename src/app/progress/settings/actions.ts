'use server'

import {
  type BehaviourCategoryRow,
  type Change,
  type ProgressSkillRow,
  createBehaviourCategory,
  createProgressSkill,
  deleteBehaviourCategory,
  deleteProgressSkill,
  setBehaviourCategoryActive,
  setProgressSkillActive,
  updateBehaviourCategory,
  updateProgressSkill,
} from '@/db'
import { runAction, type ActionResult, type AuditRow } from '@/lib/action'
import { canManageProgressSettings } from '@/lib/permissions'
import { PROGRESS_ENTITIES } from '@/lib/progress'
import { createdRow, deletedRow, updatedRow } from '@/lib/progressAudit'
import { behaviourCategorySchema, progressSkillSchema } from '@/lib/schemas'

/** A save either adds a row or changes one. */
type Saved<T> = { created: T } | { changed: Change<T> }

/** Which settings list an action changes. */
export type SettingKind = 'category' | 'skill'

const ENTITY: Record<SettingKind, string> = {
  category: PROGRESS_ENTITIES.behaviourCategory,
  skill: PROGRESS_ENTITIES.progressSkill,
}

function updated(
  kind: SettingKind,
  change: Parameters<typeof updatedRow>[1],
): AuditRow[] {
  const row = updatedRow(ENTITY[kind], change)
  return row ? [row] : []
}

/** Adds a category or skill (id null), or changes one. */
export async function saveSettingAction(
  kind: SettingKind,
  id: string | null,
  formData: FormData,
): Promise<ActionResult<unknown>> {
  if (kind === 'category') {
    return runAction({
      name: 'progress.settings.category',
      permission: canManageProgressSettings,
      schema: behaviourCategorySchema,
      formData,
      run: async (input, { actor }): Promise<Saved<BehaviourCategoryRow>> =>
        id === null
          ? {
              created: await createBehaviourCategory({
                ...input,
                created_by: actor.staffId,
              }),
            }
          : {
              changed: await updateBehaviourCategory(id, {
                ...input,
                updated_by: actor.staffId,
              }),
            },
      audit: {
        entries: (result) =>
          'created' in result
            ? [createdRow(ENTITY.category, result.created)]
            : updated('category', result.changed),
      },
      fallbackError: 'Failed to save the category. Please try again.',
    })
  }
  return runAction({
    name: 'progress.settings.skill',
    permission: canManageProgressSettings,
    schema: progressSkillSchema,
    formData,
    run: async (input, { actor }): Promise<Saved<ProgressSkillRow>> =>
      id === null
        ? {
            created: await createProgressSkill({
              ...input,
              created_by: actor.staffId,
            }),
          }
        : {
            changed: await updateProgressSkill(id, {
              ...input,
              updated_by: actor.staffId,
            }),
          },
    audit: {
      entries: (result) =>
        'created' in result
          ? [createdRow(ENTITY.skill, result.created)]
          : updated('skill', result.changed),
    },
    fallbackError: 'Failed to save the skill. Please try again.',
  })
}

/** Archives (active false) or restores a category or skill. */
export async function setSettingActiveAction(
  kind: SettingKind,
  id: string,
  active: boolean,
): Promise<ActionResult<unknown>> {
  return runAction({
    name: `progress.settings.${kind}.active`,
    permission: canManageProgressSettings,
    formData: new FormData(),
    run: async (_input, { actor }) =>
      kind === 'category'
        ? setBehaviourCategoryActive(id, active, actor.staffId)
        : setProgressSkillActive(id, active, actor.staffId),
    audit: { entries: (change) => updated(kind, change) },
    fallbackError: 'Failed to update. Please try again.',
  })
}

/** Deletes a category or skill that has never been used. */
export async function deleteSettingAction(
  kind: SettingKind,
  id: string,
): Promise<ActionResult<unknown>> {
  return runAction({
    name: `progress.settings.${kind}.delete`,
    permission: canManageProgressSettings,
    formData: new FormData(),
    run: async () =>
      kind === 'category'
        ? deleteBehaviourCategory(id)
        : deleteProgressSkill(id),
    audit: { entries: (row) => [deletedRow(ENTITY[kind], row)] },
    fallbackError: 'Failed to delete. Please try again.',
  })
}
