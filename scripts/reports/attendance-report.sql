-- Attendance report data: the current academic year, from its start to today.
--
-- Read-only: one SELECT, no writes, no functions. It returns a single row with
-- a single JSON column; scripts/reports/attendance-report.mjs turns that JSON
-- into the PDF.
--
-- Run against production with psql (DATABASE_URL from the Supabase dashboard):
--   psql "$DATABASE_URL" -X -A -t -f scripts/reports/attendance-report.sql -o attendance-report.json
-- or paste the whole file into the Supabase dashboard's SQL editor and copy
-- the single cell it returns.
--
-- Rules:
-- * School days are the dates on which at least one class took a register:
--   Saturdays, and Wednesdays on which a class that has Wednesday lessons
--   took one. Registers on any other weekday, and Wednesday registers for
--   classes without Wednesday lessons, are excluded and listed as anomalies.
-- * Nursery, Reception, Year 1 and Year 2 have no Wednesday lessons. The stage
--   comes from the class's year group, or its name when the year group is not
--   a recognised stage (same order as compareClasses in src/lib/classes.ts).
-- * A class is expected to take a register on every school day that applies
--   to it, from when it was created (or its first register, if earlier).
-- * A student's sessions follow the portal's register roster: every taken
--   register where they were enrolled that day, or were marked. Present and
--   late count as attended; absent and unmarked do not.
-- * Students who have left the school (students.active = false) are excluded
--   from every figure, including the attendance they had before leaving.
-- * Test classes (year group or name starting "Test"), and classes with no
--   students and no registers this year, are left out and listed by name.
with
params as (
  select (now() at time zone 'Europe/London')::date as as_of
),
yr as (
  select ay.id, ay.code, ay.start_date,
    least(ay.end_date, p.as_of) as end_date, p.as_of
  from academic_years ay
  cross join params p
  where ay.is_current
),
cls_all as (
  select c.id, c.name, c.year_group, c.room_number, c.active, c.created_at,
    nullif(trim(coalesce(nullif(st.display_name, ''),
      concat_ws(' ', st.title, st.first_name, st.last_name))), '') as teacher,
    coalesce(yg.stage, nm.stage, 900) as stage_rank,
    coalesce(yg.stage, nm.stage, 900) not between 0 and 3 as has_wednesday
  from classes c
  join yr on yr.id = c.academic_year_id
  left join staff st on st.id = c.teacher_id
  cross join lateral (
    select case
      when t ~ '^(nursery|pre-?school)' then 0
      when t ~ '^reception' then 1
      when t ~ '^(year\s*)?\d+' then 1 + substring(t from '^(?:year\s*)?(\d+)')::int
      when t ~ '^gcse' then 100 + case
        when t ~ '^gcse\s*(iii|3)\M' then 3
        when t ~ '^gcse\s*(ii|2)\M' then 2
        when t ~ '^gcse\s*(i|1)\M' then 1
        else 0 end
      when t ~ '^a[\s-]*levels?\M' then 200
      when t ~ '^test' then 1000
    end
    from (select lower(trim(c.year_group))) x(t)
  ) yg(stage)
  cross join lateral (
    select case
      when t ~ '^(nursery|pre-?school)' then 0
      when t ~ '^reception' then 1
      when t ~ '^(year\s*)?\d+' then 1 + substring(t from '^(?:year\s*)?(\d+)')::int
      when t ~ '^gcse' then 100 + case
        when t ~ '^gcse\s*(iii|3)\M' then 3
        when t ~ '^gcse\s*(ii|2)\M' then 2
        when t ~ '^gcse\s*(i|1)\M' then 1
        else 0 end
      when t ~ '^a[\s-]*levels?\M' then 200
      when t ~ '^test' then 1000
    end
    from (select lower(trim(c.name))) x(t)
  ) nm(stage)
),
cls as (
  select * from cls_all where stage_rank <> 1000
),
-- Every register taken this year to date, and whether it counts.
regs as (
  select r.class_id, r.date,
    case extract(isodow from r.date)
      when 3 then 'wed' when 6 then 'sat' else 'other' end as day_type,
    extract(isodow from r.date) = 6
      or (extract(isodow from r.date) = 3 and c.has_wednesday) as counted
  from attendance_registers r
  join cls c on c.id = r.class_id
  cross join yr
  where r.date between yr.start_date and yr.end_date
),
school_days as (
  select date, min(day_type) as day_type
  from regs
  where counted
  group by date
),
-- When each class was running: from creation (or its first register, if
-- earlier) to today, or to its last register if it has been closed.
class_window as (
  select c.id as class_id,
    greatest(yr.start_date, least(
      coalesce((c.created_at at time zone 'Europe/London')::date, yr.start_date),
      coalesce(fr.first_reg, yr.end_date))) as from_date,
    case when c.active then yr.end_date else fr.last_reg end as to_date
  from cls c
  cross join yr
  left join (
    select class_id, min(date) as first_reg, max(date) as last_reg
    from regs where counted group by class_id
  ) fr on fr.class_id = c.id
  where fr.class_id is not null
     or (c.active and exists (
       select 1 from student_classes sc
       where sc.class_id = c.id
         and sc.start_date <= yr.end_date
         and (sc.end_date is null or sc.end_date > yr.start_date)))
),
class_days as (
  select w.class_id, d.date, d.day_type, r.class_id is not null as taken
  from class_window w
  join cls c on c.id = w.class_id
  join school_days d
    on d.date between w.from_date and w.to_date
   and (d.day_type = 'sat' or c.has_wednesday)
  left join regs r on r.class_id = w.class_id and r.date = d.date and r.counted
),
roster as (
  select r.class_id, r.date, r.day_type, sc.student_id
  from regs r
  join student_classes sc
    on sc.class_id = r.class_id
   and sc.start_date <= r.date
   and (sc.end_date is null or sc.end_date > r.date)
  where r.counted
  union
  select r.class_id, r.date, r.day_type, a.student_id
  from regs r
  join attendance a on a.class_id = r.class_id and a.date = r.date
  where r.counted
),
sessions as (
  select ro.class_id, ro.date, ro.day_type, ro.student_id, a.status,
    coalesce(a.status in ('present', 'late'), false) as attended
  from roster ro
  join students s on s.id = ro.student_id and s.active
  left join attendance a
    on a.class_id = ro.class_id
   and a.student_id = ro.student_id
   and a.date = ro.date
),
-- Students in each class this year (not leavers), and whether still in it.
members as (
  select class_id, student_id, bool_or(is_current) as is_current
  from (
    select sc.class_id, sc.student_id,
      sc.start_date <= yr.as_of
        and (sc.end_date is null or sc.end_date > yr.as_of) as is_current
    from student_classes sc
    join class_window w on w.class_id = sc.class_id
    join students s on s.id = sc.student_id and s.active
    cross join yr
    where sc.start_date <= yr.end_date
      and (sc.end_date is null or sc.end_date > yr.start_date)
    union all
    select class_id, student_id, false from sessions
  ) m
  group by class_id, student_id
),
current_classes as (
  select sc.student_id,
    string_agg(c.name, ', ' order by c.stage_rank, c.name) as names
  from student_classes sc
  join cls c on c.id = sc.class_id
  cross join yr
  where sc.start_date <= yr.as_of
    and (sc.end_date is null or sc.end_date > yr.as_of)
  group by sc.student_id
),
student_class as (
  select m.class_id, m.student_id, m.is_current,
    count(se.date) as possible,
    count(*) filter (where se.attended) as attended,
    count(*) filter (where se.day_type = 'wed') as wed_possible,
    count(*) filter (where se.day_type = 'wed' and se.attended) as wed_attended,
    count(*) filter (where se.day_type = 'sat') as sat_possible,
    count(*) filter (where se.day_type = 'sat' and se.attended) as sat_attended,
    count(*) filter (where se.status = 'late') as late,
    count(*) filter (where se.status = 'absent') as absent,
    count(*) filter (where se.date is not null and se.status is null) as unmarked
  from members m
  left join sessions se
    on se.class_id = m.class_id and se.student_id = m.student_id
  group by m.class_id, m.student_id, m.is_current
),
class_totals as (
  select class_id,
    count(*) as possible,
    count(*) filter (where attended) as attended,
    count(*) filter (where day_type = 'wed') as wed_possible,
    count(*) filter (where day_type = 'wed' and attended) as wed_attended,
    count(*) filter (where day_type = 'sat') as sat_possible,
    count(*) filter (where day_type = 'sat' and attended) as sat_attended,
    count(*) filter (where status = 'late') as late,
    count(*) filter (where status = 'absent') as absent,
    count(*) filter (where status is null) as unmarked
  from sessions
  group by class_id
),
class_registers as (
  select class_id,
    count(*) filter (where day_type = 'sat') as sat_expected,
    count(*) filter (where day_type = 'sat' and taken) as sat_taken,
    count(*) filter (where day_type = 'wed') as wed_expected,
    count(*) filter (where day_type = 'wed' and taken) as wed_taken,
    coalesce(json_agg(json_build_object('date', date, 'day', day_type)
      order by date) filter (where not taken), '[]') as missing
  from class_days
  group by class_id
),
class_day_counts as (
  select class_id, date,
    count(*) as possible,
    count(*) filter (where attended) as attended
  from sessions
  group by class_id, date
),
class_leavers as (
  select sc.class_id, count(distinct sc.student_id) as leavers
  from student_classes sc
  join students s on s.id = sc.student_id and not s.active
  cross join yr
  where sc.start_date <= yr.end_date
    and (sc.end_date is null or sc.end_date > yr.start_date)
  group by sc.class_id
),
-- One row per student per school day, across all their classes.
student_days as (
  select student_id, date, day_type, bool_or(attended) as attended
  from sessions
  group by student_id, date, day_type
),
student_totals as (
  select s.id as student_id, s.first_name, s.last_name, s.student_code,
    cc.names as classes,
    count(sd.date) as possible,
    count(*) filter (where sd.attended) as attended,
    count(*) filter (where sd.day_type = 'wed') as wed_possible,
    count(*) filter (where sd.day_type = 'wed' and sd.attended) as wed_attended,
    count(*) filter (where sd.day_type = 'sat') as sat_possible,
    count(*) filter (where sd.day_type = 'sat' and sd.attended) as sat_attended
  from student_days sd
  join students s on s.id = sd.student_id
  left join current_classes cc on cc.student_id = s.id
  group by s.id, cc.names
),
-- Ranked only with sessions on at least half the school days open to them
-- (Saturdays, plus Wednesdays if any of their classes has Wednesday lessons),
-- so a recent joiner with 2 out of 2 does not top the table.
ranked as (
  select st.*,
    round(100.0 * st.attended / st.possible, 1) as pct,
    st.possible * 2 >= (select count(*) from school_days where day_type = 'sat')
      + case when exists (
          select 1 from members m join cls c on c.id = m.class_id
          where m.student_id = st.student_id and c.has_wednesday)
        then (select count(*) from school_days where day_type = 'wed') else 0 end
      as eligible
  from student_totals st
  where st.possible > 0
)
select json_build_object(
  'generated_at', to_char(now() at time zone 'Europe/London', 'YYYY-MM-DD HH24:MI'),
  'year', (select json_build_object('code', code, 'start_date', start_date,
    'as_of', as_of) from yr),
  'school', json_build_object(
    'wed_days', (select count(*) from school_days where day_type = 'wed'),
    'sat_days', (select count(*) from school_days where day_type = 'sat'),
    'first_day', (select min(date) from school_days),
    'last_day', (select max(date) from school_days),
    'days', (
      select coalesce(json_agg(json_build_object(
        'date', d.date, 'day', d.day_type,
        'taken', (select count(*) from class_days cd
                  where cd.date = d.date and cd.taken),
        'expected', (select count(*) from class_days cd where cd.date = d.date)
      ) order by d.date), '[]')
      from school_days d
    ),
    'students', (select count(distinct student_id) from members
                 where is_current),
    'students_with_sessions', (select count(*) from student_totals
                               where possible > 0),
    'students_no_sessions', (
      select count(distinct student_id) from members
      where student_id not in (select student_id from student_totals)),
    'leavers_excluded', (
      select count(distinct sc.student_id)
      from student_classes sc
      join class_window w on w.class_id = sc.class_id
      join students s on s.id = sc.student_id and not s.active
      cross join yr
      where sc.start_date <= yr.end_date
        and (sc.end_date is null or sc.end_date > yr.start_date)),
    'possible', (select count(*) from student_days),
    'attended', (select count(*) from student_days where attended),
    'wed_possible', (select count(*) from student_days where day_type = 'wed'),
    'wed_attended', (select count(*) from student_days
                     where day_type = 'wed' and attended),
    'sat_possible', (select count(*) from student_days where day_type = 'sat'),
    'sat_attended', (select count(*) from student_days
                     where day_type = 'sat' and attended),
    'late', (select count(*) from sessions where status = 'late'),
    'unmarked', (select count(*) from sessions where status is null),
    'registers_expected', (select count(*) from class_days),
    'registers_taken', (select count(*) from class_days where taken),
    'wed_registers_expected', (select count(*) from class_days
                               where day_type = 'wed'),
    'wed_registers_taken', (select count(*) from class_days
                            where day_type = 'wed' and taken),
    'sat_registers_expected', (select count(*) from class_days
                               where day_type = 'sat'),
    'sat_registers_taken', (select count(*) from class_days
                            where day_type = 'sat' and taken),
    'ranked_students', (select count(*) from ranked where eligible),
    'perfect_attendance', (select count(*) from ranked
                           where eligible and attended = possible),
    'top', (
      select coalesce(json_agg(t order by t.pct desc, t.possible desc,
        t.last_name, t.first_name), '[]')
      from (
        select student_id, first_name, last_name, student_code, classes,
          possible, attended, pct, wed_possible, wed_attended,
          sat_possible, sat_attended
        from ranked where eligible
        order by pct desc, possible desc, last_name, first_name
        limit 10
      ) t
    ),
    'perfect', (
      select coalesce(json_agg(t order by t.last_name, t.first_name), '[]')
      from (
        select first_name, last_name, classes
        from ranked where eligible and attended = possible
        order by last_name, first_name
        limit 60
      ) t
    ),
    'bottom', (
      select coalesce(json_agg(t order by t.pct, t.possible - t.attended desc,
        t.last_name, t.first_name), '[]')
      from (
        select student_id, first_name, last_name, student_code, classes,
          possible, attended, pct, wed_possible, wed_attended,
          sat_possible, sat_attended
        from ranked where eligible
        order by pct, possible - attended desc, last_name, first_name
        limit 10
      ) t
    ),
    'excluded_classes', (
      select coalesce(json_agg(json_build_object(
        'class', c.name,
        'reason', case when c.stage_rank = 1000 then 'test class'
          else 'no students or registers' end
      ) order by c.name), '[]')
      from cls_all c
      where c.id not in (select class_id from class_window)
        and (c.active or c.stage_rank = 1000)
    ),
    'anomalies', (
      select coalesce(json_agg(json_build_object(
        'class', c.name, 'date', r.date,
        'weekday', trim(to_char(r.date, 'Day')),
        'reason', case when r.day_type = 'wed'
          then 'Wednesday register for a class without Wednesday lessons'
          else 'Register on a day the school does not run' end
      ) order by r.date, c.stage_rank, c.name), '[]')
      from regs r join cls c on c.id = r.class_id
      where not r.counted
    )
  ),
  'classes', (
    select coalesce(json_agg(json_build_object(
      'id', c.id, 'name', c.name, 'year_group', c.year_group,
      'room', c.room_number, 'teacher', c.teacher, 'active', c.active,
      'has_wednesday', c.has_wednesday,
      'from_date', w.from_date,
      'registers', json_build_object(
        'sat_expected', coalesce(cr.sat_expected, 0),
        'sat_taken', coalesce(cr.sat_taken, 0),
        'wed_expected', coalesce(cr.wed_expected, 0),
        'wed_taken', coalesce(cr.wed_taken, 0),
        'missing', coalesce(cr.missing, '[]')),
      'totals', json_build_object(
        'possible', coalesce(ct.possible, 0),
        'attended', coalesce(ct.attended, 0),
        'wed_possible', coalesce(ct.wed_possible, 0),
        'wed_attended', coalesce(ct.wed_attended, 0),
        'sat_possible', coalesce(ct.sat_possible, 0),
        'sat_attended', coalesce(ct.sat_attended, 0),
        'late', coalesce(ct.late, 0),
        'absent', coalesce(ct.absent, 0),
        'unmarked', coalesce(ct.unmarked, 0)),
      'days', (
        select coalesce(json_agg(json_build_object(
          'date', cd.date, 'day', cd.day_type, 'taken', cd.taken,
          'attended', coalesce(dc.attended, 0),
          'possible', coalesce(dc.possible, 0)
        ) order by cd.date), '[]')
        from class_days cd
        left join class_day_counts dc
          on dc.class_id = cd.class_id and dc.date = cd.date
        where cd.class_id = c.id
      ),
      'current_students', (select count(*) from members m
                           where m.class_id = c.id and m.is_current),
      'leavers_excluded', coalesce(cl.leavers, 0),
      'students', (
        select coalesce(json_agg(json_build_object(
          'student_id', s.id, 'first_name', s.first_name,
          'last_name', s.last_name, 'student_code', s.student_code,
          'current', sc.is_current,
          'now_in', case when sc.is_current then null else cc.names end,
          'possible', sc.possible, 'attended', sc.attended,
          'wed_possible', sc.wed_possible, 'wed_attended', sc.wed_attended,
          'sat_possible', sc.sat_possible, 'sat_attended', sc.sat_attended,
          'late', sc.late, 'absent', sc.absent, 'unmarked', sc.unmarked
        ) order by sc.is_current desc, s.last_name, s.first_name), '[]')
        from student_class sc
        join students s on s.id = sc.student_id
        left join current_classes cc on cc.student_id = s.id
        where sc.class_id = c.id
      )
    ) order by c.stage_rank, c.name), '[]')
    from cls c
    join class_window w on w.class_id = c.id
    left join class_registers cr on cr.class_id = c.id
    left join class_totals ct on ct.class_id = c.id
    left join class_leavers cl on cl.class_id = c.id
  )
) as report;
