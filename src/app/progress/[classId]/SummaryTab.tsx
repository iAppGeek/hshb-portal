import {
  getClassProgressSummary,
  getProgressSkills,
  getReviewPeriods,
  type ProgressClass,
} from '@/db'
import { choosePeriod } from '@/lib/progress'

import PrintButton from '../../classes/PrintButton'
import PeriodPicker from '../_components/PeriodPicker'

import SummaryTable from './SummaryTable'

export type SummaryParams = { period?: string; from?: string; to?: string }

/**
 * The Summary tab: one row per student for a period, ready for a review
 * evening, and printable as one class sheet.
 */
export default async function SummaryTab({
  cls,
  today,
  query,
}: {
  cls: ProgressClass
  today: string
  query: SummaryParams
}): Promise<React.ReactElement> {
  const [periods, skills] = await Promise.all([
    getReviewPeriods(cls.academic_year_id),
    getProgressSkills(),
  ])
  const period = choosePeriod(query, cls.year, today, periods)
  const rows = await getClassProgressSummary(cls.id, period.from, period.to)
  // Active skills, plus any archived one that has a grade in the period.
  const graded = new Set(rows.flatMap((r) => r.grades.map((g) => g.skill_id)))
  const columns = skills.filter((s) => s.active || graded.has(s.id))

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3 print:hidden">
        <PeriodPicker
          value={period.key}
          from={period.from}
          to={period.to}
          periods={periods}
          min={cls.year.start_date}
          max={cls.year.end_date}
          keep={{ tab: 'summary' }}
        />
        <PrintButton label="Print class sheet" />
      </div>
      <h2 className="hidden text-lg font-semibold print:block">
        {cls.name} · {period.label}
      </h2>
      <SummaryTable
        classId={cls.id}
        rows={rows}
        skills={columns.map((s) => ({ id: s.id, name: s.name }))}
      />
    </div>
  )
}
