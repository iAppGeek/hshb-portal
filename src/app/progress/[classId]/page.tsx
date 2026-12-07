import { type Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'

import { requireSession } from '@/auth/require'
import TabBar from '@/components/TabBar'
import {
  getCurrentAcademicYear,
  getLessonPlanIdForClassDate,
  getProgressClass,
} from '@/db'
import { todayInSchoolTz } from '@/lib/datetime'
import { canCreateLessonPlans } from '@/lib/permissions'
import { recordableRange } from '@/lib/progress'
import { canRecordForClass, canViewClassProgress } from '@/lib/progressAccess'

import PageHeader from '../../_components/PageHeader'

import ActivityTab, { type ActivityParams } from './ActivityTab'
import AssessmentsTab from './AssessmentsTab'
import HomeworkTab from './HomeworkTab'
import StudentsTab from './StudentsTab'
import SummaryTab, { type SummaryParams } from './SummaryTab'

export const metadata: Metadata = { title: 'Progress' }

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/

const TABS = [
  { key: 'students', label: 'Students' },
  { key: 'summary', label: 'Summary' },
  { key: 'homework', label: 'Homework' },
  { key: 'assessments', label: 'Tests' },
  { key: 'activity', label: 'Activity' },
] as const
type TabKey = (typeof TABS)[number]['key']

const headerLink =
  'rounded-lg bg-gray-100 px-4 py-2 text-sm font-medium text-gray-700 shadow-sm transition hover:bg-gray-200'

/** The requested day if the class's year allows it; otherwise its latest. */
function chooseDate(
  requested: string | undefined,
  range: { min: string; max: string } | null,
  yearStart: string,
): string {
  if (!range) return yearStart
  if (
    requested &&
    ISO_DATE.test(requested) &&
    requested >= range.min &&
    requested <= range.max
  )
    return requested
  return range.max
}

export default async function LessonPage({
  params,
  searchParams,
}: {
  params: Promise<{ classId: string }>
  searchParams: Promise<
    { date?: string; tab?: string } & SummaryParams & ActivityParams
  >
}): Promise<React.ReactElement> {
  const actor = await requireSession()
  const [{ classId }, query] = await Promise.all([params, searchParams])
  const [cls, currentYear] = await Promise.all([
    getProgressClass(classId),
    getCurrentAcademicYear(),
  ])
  if (!cls || !canViewClassProgress(actor, cls, currentYear.id)) notFound()

  const today = todayInSchoolTz()
  const range = recordableRange(cls.year, today)
  const date = chooseDate(query.date, range, cls.year.start_date)
  const canRecord =
    range !== null && canRecordForClass(actor, cls, currentYear.id)
  const planId = await getLessonPlanIdForClassDate(cls.id, date)
  const tab: TabKey = TABS.some((t) => t.key === query.tab)
    ? (query.tab as TabKey)
    : 'students'
  const progressActor = { staffId: actor.staffId, role: actor.role }

  return (
    <div className="max-w-5xl">
      <PageHeader
        title={`${cls.name} · Progress`}
        subtitle={`${cls.year_group} · ${cls.year.code}`}
        backHref="/progress"
        backLabel="Progress"
        action={
          <div className="flex flex-wrap items-center gap-3">
            {planId ? (
              <Link href={`/lesson-plans/${planId}`} className={headerLink}>
                Plan ▸
              </Link>
            ) : (
              canRecord &&
              canCreateLessonPlans(actor.role) && (
                <Link
                  href={`/lesson-plans/new?classId=${cls.id}&date=${date}`}
                  className={headerLink}
                >
                  Add plan ▸
                </Link>
              )
            )}
            <Link
              href={`/attendance?classId=${cls.id}&date=${date}`}
              className={headerLink}
            >
              Register ▸
            </Link>
          </div>
        }
      />

      <div className="print:hidden">
        <TabBar
          ariaLabel="Progress"
          current={tab}
          tabs={TABS.map((t) => ({
            key: t.key,
            label: t.label,
            href: `/progress/${cls.id}?tab=${t.key}&date=${date}`,
          }))}
        />
      </div>

      {tab === 'students' && (
        <StudentsTab
          cls={cls}
          actor={progressActor}
          date={date}
          today={today}
          range={range}
          canRecord={canRecord}
        />
      )}
      {tab === 'summary' && (
        <SummaryTab cls={cls} today={today} query={query} />
      )}
      {tab === 'homework' && (
        <HomeworkTab
          cls={cls}
          actor={progressActor}
          currentYearId={currentYear.id}
          today={today}
          range={range}
          canRecord={canRecord}
        />
      )}
      {tab === 'assessments' && (
        <AssessmentsTab
          cls={cls}
          actor={progressActor}
          currentYearId={currentYear.id}
          today={today}
          range={range}
          canRecord={canRecord}
        />
      )}
      {tab === 'activity' && (
        <ActivityTab
          cls={cls}
          actor={progressActor}
          currentYearId={currentYear.id}
          today={today}
          range={range}
          query={query}
        />
      )}
    </div>
  )
}
