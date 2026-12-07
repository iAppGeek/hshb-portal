'use server'

import type { Actor } from '@/auth/require'
import {
  createAssessment,
  deleteAssessment,
  deleteHomework,
  getAssessmentById,
  getCurrentAcademicYear,
  getHomeworkById,
  getProgressClass,
  saveAssessmentResults,
  saveHomeworkMarks,
  setHomework,
  updateAssessment,
  updateHomework,
  type AssessmentRow,
  type Change,
  type HomeworkRow,
  type ProgressClass,
  type SheetChanges,
} from '@/db'
import {
  ActionError,
  parseOrThrow,
  runAction,
  type ActionResult,
  type AuditRow,
} from '@/lib/action'
import { todayInSchoolTz } from '@/lib/datetime'
import { canRecordProgress } from '@/lib/permissions'
import { canEditEntry, canRecordForClass } from '@/lib/progressAccess'
import { createdRow, deletedRow, updatedRow } from '@/lib/progressAudit'
import {
  assessmentResultsSchema,
  assessmentSchema,
  homeworkMarksSchema,
  homeworkSchema,
} from '@/lib/schemas'

const CANT_RECORD = 'You can’t record progress for this class.'

/** A save either adds a row or changes one. */
type Saved<T> = { created: T } | { changed: Change<T> }

/**
 * Homework and tests belong to their class: anyone who can record for the
 * class sets them, changes them and marks them, whoever set them.
 */
async function classToRecordIn(
  actor: Actor,
  classId: string,
): Promise<ProgressClass> {
  const [cls, currentYear] = await Promise.all([
    getProgressClass(classId),
    getCurrentAcademicYear(),
  ])
  if (!cls || !canRecordForClass(actor, cls, currentYear.id))
    throw new ActionError(CANT_RECORD)
  return cls
}

/**
 * Deleting throws away everyone's marks, so a teacher deletes only what they
 * set, within 14 days; admin and headteacher delete anything.
 */
async function assertCanDelete(
  actor: Actor,
  row: { class_id: string; created_by: string; created_at: string },
  date: string,
): Promise<void> {
  const [cls, currentYear] = await Promise.all([
    getProgressClass(row.class_id),
    getCurrentAcademicYear(),
  ])
  if (
    !cls ||
    !canEditEntry(
      actor,
      { ...row, date },
      cls,
      currentYear.id,
      todayInSchoolTz(),
    )
  )
    throw new ActionError(
      'You can only delete what you set in your own class, up to 14 days after it.',
    )
}

/** One audit row per mark the save added, changed or cleared. */
function sheetAudit<T extends { id: string } & Record<string, unknown>>(
  entity: string,
  sheet: { changes: SheetChanges<T>; classId: string },
): AuditRow[] {
  // A mark has no class column of its own; the log filters by class.
  const extra = { class_id: sheet.classId }
  const { changes } = sheet
  return [
    ...changes.created.map((r) => createdRow(entity, r, extra)),
    ...changes.updated.flatMap((c) => {
      const row = updatedRow(entity, c, extra)
      return row ? [row] : []
    }),
    ...changes.deleted.map((r) => deletedRow(entity, r, {}, extra)),
  ]
}

function counts<T>(sheet: { changes: SheetChanges<T> }): {
  changed: number
} {
  const { changes } = sheet
  return {
    changed:
      changes.created.length + changes.updated.length + changes.deleted.length,
  }
}

// ─── Homework ───────────────────────────────────────────────────────────────

/** Sets homework for a class (id null), or changes it. */
export async function saveHomeworkAction(
  classId: string,
  id: string | null,
  formData: FormData,
): Promise<ActionResult<HomeworkRow>> {
  return runAction({
    name: 'progress.homework.save',
    permission: canRecordProgress,
    schema: homeworkSchema,
    formData,
    run: async (input, { actor }): Promise<Saved<HomeworkRow>> => {
      if (id === null) {
        await classToRecordIn(actor, classId)
        return {
          created: await setHomework({
            ...input,
            class_id: classId,
            created_by: actor.staffId,
          }),
        }
      }
      const existing = await getHomeworkById(id)
      if (!existing) throw new ActionError('That homework no longer exists.')
      await classToRecordIn(actor, existing.class_id)
      return {
        changed: await updateHomework(id, {
          ...input,
          updated_by: actor.staffId,
        }),
      }
    },
    audit: {
      entries: (result) => {
        if ('created' in result) return [createdRow('homework', result.created)]
        const row = updatedRow('homework', result.changed)
        return row ? [row] : []
      },
    },
    fallbackError: 'Failed to save the homework. Please try again.',
  }).then((r) =>
    r && 'data' in r
      ? {
          data: 'created' in r.data ? r.data.created : r.data.changed.after,
        }
      : r,
  )
}

