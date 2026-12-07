import {
  getBehaviourCategories,
  getClassRosterOn,
  getHomeworkDue,
  getPointTotalsForDate,
  getProgressFeed,
  getProgressSkills,
  type ProgressClass,
} from '@/db'
import { formatCalendarDate } from '@/lib/datetime'
import { lessonAlerts } from '@/lib/lessonAlerts'
import type { ProgressActor } from '@/lib/progressAccess'

import AlertsStrip from './AlertsStrip'
import LessonBoard from './LessonBoard'
import RecordingDate from './RecordingDate'

/** The lesson: the chosen day's tiles, alerts and quick entry. */
export default async function StudentsTab({
  cls,
  actor,
  date,
  today,
  range,
  canRecord,
}: {
  cls: ProgressClass
  actor: ProgressActor
  date: string
  today: string
  range: { min: string; max: string } | null
  canRecord: boolean
}): Promise<React.ReactElement> {
  const [roster, totals, categories, skills, feed, homeworkDue] =
    await Promise.all([
      getClassRosterOn(cls.id, date),
      getPointTotalsForDate(cls.id, date),
      getBehaviourCategories({ activeOnly: true }),
      getProgressSkills({ activeOnly: true }),
      getProgressFeed({ classId: cls.id, from: date, to: date, limit: 1000 }),
      getHomeworkDue(cls.id, date),
    ])

  const alerts = lessonAlerts(roster, date)
  const flagged = (list: { id: string }[]): Set<string> =>
    new Set(list.map((a) => a.id))
  const allergic = flagged(alerts.allergies)
  const noPhotos = flagged(alerts.noPhotos)
  const birthdays = flagged(alerts.birthdays)

  return (
    <div>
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

      <AlertsStrip
        alerts={alerts}
        homeworkDue={homeworkDue.map((h) => ({
          id: h.id,
          title: h.title,
          href: `/progress/${cls.id}/homework/${h.id}`,
        }))}
      />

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
