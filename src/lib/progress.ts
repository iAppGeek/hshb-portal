/**
 * Student progress: the fixed lists, grading scales and time windows shared by
 * the data layer, the actions and the pages (plans/student-progress.md).
 */
import { examStage, type SortableClass } from './classes'
import { addDays } from './compliance'

// ─── Fixed lists ────────────────────────────────────────────────────────────

export const BEHAVIOUR_KINDS = ['positive', 'negative'] as const
export type BehaviourKind = (typeof BEHAVIOUR_KINDS)[number]

export const SKILL_KINDS = ['attainment', 'effort'] as const
export type SkillKind = (typeof SKILL_KINDS)[number]

export const NOTE_KINDS = [
  'achievement',
  'concern',
  'general',
  'handover',
] as const
export type NoteKind = (typeof NOTE_KINDS)[number]

export const NOTE_KIND_LABELS: Record<NoteKind, string> = {
  achievement: 'Achievement',
  concern: 'Concern',
  general: 'General',
  handover: 'Handover',
}

export const POINT_SOURCES = ['portal', 'classdojo'] as const
export type PointSource = (typeof POINT_SOURCES)[number]

/** Longest note on a point, and longest grade comment or note. */
export const POINT_NOTE_MAX = 500
export const PROGRESS_TEXT_MAX = 2000

/** The sign a category gives its points. */
export function pointValue(kind: BehaviourKind): 1 | -1 {
  return kind === 'positive' ? 1 : -1
}

// ─── Homework, tests and targets ────────────────────────────────────────────

export const HOMEWORK_STATUSES = [
  'completed',
  'late',
  'not_completed',
  'not_assigned',
] as const
export type HomeworkStatus = (typeof HOMEWORK_STATUSES)[number]

export const HOMEWORK_STATUS_LABELS: Record<HomeworkStatus, string> = {
  completed: 'Completed',
  late: 'Late',
  not_completed: 'Not completed',
  not_assigned: 'Not assigned',
}

/** Late counts as done; Not assigned is left out of the rate altogether. */
export function homeworkDone(status: HomeworkStatus): boolean | null {
  if (status === 'not_assigned') return null
  return status === 'completed' || status === 'late'
}

export const ASSESSMENT_KINDS = [
  'class_test',
  'end_of_term',
  'mock',
  'external',
] as const
export type AssessmentKind = (typeof ASSESSMENT_KINDS)[number]

export const ASSESSMENT_KIND_LABELS: Record<AssessmentKind, string> = {
  class_test: 'Class test',
  end_of_term: 'End of term',
  mock: 'Mock',
  external: 'External',
}

export const TARGET_STATUSES = ['open', 'achieved', 'dropped'] as const
export type TargetStatus = (typeof TARGET_STATUSES)[number]

export const TARGET_STATUS_LABELS: Record<TargetStatus, string> = {
  open: 'Open',
  achieved: 'Achieved',
  dropped: 'Dropped',
}

/** A mark as a percentage of the maximum, to the nearest whole number. */
export function percent(mark: number, max: number): number {
  return Math.round((mark / max) * 100)
}

// ─── Grading scales ─────────────────────────────────────────────────────────

export const GRADING_SCALES = ['expectations', 'gcse', 'a_level'] as const
export type GradingScale = (typeof GRADING_SCALES)[number]

export const GRADING_SCALE_LABELS: Record<GradingScale, string> = {
  expectations: 'Expectations (3-point)',
  gcse: 'GCSE (9–1)',
  a_level: 'A Level (A*–E)',
}

export type Grade = { value: number; label: string }

/** Each scale's grades, lowest first. The stored value is `value`. */
export const SCALE_GRADES: Record<GradingScale, readonly Grade[]> = {
  expectations: [
    { value: 1, label: 'Requires improvement' },
    { value: 2, label: 'Meets expectations' },
    { value: 3, label: 'Exceeds expectations' },
  ],
  gcse: [1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => ({
    value: n,
    label: String(n),
  })),
  a_level: ['U', 'E', 'D', 'C', 'B', 'A', 'A*'].map((label, value) => ({
    value,
    label,
  })),
}

/** The lowest and highest stored value of each scale, for the CHECKs too. */
export const SCALE_RANGE: Record<GradingScale, { min: number; max: number }> = {
  expectations: { min: 1, max: 3 },
  gcse: { min: 1, max: 9 },
  a_level: { min: 0, max: 6 },
}

export function isValidGrade(scale: GradingScale, grade: number): boolean {
  const { min, max } = SCALE_RANGE[scale]
  return Number.isInteger(grade) && grade >= min && grade <= max
}

export function gradeLabel(scale: GradingScale, grade: number): string {
  return (
    SCALE_GRADES[scale].find((g) => g.value === grade)?.label ?? String(grade)
  )
}

/** Effort is on the expectations scale in every class; attainment on the class's. */
export function scaleForSkill(
  kind: SkillKind,
  classScale: GradingScale,
): GradingScale {
  return kind === 'effort' ? 'expectations' : classScale
}

/** What a new class's grading scale defaults to, from its name or year group. */
export function defaultGradingScale(cls: SortableClass): GradingScale {
  return examStage(cls) ?? 'expectations'
}

// ─── Dates and time windows ─────────────────────────────────────────────────

/** Teachers may change their own entries for this many days after the lesson date. */
export const TEACHER_EDIT_DAYS = 14

/** A new entry can be undone for this long after it was created. */
export const UNDO_WINDOW_MS = 5 * 60 * 1000

