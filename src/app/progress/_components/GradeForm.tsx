'use client'

import { useState } from 'react'

import {
  FormActions,
  SelectField,
  TextAreaField,
  useServerForm,
} from '@/components/form'
import type { GradeRow } from '@/db'
import type { ActionResult } from '@/lib/action'
import {
  SCALE_GRADES,
  scaleForSkill,
  type GradingScale,
  type SkillKind,
} from '@/lib/progress'

export type SkillOption = { id: string; name: string; kind: SkillKind }

/** Records one skill grade for one student, on the scale the skill calls for. */
export default function GradeForm({
  classId,
  studentId,
  date,
  skills,
  classScale,
  action,
  onSaved,
  onCancel,
}: {
  classId: string
  studentId: string
  date: string
  skills: SkillOption[]
  classScale: GradingScale
  action: (formData: FormData) => Promise<ActionResult<GradeRow>>
  onSaved: (row: GradeRow) => void
  onCancel: () => void
}): React.ReactElement {
  const [skillId, setSkillId] = useState(skills[0]?.id ?? '')
  const skill = skills.find((s) => s.id === skillId)
  const scale = skill ? scaleForSkill(skill.kind, classScale) : classScale
  const { handleSubmit, isPending, error, fieldError } = useServerForm(action, {
    onSuccess: onSaved,
  })

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <input type="hidden" name="class_id" value={classId} />
      <input type="hidden" name="student_id" value={studentId} />
      <input type="hidden" name="assessed_on" value={date} />
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <SelectField
          label="Skill"
          name="skill_id"
          required
          value={skillId}
          onChange={setSkillId}
          options={skills.map((s) => ({ value: s.id, label: s.name }))}
          error={fieldError('skill_id')}
        />
        <SelectField
          // A new scale starts from no grade chosen.
          key={scale}
          label="Grade"
          name="grade"
          required
          placeholder="Choose…"
          options={[...SCALE_GRADES[scale]]
            .reverse()
            .map((g) => ({ value: String(g.value), label: g.label }))}
          error={fieldError('grade')}
        />
      </div>
      <TextAreaField
        label="Comment"
        name="comment"
        rows={2}
        error={fieldError('comment')}
      />
      <FormActions
        submitLabel="Save grade"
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