export async function deleteHomeworkAction(
  id: string,
): Promise<ActionResult<{ id: string }>> {
  return runAction({
    name: 'progress.homework.delete',
    permission: canRecordProgress,
    formData: new FormData(),
    run: async (_input, { actor }) => {
      const existing = await getHomeworkById(id)
      if (!existing) throw new ActionError('That homework no longer exists.')
      await assertCanDelete(actor, existing, existing.set_on)
      return deleteHomework(id)
    },
    audit: {
      entries: (removed) => [
        ...removed.records.map((r) =>
          deletedRow(
            'homework_record',
            r,
            {},
            { class_id: removed.homework.class_id },
          ),
        ),
        deletedRow('homework', removed.homework),
      ],
    },
    fallbackError: 'Failed to delete the homework. Please try again.',
  }).then((r) => (r && 'data' in r ? { data: { id } } : r))
}

/**
 * Saves the marking sheet. Each student's status (or none, to clear it) and
 * note; only the marks that really changed are written and audited.
 */
export async function saveHomeworkMarksAction(
  homeworkId: string,
  marks: unknown,
): Promise<ActionResult<{ changed: number }>> {
  return runAction({
    name: 'progress.homework.marks',
    permission: canRecordProgress,
    formData: new FormData(),
    run: async (_input, { actor }) => {
      const parsed = parseOrThrow(homeworkMarksSchema, marks)
      const hw = await getHomeworkById(homeworkId)
      if (!hw) throw new ActionError('That homework no longer exists.')
      await classToRecordIn(actor, hw.class_id)
      return {
        changes: await saveHomeworkMarks(homeworkId, parsed, actor.staffId),
        classId: hw.class_id,
      }
    },
    audit: { entries: (changes) => sheetAudit('homework_record', changes) },
    fallbackError: 'Failed to save the marks. Please try again.',
  }).then((r) => (r && 'data' in r ? { data: counts(r.data) } : r))
}

// ─── Tests ──────────────────────────────────────────────────────────────────

/** Adds a test for a class (id null), or changes it. */
export async function saveAssessmentAction(
  classId: string,
  id: string | null,
  formData: FormData,
): Promise<ActionResult<AssessmentRow>> {
  return runAction({
    name: 'progress.assessments.save',
    permission: canRecordProgress,
    schema: assessmentSchema,
    formData,
    run: async (input, { actor }): Promise<Saved<AssessmentRow>> => {
      if (id === null) {
        await classToRecordIn(actor, classId)
        return {
          created: await createAssessment({
            ...input,
            class_id: classId,
            created_by: actor.staffId,
          }),
        }
      }
      const existing = await getAssessmentById(id)
      if (!existing) throw new ActionError('That test no longer exists.')
      await classToRecordIn(actor, existing.class_id)
      return {
        changed: await updateAssessment(id, {
          ...input,
          updated_by: actor.staffId,
        }),
      }
    },
    audit: {
      entries: (result) => {
        if ('created' in result)
          return [createdRow('assessment', result.created)]
        const row = updatedRow('assessment', result.changed)
        return row ? [row] : []
      },
    },
    fallbackError: 'Failed to save the test. Please try again.',
  }).then((r) =>
    r && 'data' in r
      ? {
          data: 'created' in r.data ? r.data.created : r.data.changed.after,
        }
      : r,
  )
}

export async function deleteAssessmentAction(
  id: string,
): Promise<ActionResult<{ id: string }>> {
  return runAction({
    name: 'progress.assessments.delete',
    permission: canRecordProgress,
    formData: new FormData(),
    run: async (_input, { actor }) => {
      const existing = await getAssessmentById(id)
      if (!existing) throw new ActionError('That test no longer exists.')
      await assertCanDelete(actor, existing, existing.held_on)
      return deleteAssessment(id)
    },
    audit: {
      entries: (removed) => [
        ...removed.results.map((r) =>
          deletedRow(
            'assessment_result',
            r,
            {},
            { class_id: removed.assessment.class_id },
          ),
        ),
        deletedRow('assessment', removed.assessment),
      ],
    },
    fallbackError: 'Failed to delete the test. Please try again.',
  }).then((r) => (r && 'data' in r ? { data: { id } } : r))
}

/** Saves the marks sheet; only the results that really changed are written. */
export async function saveAssessmentResultsAction(
  assessmentId: string,
  results: unknown,
): Promise<ActionResult<{ changed: number }>> {
  return runAction({
    name: 'progress.assessments.results',
    permission: canRecordProgress,
    formData: new FormData(),
    run: async (_input, { actor }) => {
      const parsed = parseOrThrow(assessmentResultsSchema, results)
      const test = await getAssessmentById(assessmentId)
      if (!test) throw new ActionError('That test no longer exists.')
      await classToRecordIn(actor, test.class_id)
      return {
        changes: await saveAssessmentResults(
          assessmentId,
          parsed,
          actor.staffId,
        ),
        classId: test.class_id,
      }
    },
    audit: { entries: (changes) => sheetAudit('assessment_result', changes) },
    fallbackError: 'Failed to save the marks. Please try again.',
  }).then((r) => (r && 'data' in r ? { data: counts(r.data) } : r))
}
