import { type Metadata } from 'next'
import { notFound } from 'next/navigation'

import { requireSession } from '@/auth/require'
import {
  getAssessmentSheet,
  getCurrentAcademicYear,
  getProgressClass,
} from '@/db'
import { formatCalendarDate, todayInSchoolTz } from '@/lib/datetime'
import { ASSESSMENT_KIND_LABELS, recordableRange } from '@/lib/progress'
import { canRecordForClass, canViewClassProgress } from '@/lib/progressAccess'

import PageHeader from '../../../../_components/PageHeader'

import MarksSheet from './MarksSheet'

export const metadata: Metadata = { title: 'Test marks' }

export default async function MarksPage({
  params,
}: {
  params: Promise<{ classId: string; assessmentId: string }>
}): Promise<React.ReactElement> {
  const actor = await requireSession()
  const { classId, assessmentId } = await params
  const [cls, currentYear, sheet] = await Promise.all([
    getProgressClass(classId),
    getCurrentAcademicYear(),
    getAssessmentSheet(assessmentId),
  ])
  if (
    !cls ||
    !sheet ||
    sheet.assessment.class_id !== cls.id ||
    !canViewClassProgress(actor, cls, currentYear.id)
  )
    notFound()
  const canRecord =
    recordableRange(cls.year, todayInSchoolTz()) !== null &&
    canRecordForClass(actor, cls, currentYear.id)
  const test = sheet.assessment

  return (
    <div className="max-w-4xl">
      <PageHeader
        title={test.title}
        subtitle={`${cls.name} · ${formatCalendarDate(test.held_on, {
          weekday: 'short',
          day: 'numeric',
          month: 'short',
        })} · ${ASSESSMENT_KIND_LABELS[test.kind]} · out of ${test.max_mark}`}
        backHref={`/progress/${cls.id}?tab=assessments`}
        backLabel="Tests"
      />
      <MarksSheet
        assessmentId={test.id}
        maxMark={test.max_mark}
        canRecord={canRecord}
        rows={sheet.students.map((s) => ({
          id: s.id,
          first_name: s.first_name,
          last_name: s.last_name,
          mark: s.result?.mark ?? null,
          absent: s.result?.absent ?? false,
          comment: s.result?.comment ?? null,
        }))}
      />
    </div>
  )
}