/** How long the Undo toast stays up after a quick award. */
export const UNDO_TOAST_MS = 10 * 1000

/**
 * The dates an entry can be recorded for in a class: from its academic
 * year's start to the earlier of the year's end and today. Null when the year
 * hasn't started yet.
 */
export function recordableRange(
  year: { start_date: string; end_date: string },
  today: string,
): { min: string; max: string } | null {
  const max = year.end_date < today ? year.end_date : today
  return year.start_date <= max ? { min: year.start_date, max } : null
}

export function isRecordableDate(
  date: string,
  year: { start_date: string; end_date: string },
  today: string,
): boolean {
  const range = recordableRange(year, today)
  return range !== null && date >= range.min && date <= range.max
}

export type PeriodChoice = {
  /** 'year', a review period id, or 'custom'. */
  key: string
  from: string
  to: string
  label: string
}

/**
 * The period a summary covers, from the query: a review period by id, a
 * custom range (kept inside the year), or by default the year so far.
 */
export function choosePeriod(
  query: { period?: string; from?: string; to?: string },
  year: { code: string; start_date: string; end_date: string },
  today: string,
  periods: readonly {
    id: string
    name: string
    start_date: string
    end_date: string
  }[],
): PeriodChoice {
  const yearTo = year.end_date < today ? year.end_date : today
  const whole: PeriodChoice = {
    key: 'year',
    from: year.start_date,
    to: yearTo < year.start_date ? year.start_date : yearTo,
    label: `${year.code} so far`,
  }
  const period = periods.find((p) => p.id === query.period)
  if (period)
    return {
      key: period.id,
      from: period.start_date,
      to: period.end_date,
      label: period.name,
    }
  const iso = /^\d{4}-\d{2}-\d{2}$/
  if (
    query.period === 'custom' &&
    query.from &&
    query.to &&
    iso.test(query.from) &&
    iso.test(query.to)
  ) {
    const from = query.from < year.start_date ? year.start_date : query.from
    const to = query.to > year.end_date ? year.end_date : query.to
    if (from <= to)
      return { key: 'custom', from, to, label: `${from} to ${to}` }
  }
  return whole
}

/** Whether a teacher may still change an entry for `lessonDate` on `today`. */
export function withinTeacherEditWindow(
  lessonDate: string,
  today: string,
): boolean {
  return today <= addDays(lessonDate, TEACHER_EDIT_DAYS)
}

/** Milliseconds left to undo an entry created at `createdAt`, or 0. */
export function undoMsLeft(createdAt: string, now: Date): number {
  const left = new Date(createdAt).getTime() + UNDO_WINDOW_MS - now.getTime()
  return left > 0 ? left : 0
}

// ─── Audit ──────────────────────────────────────────────────────────────────

/** `audit_log.entity` for each progress table. */
export const PROGRESS_ENTITIES = {
  behaviourCategory: 'behaviour_category',
  progressSkill: 'progress_skill',
  reviewPeriod: 'review_period',
  behaviourPoint: 'behaviour_point',
  skillGrade: 'skill_grade',
  studentNote: 'student_note',
  studentTarget: 'student_target',
  homework: 'homework',
  homeworkRecord: 'homework_record',
  assessment: 'assessment',
  assessmentResult: 'assessment_result',
} as const
export type ProgressEntity =
  (typeof PROGRESS_ENTITIES)[keyof typeof PROGRESS_ENTITIES]

/** What each audit entity is called in the change log. */
export const PROGRESS_ENTITY_LABELS: Record<ProgressEntity, string> = {
  behaviour_category: 'Behaviour category',
  progress_skill: 'Skill',
  review_period: 'Review period',
  behaviour_point: 'Points',
  skill_grade: 'Grades',
  student_note: 'Notes',
  student_target: 'Targets',
  homework: 'Homework set',
  homework_record: 'Homework marks',
  assessment: 'Test',
  assessment_result: 'Test marks',
}

/** The entry types that belong to a student (and appear in the feed). */
export const ENTRY_ENTITIES = [
  PROGRESS_ENTITIES.behaviourPoint,
  PROGRESS_ENTITIES.skillGrade,
  PROGRESS_ENTITIES.studentNote,
  PROGRESS_ENTITIES.studentTarget,
  PROGRESS_ENTITIES.homeworkRecord,
  PROGRESS_ENTITIES.assessmentResult,
] as const
export type EntryEntity = (typeof ENTRY_ENTITIES)[number]

export const ENTRY_LABELS: Record<EntryEntity, string> = {
  behaviour_point: 'Points',
  skill_grade: 'Grades',
  student_note: 'Notes',
  student_target: 'Targets',
  homework_record: 'Homework',
  assessment_result: 'Test marks',
}

/**
 * Entries changed one at a time from their own form. Homework marks and test
 * marks are changed on their class's marking sheet instead.
 */
export const EDITABLE_ENTITIES = [
  PROGRESS_ENTITIES.behaviourPoint,
  PROGRESS_ENTITIES.skillGrade,
  PROGRESS_ENTITIES.studentNote,
  PROGRESS_ENTITIES.studentTarget,
] as const
export type EditableEntity = (typeof EDITABLE_ENTITIES)[number]

export function isEditableEntity(entity: string): entity is EditableEntity {
  return (EDITABLE_ENTITIES as readonly string[]).includes(entity)
}

/** A row's own bookkeeping, left out of an update's audit diff. */
export const TRACKING_FIELDS = [
  'id',
  'created_by',
  'created_at',
  'updated_by',
  'updated_at',
] as const
