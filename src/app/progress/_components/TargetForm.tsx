'use client'

import { FormActions, TextAreaField, useServerForm } from '@/components/form'
import type { TargetRow } from '@/db'
import type { ActionResult } from '@/lib/action'
import { PROGRESS_TEXT_MAX } from '@/lib/progress'

/** Sets a target for one student: what they are working on next. */
export default function TargetForm({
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
  action: (formData: FormData) => Promise<ActionResult<TargetRow>>
  onSaved: (row: TargetRow) => void
  onCancel: () => void
}): React.ReactElement {
  const { handleSubmit, isPending, error, fieldError } = useServerForm(action, {
    onSuccess: onSaved,
  })
  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <input type="hidden" name="class_id" value={classId} />
      <input type="hidden" name="student_id" value={studentId} />
      <input type="hidden" name="set_on" value={date} />
      <TextAreaField
        label="Target"
        name="body"
        required
        rows={2}
        maxLength={PROGRESS_TEXT_MAX}
        hint="What the student is working on. It's checked at the next review."
        error={fieldError('body')}
      />
      <FormActions
        submitLabel="Save target"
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
