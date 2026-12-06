import { type Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'

import { requireSession } from '@/auth/require'
import {
  getBehaviourCategories,
  getClassRosterOn,
  getCurrentAcademicYear,
  getPointTotalsForDate,
  getProgressClass,
  getProgressFeed,
  getProgressSkills,
} from '@/db'
import { formatCalendarDate, todayInSchoolTz } from '@/lib/datetime'
import { lessonAlerts } from '@/lib/lessonAlerts'
import { recordableRange } from '@/lib/progress'
import { canRecordForClass, canViewClassProgress } from '@/lib/progressAccess'

import PageHeader from '../../_components/PageHeader'

import AlertsStrip from './AlertsStrip'
import LessonBoard from './LessonBoard'
import RecordingDate from './RecordingDate'

export const metadata: Metadata = { title: 'Progress' }

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/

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
  searchParams: Promise<{ date?: string }>
}): Promise<React.ReactElement> {
  const actor = await requireSession()
  const [{ classId }, { date: requested }] = await Promise.all([
    params,
    searchParams,
  ])
  const [cls, currentYear] = await Promise.all([
    getProgressClass(classId),
    getCurrentAcademicYear(),
  ])
  if (!cls || !canViewClassProgress(actor, cls, currentYear.id)) notFound()

  const today = todayInSchoolTz()
  const range = recordableRange(cls.year, today)
  const date = chooseDate(requested, range, cls.year.start_date)
  const canRecord =
    range !== null && canRecordForClass(actor, cls, currentYear.id)

  const [roster, totals, categories, skills, feed] = await Promise.all([
    getClassRosterOn(cls.id, date),
    getPointTotalsForDate(cls.id, date),
    getBehaviourCategories({ activeOnly: true }),
    getProgressSkills({ activeOnly: true }),
    getProgressFeed({ classId: cls.id, from: date, to: date, limit: 1000 }),
  ])

  const alerts = lessonAlerts(roster, date)
  const flagged = (list: { id: string }[]): Set<string> =>
    new Set(list.map((a) => a.id))
  const allergic = flagged(alerts.allergies)
  const noPhotos = flagged(alerts.noPhotos)
  const birthdays = flagged(alerts.birthdays)

  return (
    <div className="max-w-5xl">
      <PageHeader
        title={`${cls.name} · Progress`}
        subtitle={`${cls.year_group} · ${cls.year.code}`}
        backHref="/progress"
        backLabel="Progress"
        action={
          <Link
            href={`/attendance?classId=${cls.id}&date=${date}`}
            className="rounded-lg bg-gray-100 px-4 py-2 text-sm font-medium text-gray-700 shadow-sm transition hover:bg-gray-200"
          >
            Register ▸
          </Link>
        }
      />

      <div className="mb-4 flex flex-wrap items-center gap-3">
        {range && <RecordingDate date={date} min={range.min} max={range.max} />}
        {!canRecord && (
          <span className="rounded-full bg-gray-100 px-3 py-1 text-xs font-medium text-gray-600">
            View only
          </span>
        )}
      </div>

      {canRecord && date !== today && (
        <p
          role="note"
          className="mb-4 rounded-lg bg-amber-50 p-3 text-sm text-amber-900 ring-1 ring-amber-200"
        >
          You’re recording for{' '}
          <strong>
            {formatCalendarDate(date, {
              weekday: 'long',
              day: 'numeric',
              month: 'long',
            })}
          </strong>
          , not today.
        </p>
      )}

      <AlertsStrip alerts={alerts} />

      <LessonBoard
        // A new day starts from that day's data.
        key={date}
        classId={cls.id}
        date={date}
        canRecord={canRecord}
        actor={{ staffId: actor.staffId, role: actor.role }}
        students={roster.map((s) => ({
          id: s.id,
          first_name: s.first_name,
          last_name: s.last_name,
          allergy: allergic.has(s.id),
          noPhoto: noPhotos.has(s.id),
          birthday: birthdays.has(s.id),
        }))}
        totals={Object.fromEntries(
          totals.map((t) => [
            t.student_id,
            { positive: t.positive, negative: t.negative },
          ]),
        )}
        categories={categories.map((c) => ({
          id: c.id,
          name: c.name,
          kind: c.kind,
        }))}
        skills={skills.map((s) => ({ id: s.id, name: s.name, kind: s.kind }))}
        classScale={cls.grading_scale}
        entries={feed.map((e) => ({
          entity: e.entity,
          id: e.id,
          student_id: e.student_id,
          class_id: e.class_id,
          date: e.date,
          title: e.title,
          value: e.value,
          scale: e.scale,
          detail: e.detail,
          created_by: e.created_by,
          created_at: e.created_at,
        }))}
      />
    </div>
  )
}
