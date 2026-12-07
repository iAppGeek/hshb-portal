import { type Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'

import { requireSession } from '@/auth/require'
import {
  getBehaviourCategories,
  getCurrentAcademicYear,
  getLatestGrades,
  getOpenTargets,
  getProgressClass,
  getProgressFeed,
  getProgressSkills,
  getStudentInClass,
  getStudentPointSummary,
} from '@/db'
import { todayInSchoolTz } from '@/lib/datetime'
import { personName } from '@/lib/format'
import { lessonAlerts } from '@/lib/lessonAlerts'
import {
  NOTE_KIND_LABELS,
  recordableRange,
  type NoteKind,
} from '@/lib/progress'
import { canRecordForClass, canViewClassProgress } from '@/lib/progressAccess'

import PageHeader from '../../../../_components/PageHeader'
import SectionCard from '../../../../_components/SectionCard'
import { withEditRights } from '../../../_components/editRights'
import Timeline from '../../../_components/Timeline'
import TargetList from '../../../_components/TargetList'

import StudentAdd from './StudentAdd'

export const metadata: Metadata = { title: 'Student progress' }

const PAGE_SIZE = 30

function Trend({
  previous,
  grade,
}: {
  previous: number | null
  grade: number
}): React.ReactElement | null {
  if (previous === null || previous === grade) return null
  return grade > previous ? (
    <span className="text-green-700" aria-label="up">
      ↑
    </span>
  ) : (
    <span className="text-red-700" aria-label="down">
      ↓
    </span>
  )
}

export default async function StudentProgressPage({
  params,
  searchParams,
}: {
  params: Promise<{ classId: string; studentId: string }>
  searchParams: Promise<{ page?: string }>
}): Promise<React.ReactElement> {
  const actor = await requireSession()
  const [{ classId, studentId }, { page: qPage }] = await Promise.all([
    params,
    searchParams,
  ])
  const [cls, currentYear] = await Promise.all([
    getProgressClass(classId),
    getCurrentAcademicYear(),
  ])
  if (!cls || !canViewClassProgress(actor, cls, currentYear.id)) notFound()
  const student = await getStudentInClass(cls, studentId)
  if (!student) notFound()

  const today = todayInSchoolTz()
  const range = recordableRange(cls.year, today)
  // The class's academic year, up to today.
  const from = cls.year.start_date
  const to = range?.max ?? cls.year.start_date
  const page = Math.max(1, Number.parseInt(qPage ?? '1', 10) || 1)

  const [points, grades, feed, notes, categories, skills, targets] =
    await Promise.all([
      getStudentPointSummary(student.id, from, to),
      getLatestGrades(student.id, from, to),
      getProgressFeed({
        studentId: student.id,
        from,
        to,
        limit: PAGE_SIZE + 1,
        offset: (page - 1) * PAGE_SIZE,
      }),
      getProgressFeed({
        studentId: student.id,
        from,
        to,
        types: ['student_note'],
        limit: 3,
      }),
      getBehaviourCategories(),
      getProgressSkills(),
      getOpenTargets(student.id),
    ])

  const entries = await withEditRights(
    feed.slice(0, PAGE_SIZE),
    actor,
    currentYear.id,
    today,
    [cls],
  )
  const hasMore = feed.length > PAGE_SIZE

  const canRecord =
    range !== null && canRecordForClass(actor, cls, currentYear.id)
  const alerts = lessonAlerts([student], today)
  const positive = points
    .filter((p) => p.kind === 'positive')
    .reduce((n, p) => n + p.count, 0)
  const negative = points
    .filter((p) => p.kind === 'negative')
    .reduce((n, p) => n + p.count, 0)
  const names = Object.fromEntries([
    ...categories.map((c) => [c.id, c.name]),
    ...skills.map((s) => [s.id, s.name]),
  ])

  return (
    <div className="max-w-4xl space-y-6">
      <PageHeader
        title={personName(student)}
        subtitle={`${cls.name} · ${cls.year.code}`}
        backHref={`/progress/${cls.id}`}
        backLabel={cls.name}
        action={
          <div className="flex flex-wrap items-center gap-3">
            <Link
              href={`/incidents/new?type=behaviour&studentId=${student.id}`}
              className="rounded-lg bg-gray-100 px-4 py-2 text-sm font-medium text-gray-700 shadow-sm transition hover:bg-gray-200"
            >
              Report incident ▸
            </Link>
            <Link
              href={`/students/${student.id}`}
              className="rounded-lg bg-gray-100 px-4 py-2 text-sm font-medium text-gray-700 shadow-sm transition hover:bg-gray-200"
            >
              Full record ▸
            </Link>
          </div>
        }
      />

      {(alerts.allergies.length > 0 ||
        alerts.noPhotos.length > 0 ||
        alerts.leavesAlone.length > 0) && (
        <div className="flex flex-wrap gap-2 text-sm">
          {alerts.allergies.map((a) => (
            <span
              key="allergy"
              className="rounded-full bg-red-50 px-3 py-1 text-red-800 ring-1 ring-red-200"
            >
              Allergy: {a.allergy}
            </span>
          ))}
          {alerts.noPhotos.length > 0 && (
            <span className="rounded-full bg-amber-50 px-3 py-1 text-amber-800 ring-1 ring-amber-200">
              No photos
            </span>
          )}
          {alerts.leavesAlone.length > 0 && (
            <span className="rounded-full bg-blue-50 px-3 py-1 text-blue-800 ring-1 ring-blue-200">
              May leave alone
            </span>
          )}
        </div>
      )}

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <SectionCard title="Points this year">
          <div className="space-y-2 p-4 text-sm">
            <p className="text-lg font-semibold tabular-nums">
              <span className="text-green-700">+{positive}</span>{' '}
              <span className="text-red-700">−{negative}</span>
            </p>
            <ul className="space-y-1 text-gray-700">
              {points.map((p) => (
                <li key={p.category_id} className="flex justify-between">
                  <span>{p.name}</span>
                  <span className="tabular-nums">{p.count}</span>
                </li>
              ))}
            </ul>
          </div>
        </SectionCard>
        <SectionCard title="Latest grades">
          <div className="p-4 text-sm">
            {grades.length === 0 ? (
              <p className="text-gray-400">No grades yet.</p>
            ) : (
              <ul className="space-y-2">
                {grades.map((g) => (
                  <li key={g.skill_id}>
                    <p className="flex justify-between gap-2">
                      <span className="font-medium text-gray-900">
                        {g.skill_name}
                      </span>
                      <span>
                        {g.label}{' '}
                        <Trend previous={g.previous} grade={g.grade} />
                      </span>
                    </p>
                    {g.history.length > 1 && (
                      <p className="text-xs text-gray-400">
                        This year: {g.history.join(' → ')}
                      </p>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </div>
        </SectionCard>
        <SectionCard title="Open targets">
          <div className="p-4">
            <TargetList
              targets={targets.map((t) => ({
                id: t.id,
                body: t.body,
                set_on: t.set_on,
              }))}
              canRecord={canRecord}
            />
          </div>
        </SectionCard>
        <SectionCard title="Recent notes">
          <div className="p-4 text-sm">
            {notes.length === 0 ? (
              <p className="text-gray-400">No notes yet.</p>
            ) : (
              <ul className="space-y-2">
                {notes.map((n) => (
                  <li key={n.id}>
                    <p className="text-xs text-gray-500">
                      {NOTE_KIND_LABELS[n.title as NoteKind] ?? n.title}
                    </p>
                    <p className="line-clamp-3 text-gray-700">{n.detail}</p>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </SectionCard>
      </div>

      {canRecord && range && (
        <SectionCard title="Add">
          <StudentAdd
            classId={cls.id}
            studentId={student.id}
            dateRange={range}
            categories={categories
              .filter((c) => c.active)
              .map((c) => ({ id: c.id, name: c.name, kind: c.kind }))}
            skills={skills
              .filter((s) => s.active)
              .map((s) => ({ id: s.id, name: s.name, kind: s.kind }))}
            classScale={cls.grading_scale}
          />
        </SectionCard>
      )}

      <SectionCard title="Timeline">
        <Timeline
          classId={cls.id}
          actor={{ staffId: actor.staffId, role: actor.role }}
          entries={entries}
          names={names}
          categories={categories
            .filter((c) => c.active)
            .map((c) => ({ id: c.id, name: c.name }))}
          dateRange={range}
        />
        {(page > 1 || hasMore) && (
          <nav className="flex justify-between border-t border-gray-100 px-6 py-3 text-sm">
            {page > 1 ? (
              <Link
                href={`?page=${page - 1}`}
                className="font-medium text-blue-600 hover:text-blue-800"
              >
                ← Newer
              </Link>
            ) : (
              <span />
            )}
            {hasMore && (
              <Link
                href={`?page=${page + 1}`}
                className="font-medium text-blue-600 hover:text-blue-800"
              >
                Older →
              </Link>
            )}
          </nav>
        )}
      </SectionCard>
    </div>
  )
}
