import 'server-only'

import { eq } from 'drizzle-orm'

import { DbError } from '@/lib/db-error'
import type { NoteKind } from '@/lib/progress'

import { toSnake, type Snake } from './casing'
import { db, type Tx } from './client'
import type { Change } from './progress-settings'
import { assertRecordable, getProgressClass } from './progress-rules'
import { studentNotes, type StudentNote } from './schema'

export type NoteRow = Snake<StudentNote>

async function findNote(tx: Tx, id: string): Promise<NoteRow> {
  const [row] = await tx
    .select()
    .from(studentNotes)
    .where(eq(studentNotes.id, id))
    .for('update')
  if (!row) throw new DbError('That note no longer exists.')
  return toSnake(row)
}

export async function addNote(data: {
  class_id: string
  student_id: string
  noted_on: string
  kind: NoteKind
  body: string
  created_by: string
}): Promise<NoteRow> {
  return db.transaction(async (tx) => {
    const cls = await getProgressClass(data.class_id, tx)
    if (!cls) throw new DbError('That class no longer exists.')
    await assertRecordable(tx, cls, [data.student_id], data.noted_on)
    const [row] = await tx
      .insert(studentNotes)
      .values({
        studentId: data.student_id,
        classId: data.class_id,
        notedOn: data.noted_on,
        kind: data.kind,
        body: data.body,
        createdBy: data.created_by,
      })
      .returning()
    return toSnake(row!)
  })
}

export async function getNoteById(id: string): Promise<NoteRow | null> {
  const [row] = await db
    .select()
    .from(studentNotes)
    .where(eq(studentNotes.id, id))
  return row ? toSnake(row) : null
}

/** A note's student and class are fixed. */
export async function updateNote(
  id: string,
  data: { noted_on: string; kind: NoteKind; body: string; updated_by: string },
): Promise<Change<NoteRow>> {
  return db.transaction(async (tx) => {
    const before = await findNote(tx, id)
    if (data.noted_on !== before.noted_on) {
      const cls = await getProgressClass(before.class_id, tx)
      if (!cls) throw new DbError('That class no longer exists.')
      await assertRecordable(tx, cls, [before.student_id], data.noted_on)
    }
    const [after] = await tx
      .update(studentNotes)
      .set({
        notedOn: data.noted_on,
        kind: data.kind,
        body: data.body,
        updatedBy: data.updated_by,
      })
      .where(eq(studentNotes.id, id))
      .returning()
    return { before, after: toSnake(after!) }
  })
}

export async function deleteNote(id: string): Promise<NoteRow> {
  return db.transaction(async (tx) => {
    const before = await findNote(tx, id)
    await tx.delete(studentNotes).where(eq(studentNotes.id, id))
    return before
  })
}
