'use server'

import { z } from 'zod'

import type { Actor } from '@/auth/require'
import {
  addNote,
  awardPoints,
  deleteGrade,
  deleteNote,
  deletePoint,
  deletePoints,
  getCurrentAcademicYear,
  getEntryMeta,
  getProgressClass,
  recordGrade,
  updateGrade,
  updateNote,
  updatePoint,
  type EntryMeta,
  type GradeRow,
  type NoteRow,
  type PointRow,
  type ProgressClass,
} from '@/db'
import { ActionError, runAction, type ActionResult } from '@/lib/action'
import { todayInSchoolTz } from '@/lib/datetime'
import { canRecordProgress } from '@/lib/permissions'
import { ENTRY_ENTITIES, type EntryEntity } from '@/lib/progress'
import {
  canEditEntry,
  canRecordForClass,
  canUndoEntry,
} from '@/lib/progressAccess'
import { createdRow, deletedRow, updatedRow } from '@/lib/progressAudit'
import {
  addNoteSchema,
  awardPointsSchema,
  recordGradeSchema,
  updateGradeSchema,
  updateNoteSchema,
  updatePointSchema,
} from '@/lib/schemas'

const CANT_RECORD = 'You can’t record progress for this class.'
const CANT_EDIT =
  'You can only change your own entries in your own class, up to 14 days after the lesson.'
const GONE = 'That entry no longer exists.'

/** The class, if the actor may record in it; an ActionError otherwise. */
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

function assertEntity(entity: string): asserts entity is EntryEntity {
  if (!(ENTRY_ENTITIES as readonly string[]).includes(entity))
    throw new ActionError('Unknown kind of entry.')
}

/** The entry, if the actor may change it; an ActionError otherwise. */
async function entryToEdit(
  actor: Actor,
  entity: EntryEntity,
  id: string,
): Promise<EntryMeta> {
  const meta = await getEntryMeta(entity, id)
  if (!meta) throw new ActionError(GONE)
  const [cls, currentYear] = await Promise.all([
    getProgressClass(meta.class_id),
    getCurrentAcademicYear(),
  ])
  if (
    !cls ||
    !canEditEntry(actor, meta, cls, currentYear.id, todayInSchoolTz())
  )
    throw new ActionError(CANT_EDIT)
  return meta
}

const DELETE: Record<
  EntryEntity,
  (id: string) => Promise<PointRow | GradeRow | NoteRow>
> = {
  behaviour_point: deletePoint,
  skill_grade: deleteGrade,
  student_note: deleteNote,
}

// ─── Adding ─────────────────────────────────────────────────────────────────

/** One point per selected student; the client updates its tiles from the rows. */
export async function awardPointsAction(
  formData: FormData,
): Promise<ActionResult<PointRow[]>> {
  return runAction({
    name: 'progress.points.award',
    permission: canRecordProgress,
    schema: awardPointsSchema,
    arrayFields: ['student_ids'],
    formData,
    run: async (input, { actor }) => {
      await classToRecordIn(actor, input.class_id)
      return awardPoints({ ...input, created_by: actor.staffId })
    },
    audit: {
      entries: (rows) => rows.map((r) => createdRow('behaviour_point', r)),
    },
    fallbackError: 'Failed to add the point. Please try again.',
  })
}

export async function recordGradeAction(
  formData: FormData,
): Promise<ActionResult<GradeRow>> {
  return runAction({
    name: 'progress.grades.record',
    permission: canRecordProgress,
    schema: recordGradeSchema,
    formData,
    run: async (input, { actor }) => {
      await classToRecordIn(actor, input.class_id)
      return recordGrade({ ...input, created_by: actor.staffId })
    },
    audit: { entries: (row) => [createdRow('skill_grade', row)] },
    fallbackError: 'Failed to save the grade. Please try again.',
  })
}

export async function addNoteAction(
  formData: FormData,
): Promise<ActionResult<NoteRow>> {
  return runAction({
    name: 'progress.notes.add',
    permission: canRecordProgress,
    schema: addNoteSchema,
    formData,
    run: async (input, { actor }) => {
      await classToRecordIn(actor, input.class_id)
      return addNote({ ...input, created_by: actor.staffId })
    },
    audit: { entries: (row) => [createdRow('student_note', row)] },
    fallbackError: 'Failed to save the note. Please try again.',
  })
}

// ─── Changing ───────────────────────────────────────────────────────────────

