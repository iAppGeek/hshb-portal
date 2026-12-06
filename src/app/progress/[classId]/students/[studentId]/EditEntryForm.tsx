'use client'

import {
  FormActions,
  SelectField,
  TextAreaField,
  TextField,
  useServerForm,
} from '@/components/form'
import type { FeedEntry } from '@/db'
import type { ActionResult } from '@/lib/action'
import {
  type EditableEntity,
  NOTE_KIND_LABELS,
  NOTE_KINDS,
  POINT_NOTE_MAX,
  PROGRESS_TEXT_MAX,
  SCALE_GRADES,
} from '@/lib/progress'

import {
  updateGradeAction,
  updateNoteAction,
  updatePointAction,
  updateTargetAction,
} from '../../../actions'

type EditableEntry = FeedEntry & { entity: EditableEntity }

type Props = {
  entry: EditableEntry
  /** Every category that can take points, plus the entry's own. */
  categories: { id: string; name: string }[]
  /** The id of the entry's current category, for a point. */
  categoryId: string | null
  dateRange: { min: string; max: string }
  onDone: () => void
}

function actionFor(
  entry: EditableEntry,
): (formData: FormData) => Promise<ActionResult<unknown>> {
  switch (entry.entity) {
    case 'behaviour_point':
      return (fd) => updatePointAction(entry.id, fd)
    case 'skill_grade':
      return (fd) => updateGradeAction(entry.id, fd)
    case 'student_note':
      return (fd) => updateNoteAction(entry.id, fd)
    case 'student_target':
      return (fd) => updateTargetAction(entry.id, fd)
  }
}

const DATE_FIELD: Record<EditableEntity, string> = {
  behaviour_point: 'occurred_on',
  skill_grade: 'assessed_on',
  student_note: 'noted_on',
  student_target: 'set_on',
}

/** Changes one point, grade, note or target in place. */
export default function EditEntryForm({
  entry,
  categories,
  categoryId,
  dateRange,
  onDone,
}: Props): React.ReactElement {
  const { handleSubmit, isPending, error, fieldError } = useServerForm(
    actionFor(entry),
    { onSuccess: onDone },
  )
  const dateName = DATE_FIELD[entry.entity]

  return (
    <form onSubmit={handleSubmit} className="mt-3 space-y-3">
      <TextField
        label={entry.entity === 'student_target' ? 'Set on' : 'Date'}
        name={dateName}
        type="date"
        required
        defaultValue={entry.date}
        min={dateRange.min}
        max={dateRange.max}
        error={fieldError(dateName)}
      />
      {entry.entity === 'behaviour_point' && (
        <>
          <SelectField
            label="Category"
            name="category_id"
            required
            defaultValue={categoryId}
            options={categories.map((c) => ({ value: c.id, label: c.name }))}
            error={fieldError('category_id')}
          />
          <TextField
            label="Note"
            name="note"
            defaultValue={entry.detail}
            maxLength={POINT_NOTE_MAX}
            error={fieldError('note')}
          />
        </>
      )}
      {entry.entity === 'skill_grade' && entry.scale && (
        <>
          <SelectField
            label="Grade"
            name="grade"
            required
            defaultValue={String(entry.value)}
            options={[...SCALE_GRADES[entry.scale]]
              .reverse()
              .map((g) => ({ value: String(g.value), label: g.label }))}
            error={fieldError('grade')}
          />
          <TextAreaField
            label="Comment"
            name="comment"
            rows={2}
            defaultValue={entry.detail}
            maxLength={PROGRESS_TEXT_MAX}
            error={fieldError('comment')}
          />
        </>
      )}
      {entry.entity === 'student_note' && (
        <>
          <SelectField
            label="Kind"
            name="kind"
            required
            defaultValue={entry.title}
            options={NOTE_KINDS.map((k) => ({
              value: k,
              label: NOTE_KIND_LABELS[k],
            }))}
            error={fieldError('kind')}
          />
          <TextAreaField
            label="Note"
            name="body"
            required
            rows={3}
            defaultValue={entry.detail}
            maxLength={PROGRESS_TEXT_MAX}
            error={fieldError('body')}
          />
        </>
      )}
      {entry.entity === 'student_target' && (
        <TextAreaField
          label="Target"
          name="body"
          required
          rows={2}
          defaultValue={entry.detail}
          maxLength={PROGRESS_TEXT_MAX}
          error={fieldError('body')}
        />
      )}
      <FormActions
        submitLabel="Save"
        isPending={isPending}
        error={error ?? undefined}
      >
        <button
          type="button"
          onClick={onDone}
          className="text-sm font-medium text-gray-500 hover:text-gray-700"
        >
          Cancel
        </button>
      </FormActions>
    </form>
  )
}
