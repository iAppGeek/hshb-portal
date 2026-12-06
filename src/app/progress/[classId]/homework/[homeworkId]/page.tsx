import { type Metadata } from 'next'
import { notFound } from 'next/navigation'

import { requireSession } from '@/auth/require'
import {
  getCurrentAcademicYear,
  getHomeworkSheet,
  getProgressClass,
} from '@/db'
import { formatCalendarDate, todayInSchoolTz } from '@/lib/datetime'
import { recordableRange } from '@/lib/progress'
import { canRecordForClass, canViewClassProgress } from '@/lib/progressAccess'

import PageHeader from '../../../../_components/PageHeader'

import HomeworkMarkingSheet from './HomeworkMarkingSheet'

export const metadata: Metadata = { title: 'Mark homework' }

const day = (d: string): string =>
  formatCalendarDate(d, { weekday: 'short', day: 'numeric', month: 'short' })

export default async function HomeworkMarkingPage({
  params,
}: {
  params: Promise<{ classId: string; homeworkId: string }>
}): Promise<React.ReactElement> {
  const actor = await requireSession()
  const { classId, homeworkId } = await params
  const [cls, currentYear, sheet] = await Promise.all([
    getProgressClass(classId),
    getCurrentAcademicYear(),
    getHomeworkSheet(homeworkId),
  ])
  if (
    !cls ||
    !sheet ||
    sheet.homework.class_id !== cls.id ||
    !canViewClassProgress(actor, cls, currentYear.id)
  )
    notFound()
  const canRecord =
    recordableRange(cls.year, todayInSchoolTz()) !== null &&
    canRecordForClass(actor, cls, currentYear.id)
  const hw = sheet.homework

  return (
    <div className="max-w-3xl">
      <PageHeader
        title={hw.title}
        subtitle={`${cls.name} · Set ${day(hw.set_on)} · Due ${day(hw.due_on)}`}
        backHref={`/progress/${cls.id}?tab=homework`}
        backLabel="Homework"
      />
      {hw.description && (
        <p className="mb-4 text-sm whitespace-pre-line text-gray-700">
          {hw.description}
        </p>
      )}
      <HomeworkMarkingSheet
        homeworkId={hw.id}
        canRecord={canRecord}
        rows={sheet.students.map((s) => ({
          id: s.id,
          first_name: s.first_name,
          last_name: s.last_name,
          status: s.record?.status ?? null,
          note: s.record?.note ?? null,
        }))}
      />
    </div>
  )
}
