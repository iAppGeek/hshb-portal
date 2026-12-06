import 'server-only'

import { sql } from 'drizzle-orm'

import type { GradingScale } from '@/lib/progress'

import { db } from './client'

export type SummaryGrade = {
  skill_id: string
  grade: number
  scale: GradingScale
  /** The grade before it in the period on the same scale, if any. */
  previous: number | null
}

/** One student's row on a class's Summary tab. */
export type ClassSummaryRow = {
  student_id: string
  first_name: string
  last_name: string
  positive: number
  negative: number
  /** The category the student got most often, or null with no points. */
  top_category: string | null
  /** Completed or late. */
  homework_done: number
  /** Completed, late or not completed: Not assigned is left out. */
  homework_counted: number
  grades: SummaryGrade[]
  /** The latest test the student sat, as a percentage. */
  last_test_percent: number | null
  open_targets: number
  last_note: string | null
}

/**
 * Every student in the class at any time between `from` and `to`, with what
 * was recorded for them in this class in that period. All of it is worked out
 * in one query, so the page only lays it out.
 */
export async function getClassProgressSummary(
  classId: string,
  from: string,
  to: string,
): Promise<ClassSummaryRow[]> {
  const rows = await db.execute<ClassSummaryRow>(sql`
    with roster as (
      select distinct s.id, s.first_name, s.last_name
      from student_classes sc
      join students s on s.id = sc.student_id
      where sc.class_id = ${classId}
        and sc.start_date <= ${to}
        and (sc.end_date is null or sc.end_date > ${from})
    )
    select
      r.id as student_id,
      r.first_name,
      r.last_name,
      coalesce(p.positive, 0)::int as positive,
      coalesce(p.negative, 0)::int as negative,
      top.name as top_category,
      coalesce(h.done, 0)::int as homework_done,
      coalesce(h.counted, 0)::int as homework_counted,
      coalesce(g.grades, '[]'::json) as grades,
      t.percent::float8 as last_test_percent,
      coalesce(tg.open, 0)::int as open_targets,
      n.body as last_note
    from roster r
    left join lateral (
      select
        count(*) filter (where bp.value > 0) as positive,
        count(*) filter (where bp.value < 0) as negative
      from behaviour_points bp
      where bp.student_id = r.id and bp.class_id = ${classId}
        and bp.occurred_on between ${from} and ${to}
    ) p on true
    left join lateral (
      select bc.name
      from behaviour_points bp
      join behaviour_categories bc on bc.id = bp.category_id
      where bp.student_id = r.id and bp.class_id = ${classId}
        and bp.occurred_on between ${from} and ${to}
      group by bc.id, bc.name, bc.sort_order
      order by count(*) desc, bc.sort_order, bc.name
      limit 1
    ) top on true
    left join lateral (
      select
        count(*) filter (where hr.status in ('completed', 'late')) as done,
        count(*) filter (where hr.status <> 'not_assigned') as counted
      from homework_records hr
      join homework hw on hw.id = hr.homework_id
      where hr.student_id = r.id and hw.class_id = ${classId}
        and hw.due_on between ${from} and ${to}
    ) h on true
    left join lateral (
      select json_agg(json_build_object(
        'skill_id', x.skill_id,
        'grade', x.grade,
        'scale', x.scale,
        'previous', x.previous
      )) as grades
      from (
        select distinct on (sg.skill_id)
          sg.skill_id, sg.grade, sg.scale,
          lag(sg.grade) over (
            partition by sg.skill_id, sg.scale
            order by sg.assessed_on, sg.created_at
          ) as previous,
          sg.assessed_on, sg.created_at
        from skill_grades sg
        where sg.student_id = r.id and sg.class_id = ${classId}
          and sg.assessed_on between ${from} and ${to}
        order by sg.skill_id, sg.assessed_on desc, sg.created_at desc
      ) x
    ) g on true
    left join lateral (
      select round(ar.mark * 100 / a.max_mark) as percent
      from assessment_results ar
      join assessments a on a.id = ar.assessment_id
      where ar.student_id = r.id and a.class_id = ${classId}
        and not ar.absent
        and a.held_on between ${from} and ${to}
      order by a.held_on desc, a.created_at desc
      limit 1
    ) t on true
    left join lateral (
      select count(*) as open
      from student_targets st
      where st.student_id = r.id and st.class_id = ${classId}
        and st.status = 'open'
    ) tg on true
    left join lateral (
      select sn.body
      from student_notes sn
      where sn.student_id = r.id and sn.class_id = ${classId}
        and sn.noted_on between ${from} and ${to}
      order by sn.noted_on desc, sn.created_at desc
      limit 1
    ) n on true
    order by r.last_name, r.first_name, r.id
  `)
  return [...rows]
}
