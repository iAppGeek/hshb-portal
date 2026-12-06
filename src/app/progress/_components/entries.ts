/**
 * The entries a progress page shows and updates in place: one shape for
 * points, grades and notes, built from the feed on the server or from an
 * action's returned row on the client.
 */
import type { GradingScale } from '@/lib/progress'
import {
  gradeLabel,
  NOTE_KIND_LABELS,
  type EntryEntity,
  type NoteKind,
} from '@/lib/progress'

export type BoardEntry = {
  entity: EntryEntity
  id: string
  student_id: string
  class_id: string
  date: string
  /** Category, skill or note kind. */
  title: string
  value: number | null
  scale: GradingScale | null
  detail: string | null
  created_by: string
  created_at: string
}

export function pointEntry(
  row: {
    id: string
    student_id: string
    class_id: string
    occurred_on: string
    value: number
    note: string | null
    created_by: string
    created_at: string
  },
  categoryName: string,
): BoardEntry {
  return {
    entity: 'behaviour_point',
    id: row.id,
    student_id: row.student_id,
    class_id: row.class_id,
    date: row.occurred_on,
    title: categoryName,
    value: row.value,
    scale: null,
    detail: row.note,
    created_by: row.created_by,
    created_at: row.created_at,
  }
}

export function gradeEntry(
  row: {
    id: string
    student_id: string
    class_id: string
    assessed_on: string
    scale: GradingScale
    grade: number
    comment: string | null
    created_by: string
    created_at: string
  },
  skillName: string,
): BoardEntry {
  return {
    entity: 'skill_grade',
    id: row.id,
    student_id: row.student_id,
    class_id: row.class_id,
    date: row.assessed_on,
    title: skillName,
    value: row.grade,
    scale: row.scale,
    detail: row.comment,
    created_by: row.created_by,
    created_at: row.created_at,
  }
}

export function noteEntry(row: {
  id: string
  student_id: string
  class_id: string
  noted_on: string
  kind: NoteKind
  body: string
  created_by: string
  created_at: string
}): BoardEntry {
  return {
    entity: 'student_note',
    id: row.id,
    student_id: row.student_id,
    class_id: row.class_id,
    date: row.noted_on,
    title: row.kind,
    value: null,
    scale: null,
    detail: row.body,
    created_by: row.created_by,
    created_at: row.created_at,
  }
}

/** A one-line description: "+1 Kindness", "Reading: 7", "Concern". */
export function entryHeadline(entry: BoardEntry): string {
  switch (entry.entity) {
    case 'behaviour_point':
      return `${entry.value !== null && entry.value > 0 ? '+' : '−'}${Math.abs(entry.value ?? 0)} ${entry.title}`
    case 'skill_grade':
      return `${entry.title}: ${entry.scale && entry.value !== null ? gradeLabel(entry.scale, entry.value) : '—'}`
    case 'student_note':
      return `${NOTE_KIND_LABELS[entry.title as NoteKind] ?? entry.title} note`
  }
}
