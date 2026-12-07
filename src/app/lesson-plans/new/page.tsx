import { type Metadata } from 'next'
import { redirect } from 'next/navigation'

import { requireSession } from '@/auth/require'
import { getAllClasses, getClassesByTeacher } from '@/db'
import { isTeacher, canCreateLessonPlans } from '@/lib/permissions'

import PageHeader, { RequiredFieldsNote } from '../../_components/PageHeader'
import { saveLessonPlanAction } from '../actions'
import LessonPlanForm from '../LessonPlanForm'

export const metadata: Metadata = { title: 'Add Lesson Plan' }

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/

export default async function AddLessonPlanPage({
  searchParams,
}: {
  searchParams: Promise<{ classId?: string; date?: string }>
}) {
  const actor = await requireSession()
  const role = actor.role
  if (!canCreateLessonPlans(role)) redirect('/lesson-plans')

  const { classId, date } = await searchParams
  const staffId = actor.staffId
  const classes = isTeacher(role)
    ? await getClassesByTeacher(staffId)
    : await getAllClasses()

  return (
    <div className="max-w-2xl">
      <PageHeader
        title="Add Lesson Plan"
        subtitle={RequiredFieldsNote}
        backHref="/lesson-plans"
        backLabel="Lesson Plans"
      />
      <LessonPlanForm
        classes={classes}
        defaultClassId={classId}
        defaultDate={date && ISO_DATE.test(date) ? date : undefined}
        action={saveLessonPlanAction.bind(null, null)}
        submitLabel="Add Lesson Plan"
      />
    </div>
  )
}
