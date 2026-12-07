/**
 * Turns an entry's audit rows (src/lib/progressAudit.ts) into lines a person
 * can read: "Category: Kindness → Off task", with category and skill ids
 * shown as names and grades as their labels.
 */
import { formatCalendarDate } from './datetime'
import {
  ASSESSMENT_KIND_LABELS,
  gradeLabel,
  HOMEWORK_STATUS_LABELS,
  NOTE_KIND_LABELS,
  TARGET_STATUS_LABELS,
  type AssessmentKind,
  type GradingScale,
  type HomeworkStatus,
  type NoteKind,
  type TargetStatus,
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
  status: 'Status',
  title: 'Title',
  description: 'Description',
  set_on: 'Set on',
  due_on: 'Due on',
  held_on: 'Date',
  closed_on: 'Closed on',
  mark: 'Mark',
  max_mark: 'Out of',
  absent: 'Absent',
  start_date: 'Starts',
  end_date: 'Ends',
  sort_order: 'Order',
  active: 'Status',
}

/** Labels that differ by what the row is. */
function labelFor(entity: string | undefined, field: string): string {
  if (field === 'body' && entity === 'student_target') return 'Target'
  if (field === 'kind' && entity === 'assessment') return 'Type'
  return LABELS[field] ?? field
}

/** Fields that never change on an entry, or say nothing a reader needs. */
const HIDDEN = new Set([
  'id',
  'student_id',
  'class_id',
  'source',
  'scale',
  'undo',
  'homework_id',
  'assessment_id',
  'academic_year_id',
])

type Names = Record<string, string>

function show(
  field: string,
  value: unknown,
  names: Names,
  scale: GradingScale | null,
  entity?: string,
): string {
  if (value === null || value === undefined || value === '') return '—'
  if (field === 'category_id' || field === 'skill_id')
    return names[String(value)] ?? 'Unknown'
  if (typeof value === 'boolean')
    return field === 'active'
      ? value
        ? 'Active'
        : 'Archived'
      : value
        ? 'Yes'
        : 'No'
  if (field === 'status') {
    const text = String(value)
    if (entity === 'homework_record')
      return HOMEWORK_STATUS_LABELS[text as HomeworkStatus] ?? text
    if (entity === 'student_target')
      return TARGET_STATUS_LABELS[text as TargetStatus] ?? text
    return text
  }
  if (field === 'kind' && entity === 'assessment')
    return ASSESSMENT_KIND_LABELS[value as AssessmentKind] ?? String(value)
  if (
    field === 'kind' &&
    (entity === 'behaviour_category' || entity === 'progress_skill')
  )
    return String(value).charAt(0).toUpperCase() + String(value).slice(1)
  if (field.endsWith('_on') || field.endsWith('_date'))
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
  /** What the row is (an `audit_log.entity`), to name and format its fields. */
  entity?: string,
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
          `${labelFor(entity, field)}: ${show(field, from, names, rowScale, entity)} → ${show(field, to, names, rowScale, entity)}`,
      )
  }
  return Object.entries(details)
    .filter(([field]) => !HIDDEN.has(field) && field in LABELS)
    .map(
      ([field, value]) =>
        `${labelFor(entity, field)}: ${show(field, value, names, rowScale, entity)}`,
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
