import { getActor } from '@/auth/require'
import { getCurrentAcademicYear, getProgressFeed } from '@/db'
import { toCsv } from '@/lib/csv'
import { formatDateTimeInSchoolTz, todayInSchoolTz } from '@/lib/datetime'
import { canViewProgressChangeLog } from '@/lib/permissions'
import { ENTRY_LABELS } from '@/lib/progress'

import { entryHeadline } from '../_components/entries'
import { resolveSchoolFeed } from '../schoolFeed'

const MAX_ROWS = 10_000

const HEADER = [
  'Lesson date',
  'Class',
  'Student',
  'Type',
  'Entry',
  'Detail',
  'Added by',
  'Added at',
  'Edited by',
  'Edited at',
]

/**
 * The school activity feed as a CSV download, for admin and headteacher: the
 * same filters as /progress?view=activity, up to 10,000 entries.
 */
export async function GET(request: Request): Promise<Response> {
  const actor = await getActor()
  if (!actor) return new Response('Not signed in', { status: 401 })
  if (!canViewProgressChangeLog(actor.role))
    return new Response('Not allowed', { status: 403 })

  const query = Object.fromEntries(new URL(request.url).searchParams)
  const currentYear = await getCurrentAcademicYear()
  const feed = await resolveSchoolFeed(query, currentYear.id, todayInSchoolTz())
  const entries = await getProgressFeed({
    ...feed.filter,
    limit: MAX_ROWS,
    offset: 0,
  })

  const rows = [
    HEADER,
    ...entries.map((e) => [
      e.date,
      e.class_name,
      `${e.student_first_name} ${e.student_last_name}`,
      ENTRY_LABELS[e.entity],
      entryHeadline(e),
      e.detail ?? '',
      e.created_by_name,
      formatDateTimeInSchoolTz(e.created_at),
      e.updated_by_name ?? '',
      e.updated_by_name ? formatDateTimeInSchoolTz(e.updated_at) : '',
    ]),
  ]
  return new Response(toCsv(rows), {
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="progress-activity-${feed.from}-to-${feed.to}.csv"`,
    },
  })
}
