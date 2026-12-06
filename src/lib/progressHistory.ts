/**
 * Turns an entry's audit rows (src/lib/progressAudit.ts) into lines a person
 * can read: "Category: Kindness → Off task", with category and skill ids
 * shown as names and grades as their labels.
 */
import { formatCalendarDate } from './datetime'
import {
  gradeLabel,
  NOTE_KIND_LABELS,
  type GradingScale,
  type NoteKind,
} from './progress'

const LABELS: Record<string, string> = {
  name: 'Name',
  occurred_on: 'Date',
  assessed_on: 'Date',
  noted_on: 'Date',
  category_id: 'Category',
  skill_id: 'Skill',
  value: 'Points',
  grade: 'Grade',
  note: 'Note',
  comment: 'Comment',
  kind: 'Kind',
  body: 'Note',
}

/** Fields that never change on an entry, or say nothing a reader needs. */
const HIDDEN = new Set([
  'id',
  'student_id',
  'class_id',
  'source',
  'scale',
  'undo',
])

type Names = Record<string, string>

function show(
  field: string,
  value: unknown,
  names: Names,
  scale: GradingScale | null,
): string {
  if (value === null || value === undefined || value === '') return '—'
  if (field === 'category_id' || field === 'skill_id')
    return names[String(value)] ?? 'Unknown'
  if (field.endsWith('_on'))
    return formatCalendarDate(String(value), {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    })
  if (field === 'grade' && scale) return gradeLabel(scale, Number(value))
  if (field === 'value')
    return Number(value) > 0 ? `+${value}` : `−${-Number(value)}`
  if (field === 'kind' && String(value) in NOTE_KIND_LABELS)
    return NOTE_KIND_LABELS[value as NoteKind]
  return String(value)
}

/** The lines describing one audit row of an entry. */
export function historyLines(
  action: string,
  details: Record<string, unknown> | null,
  names: Names,
  scale: GradingScale | null = null,
): string[] {
  if (!details) return []
  const rowScale = (details.scale as GradingScale | undefined) ?? scale
  if (action === 'update') {
    const changes = (details.changes ?? {}) as Record<
      string,
      { from: unknown; to: unknown }
    >
    return Object.entries(changes)
      .filter(([field]) => !HIDDEN.has(field))
      .map(
        ([field, { from, to }]) =>
          `${LABELS[field] ?? field}: ${show(field, from, names, rowScale)} → ${show(field, to, names, rowScale)}`,
      )
  }
  return Object.entries(details)
    .filter(([field]) => !HIDDEN.has(field) && field in LABELS)
    .map(
      ([field, value]) =>
        `${LABELS[field]}: ${show(field, value, names, rowScale)}`,
    )
}

/** "Added", "Changed", "Deleted" or "Undone". */
export function historyVerb(
  action: string,
  details: Record<string, unknown> | null,
): string {
  if (action === 'create') return 'Added'
  if (action === 'update') return 'Changed'
  if (action === 'delete') return details?.undo ? 'Undone' : 'Deleted'
  return action
}