export async function updatePointAction(
  id: string,
  formData: FormData,
): Promise<ActionResult<PointRow>> {
  return runAction({
    name: 'progress.points.update',
    permission: canRecordProgress,
    schema: updatePointSchema,
    formData,
    run: async (input, { actor }) => {
      await entryToEdit(actor, 'behaviour_point', id)
      return updatePoint(id, { ...input, updated_by: actor.staffId })
    },
    audit: {
      entries: (change) => {
        const row = updatedRow('behaviour_point', change)
        return row ? [row] : []
      },
    },
    fallbackError: 'Failed to save the point. Please try again.',
  }).then((r) => (r && 'data' in r ? { data: r.data.after } : r))
}

export async function updateGradeAction(
  id: string,
  formData: FormData,
): Promise<ActionResult<GradeRow>> {
  return runAction({
    name: 'progress.grades.update',
    permission: canRecordProgress,
    schema: updateGradeSchema,
    formData,
    run: async (input, { actor }) => {
      await entryToEdit(actor, 'skill_grade', id)
      return updateGrade(id, { ...input, updated_by: actor.staffId })
    },
    audit: {
      entries: (change) => {
        const row = updatedRow('skill_grade', change)
        return row ? [row] : []
      },
    },
    fallbackError: 'Failed to save the grade. Please try again.',
  }).then((r) => (r && 'data' in r ? { data: r.data.after } : r))
}

export async function updateNoteAction(
  id: string,
  formData: FormData,
): Promise<ActionResult<NoteRow>> {
  return runAction({
    name: 'progress.notes.update',
    permission: canRecordProgress,
    schema: updateNoteSchema,
    formData,
    run: async (input, { actor }) => {
      await entryToEdit(actor, 'student_note', id)
      return updateNote(id, { ...input, updated_by: actor.staffId })
    },
    audit: {
      entries: (change) => {
        const row = updatedRow('student_note', change)
        return row ? [row] : []
      },
    },
    fallbackError: 'Failed to save the note. Please try again.',
  }).then((r) => (r && 'data' in r ? { data: r.data.after } : r))
}

// ─── Removing ───────────────────────────────────────────────────────────────

export async function deleteEntryAction(
  entity: string,
  id: string,
): Promise<ActionResult<{ id: string }>> {
  return runAction({
    name: 'progress.entries.delete',
    permission: canRecordProgress,
    formData: new FormData(),
    run: async (_input, { actor }) => {
      assertEntity(entity)
      await entryToEdit(actor, entity, id)
      return { entity, row: await DELETE[entity](id) }
    },
    audit: { entries: ({ entity: e, row }) => [deletedRow(e, row)] },
    fallbackError: 'Failed to delete. Please try again.',
  }).then((r) => (r && 'data' in r ? { data: { id: r.data.row.id } } : r))
}

const undoIds = z.array(z.string().uuid()).min(1).max(200)

/**
 * Takes back entries just added (within 5 minutes), by whoever added them or
 * anyone who can change any entry. Recorded as deletions marked `undo`.
 */
export async function undoEntriesAction(
  entity: string,
  ids: string[],
): Promise<ActionResult<{ ids: string[] }>> {
  return runAction({
    name: 'progress.entries.undo',
    permission: canRecordProgress,
    formData: new FormData(),
    run: async (_input, { actor }) => {
      assertEntity(entity)
      const parsed = undoIds.safeParse(ids)
      if (!parsed.success) throw new ActionError('Nothing to undo.')
      const now = new Date()
      const metas = await Promise.all(
        parsed.data.map((id) => getEntryMeta(entity, id)),
      )
      for (const meta of metas) {
        if (!meta) throw new ActionError(GONE)
        if (!canUndoEntry(actor, meta, now))
          throw new ActionError('This can no longer be undone.')
      }
      // Points can come several at once (a whole-class award); grades and
      // notes are added one at a time.
      if (entity === 'behaviour_point')
        return { entity, rows: await deletePoints(parsed.data) }
      if (parsed.data.length !== 1) throw new ActionError('Nothing to undo.')
      return { entity, rows: [await DELETE[entity](parsed.data[0])] }
    },
    audit: {
      entries: ({ entity: e, rows }) =>
        rows.map((row) => deletedRow(e, row, { undo: true })),
    },
    fallbackError: 'Failed to undo. Please try again.',
  }).then((r) =>
    r && 'data' in r ? { data: { ids: r.data.rows.map((x) => x.id) } } : r,
  )
}
