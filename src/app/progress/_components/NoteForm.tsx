'use client'

import {
  FormActions,
  SelectField,
  TextAreaField,
  useServerForm,
} from '@/components/form'
import type { NoteRow } from '@/db'
import type { ActionResult } from '@/lib/action'
import { NOTE_KIND_LABELS, NOTE_KINDS, PROGRESS_TEXT_MAX } from '@/lib/progress'

/** Adds a note about one student. */
export default function NoteForm({
  classId,
  studentId,
  date,
  action,
  onSaved,
  onCancel,
}: {
  classId: string
  studentId: string
  date: string
  action: (formData: FormData) => Promise<ActionResult<NoteRow>>
  onSaved: (row: NoteRow) => void
  onCancel: () => void
}): React.ReactElement {
  const { handleSubmit, isPending, error, fieldError } = useServerForm(action, {
    onSuccess: onSaved,
  })

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <input type="hidden" name="class_id" value={classId} />
      <input type="hidden" name="student_id" value={studentId} />
      <input type="hidden" name="noted_on" value={date} />
      <SelectField
        label="Kind"
        name="kind"
        required
        defaultValue="general"
        options={NOTE_KINDS.map((k) => ({
          value: k,
          label: NOTE_KIND_LABELS[k],
        }))}
        hint="A handover note is for next year's teacher. Safeguarding concerns go to the DSL as an incident, not here."
        error={fieldError('kind')}
      />
      <TextAreaField
        label="Note"
        name="body"
        required
        rows={3}
        maxLength={PROGRESS_TEXT_MAX}
        error={fieldError('body')}
      />
      <FormActions
        submitLabel="Save note"
        isPending={isPending}
        error={error ?? undefined}
      >
        <button
          type="button"
          onClick={onCancel}
          className="text-sm font-medium text-gray-500 hover:text-gray-700"
        >
          Cancel
        </button>
      </FormActions>
    </form>
  )
}
