import type { ReactElement, ReactNode } from 'react'

import { formatCalendarDate } from '@/lib/datetime'
import {
  attendanceBand,
  percent,
  type ClassAttendanceReport as ClassReport,
  type FullAttendanceReport as Report,
  type RankedStudent,
  type ReportClass,
  type ReportStudent,
} from '@/lib/fullAttendanceReport'

import styles from './report.module.css'

const SCHOOL = 'Hellenic School of High Barnet'

// Long lists stop at these lengths and end "+N more", so a busy period
// can't push a page past one A4 sheet.
const PERFECT_LISTED = 30
const NO_WEDNESDAY_LISTED = 20
const LOW_DAYS_LISTED = 10
const EXCLUDED_LISTED = 10
const ANOMALIES_LISTED = 8
const MISSING_LISTED = 16

function cx(...names: (string | false | null | undefined)[]): string {
  return names.filter(Boolean).join(' ')
}

const shortDate = (date: string) =>
  formatCalendarDate(date, { weekday: 'short', day: 'numeric', month: 'short' })
const longDate = (date: string) =>
  formatCalendarDate(date, { day: 'numeric', month: 'long', year: 'numeric' })
const num = (n: number) => n.toLocaleString('en-GB')
const plural = (n: number, one: string, many = `${one}s`) =>
  `${num(n)} ${n === 1 ? one : many}`
const listName = (s: { firstName: string; lastName: string }) =>
  `${s.firstName} ${s.lastName}`
const tableName = (s: { firstName: string; lastName: string }) =>
  `${s.lastName}, ${s.firstName}`

/**
 * The first `max` items joined, then "+N more" for the rest of `total`
 * (which can count items not passed in).
 */
export function capped(
  items: readonly string[],
  max: number,
  total = items.length,
  separator = ', ',
): string {
  const shown = items.slice(0, max)
  const more = total - shown.length
  return more > 0
    ? `${shown.join(separator)} +${num(more)} more`
    : shown.join(separator)
}

function Dot({ value }: { value: number }): ReactElement {
  return <span className={cx(styles.dot, styles[attendanceBand(value)])} />
}

/** `● 92% 23/25`, or `na` when there were no sessions. */
function PctCell({
  attended,
  possible,
  counts = true,
  na = '—',
}: {
  attended: number
  possible: number
  counts?: boolean
  na?: ReactNode
}): ReactElement {
  const value = percent(attended, possible)
  if (value === null) {
    return <td className={cx(styles.pct, styles.na)}>{na}</td>
  }
  return (
    <td className={styles.pct}>
      <Dot value={value} />
      {value}%
      {counts && (
        <span className={styles.frac}>
          {attended}/{possible}
        </span>
      )}
    </td>
  )
}

function Tile({
  label,
  attended,
  possible,
  sub,
}: {
  label: string
  attended: number
  possible: number
  sub: ReactNode
}): ReactElement {
  const value = percent(attended, possible, 1)
  return (
    <div className={styles.tile}>
      <div className={styles.tileLabel}>{label}</div>
      <div className={styles.tileValue}>
        {value === null ? (
          <span className={styles.muted}>n/a</span>
        ) : (
          <>
            <Dot value={value} />
            {value.toFixed(1)}%
          </>
        )}
      </div>
      <div className={styles.tileSub}>{sub}</div>
    </div>
  )
}

function RegisterTile({
  taken,
  expected,
  sub,
}: {
  taken: number
  expected: number
  sub: ReactNode
}): ReactElement {
  const missed = expected - taken
  return (
    <div className={styles.tile}>
      <div className={styles.tileLabel}>Registers taken</div>
      <div className={styles.tileValue}>
        {taken}
        <span className={styles.of}> / {expected}</span>
      </div>
      <div className={styles.tileSub}>
        {expected === 0 ? (
          'No school days'
        ) : missed === 0 ? (
          <span className={styles.okText}>✓ None missed</span>
        ) : (
          <span className={styles.badText}>⚠ {missed} missed</span>
        )}
        {sub && <> · {sub}</>}
      </div>
    </div>
  )
}

/** Students on 100%, out of those ranked in the top and bottom 10. */
function PerfectTile({
  perfect,
  ranked,
}: {
  perfect: number
  ranked: number
}): ReactElement {
  return (
    <div className={styles.tile}>
      <div className={styles.tileLabel}>100% attendance</div>
      <div className={styles.tileValue}>
        {ranked === 0 ? (
          <span className={styles.muted}>n/a</span>
        ) : (
          <>
            {num(perfect)}
            <span className={styles.of}> / {num(ranked)}</span>
          </>
        )}
      </div>
      <div className={styles.tileSub}>
        {ranked === 0
          ? 'No students ranked'
          : `${percent(perfect, ranked, 1)}% of ranked students`}
      </div>
    </div>
  )
}

/** `9/11 (−2)`, or a dash when none were due. */
function RegisterCount({
  taken,
  expected,
}: {
  taken: number
  expected: number
}): ReactElement {
  if (expected === 0) return <span className={styles.muted}>—</span>
  return (
    <>
      {taken}/{expected}
      {taken < expected && (
        <span className={styles.badText}> (−{expected - taken})</span>
      )}
    </>
  )
}

function Legend(): ReactElement {
  return (
    <div className={styles.legend}>
      <span>
        <span className={cx(styles.dot, styles.good)} />
        95% and above
      </span>
      <span>
        <span className={cx(styles.dot, styles.ok)} />
        90–94%
      </span>
      <span>
        <span className={cx(styles.dot, styles.serious)} />
        80–89%
      </span>
      <span>
        <span className={cx(styles.dot, styles.critical)} />
        Below 80%
      </span>
      <span className={styles.muted}>
        Below 90% is the DfE persistent-absence threshold.
      </span>
    </div>
  )
}

function Sheet({
  page,
  pages,
  footer,
  label,
  children,
}: {
  page: number
  pages: number
  footer: string
  label: string
  children: ReactNode
}): ReactElement {
  return (
    <section className={styles.sheet} aria-label={label} data-report-sheet="">
      {children}
      <div className={styles.foot} data-sheet-foot="">
        <span>{footer}</span>
        <span>
          Page {page} of {pages}
        </span>
      </div>
    </section>
  )
}

// ─── School page ────────────────────────────────────────────────────────────

function RankTable({
  title,
  rows,
}: {
  title: string
  rows: RankedStudent[]
}): ReactElement {
  return (
    <div>
      <h3>{title}</h3>
      <table className={cx(styles.grid, styles.compact, styles.fixed)}>
        <colgroup>
          <col style={{ width: '7%' }} />
          <col style={{ width: '47%' }} />
          <col style={{ width: '20%' }} />
          <col style={{ width: '26%' }} />
        </colgroup>
        <thead>
          <tr>
            <th className={styles.num}>#</th>
            <th>Student</th>
            <th>Class</th>
            <th className={styles.pct}>Attendance</th>
          </tr>
        </thead>
        <tbody>
          {rows.length === 0 ? (
            <tr>
              <td colSpan={4} className={styles.muted}>
                No students
              </td>
            </tr>
          ) : (
            rows.map((s, i) => (
              <tr key={s.studentId}>
                <td className={cx(styles.num, styles.muted)}>{i + 1}</td>
                <td className={cx(styles.name, styles.nowrap)}>
                  {tableName(s)}
                </td>
                <td className={styles.cls}>{s.classes ?? '—'}</td>
                <PctCell attended={s.attended} possible={s.possible} />
              </tr>
            ))
          )}
        </tbody>
      </table>
    </div>
  )
}

function schoolNotes(report: Report): ReactNode[] {
  const { school } = report
  const notes: ReactNode[] = [
    `School days are the dates on which at least one class took a register: ${plural(school.wedDays, 'Wednesday')} and ${plural(school.satDays, 'Saturday')} in this period. Nursery, Reception, Year 1 and Year 2 have no Wednesday lessons, so they are measured on Saturdays only.`,
    `A session is one student on one taken register. Present and late count as attended; absent and unmarked do not (${num(school.late)} late, ${num(school.unmarked)} unmarked). Days with no register are not counted against students.`,
    `${plural(school.leavers, 'student')} who left the school ${school.leavers === 1 ? 'is' : 'are'} excluded from every figure, including attendance before they left.`,
    `Top and bottom 10 rank ${plural(school.rankedCount, 'student')} with sessions on at least half the school days open to them, so recent joiners are left out. ${plural(school.perfectCount, 'student')} ${school.perfectCount === 1 ? 'has' : 'have'} 100% attendance${school.perfectCount > 10 ? '; ties are broken by most sessions, then surname' : ''}.${
      school.alsoPerfectCount > 0
        ? ` Also on 100%: ${capped(
            school.alsoPerfect.map(
              (s) => `${listName(s)} (${s.classes ?? '—'})`,
            ),
            PERFECT_LISTED,
            school.alsoPerfectCount,
          )}.`
        : ''
    }`,
  ]
  if (school.lowRegisterDays.length) {
    notes.push(
      `Fewer than half of classes took a register on ${capped(
        school.lowRegisterDays.map(
          (d) => `${shortDate(d.date)} (${d.taken}/${d.expected})`,
        ),
        LOW_DAYS_LISTED,
      )}. Check whether the school was open that day; if not, those registers were entered on the wrong date.`,
    )
  }
  if (school.noWednesday.length) {
    const count = school.noWednesday.length
    notes.push(
      <>
        <strong>
          {plural(count, 'student')} {count === 1 ? 'has' : 'have'} not attended
          any Wednesday lesson in this period
        </strong>
        {school.noWednesdayInBottom > 0 &&
          ` (${school.noWednesdayInBottom} of the bottom 10)`}
        :{' '}
        {capped(
          school.noWednesday.map((s) => `${listName(s)} (${s.className})`),
          NO_WEDNESDAY_LISTED,
        )}
        .
      </>,
    )
  }
  if (school.excludedClasses.length) {
    notes.push(
      `Not included: ${capped(
        school.excludedClasses.map((c) => `${c.name} (${c.reason})`),
        EXCLUDED_LISTED,
      )}.`,
    )
  }
  if (school.anomalies.length) {
    notes.push(
      `Not counted: ${capped(
        school.anomalies.map(
          (a) =>
            `${a.className} register on ${shortDate(a.date)} (${a.reason})`,
        ),
        ANOMALIES_LISTED,
        school.anomalies.length,
        '; ',
      )}.`,
    )
  }
  return notes
}

function SchoolSheet({
  report,
  eyebrow,
}: {
  report: Report
  eyebrow: string
}): ReactElement {
  const { school } = report
  return (
    <>
      <header className={styles.header}>
        <div className={styles.eyebrow}>{eyebrow}</div>
        <h1>Attendance report — whole school</h1>
        <div className={styles.sub}>
          {longDate(report.from)} – {longDate(report.to)} ·{' '}
          {plural(school.wedDays, 'Wednesday')} and{' '}
          {plural(school.satDays, 'Saturday')} · {num(school.students)} students
          on roll
        </div>
      </header>
      <div className={styles.tiles}>
        <Tile
          label="Overall attendance"
          attended={school.attended}
          possible={school.possible}
          sub={`${num(school.attended)} of ${num(school.possible)} sessions`}
        />
        <Tile
          label="Wednesday attendance"
          attended={school.wedAttended}
          possible={school.wedPossible}
          sub={`Year 3 and above · ${num(school.wedPossible)} sessions`}
        />
        <Tile
          label="Saturday attendance"
          attended={school.satAttended}
          possible={school.satPossible}
          sub={`All classes · ${num(school.satPossible)} sessions`}
        />
        <RegisterTile
          taken={school.registersTaken}
          expected={school.registersExpected}
          sub={`${percent(school.registersTaken, school.registersExpected, 1) ?? '—'}%`}
        />
        <PerfectTile
          perfect={school.perfectCount}
          ranked={school.rankedCount}
        />
      </div>

      <h2>By class</h2>
      <table className={styles.grid}>
        <thead>
          <tr>
            <th>Class</th>
            <th>Teacher</th>
            <th className={styles.num}>Students</th>
            <th className={styles.num}>Wed registers</th>
            <th className={styles.num}>Sat registers</th>
            <th className={styles.pct}>Overall</th>
            <th className={styles.pct}>Wed</th>
            <th className={styles.pct}>Sat</th>
          </tr>
        </thead>
        <tbody>
          {report.classes.length === 0 ? (
            <tr>
              <td colSpan={8} className={styles.muted}>
                No class took a register in this period.
              </td>
            </tr>
          ) : (
            report.classes.map((c) => (
              <tr key={c.id}>
                <td className={styles.name}>
                  {c.name}
                  {!c.active && (
                    <>
                      {' '}
                      <span className={styles.tag}>closed</span>
                    </>
                  )}
                </td>
                <td>{c.teacher ?? '—'}</td>
                <td className={styles.num}>{c.currentStudents}</td>
                <td className={styles.num}>
                  <RegisterCount
                    taken={c.registers.wedTaken}
                    expected={c.registers.wedExpected}
                  />
                </td>
                <td className={styles.num}>
                  <RegisterCount
                    taken={c.registers.satTaken}
                    expected={c.registers.satExpected}
                  />
                </td>
                <PctCell
                  attended={c.totals.attended}
                  possible={c.totals.possible}
                  counts={false}
                />
                <PctCell
                  attended={c.totals.wedAttended}
                  possible={c.totals.wedPossible}
                  counts={false}
                  na={
                    c.hasWednesday ? (
                      '—'
                    ) : (
                      <span className={styles.muted}>No Wed</span>
                    )
                  }
                />
                <PctCell
                  attended={c.totals.satAttended}
                  possible={c.totals.satPossible}
                  counts={false}
                />
              </tr>
            ))
          )}
        </tbody>
        <tfoot>
          <tr>
            <td>Whole school</td>
            <td />
            <td className={styles.num}>{num(school.students)}</td>
            <td className={styles.num}>
              <RegisterCount
                taken={school.wedRegistersTaken}
                expected={school.wedRegistersExpected}
              />
            </td>
            <td className={styles.num}>
              <RegisterCount
                taken={school.satRegistersTaken}
                expected={school.satRegistersExpected}
              />
            </td>
            <PctCell
              attended={school.attended}
              possible={school.possible}
              counts={false}
            />
            <PctCell
              attended={school.wedAttended}
              possible={school.wedPossible}
              counts={false}
            />
            <PctCell
              attended={school.satAttended}
              possible={school.satPossible}
              counts={false}
            />
          </tr>
        </tfoot>
      </table>

      <div className={styles.ranks}>
        <RankTable title="Best attendance — top 10" rows={school.top} />
        <RankTable title="Lowest attendance — bottom 10" rows={school.bottom} />
      </div>
      <Legend />
      <div className={styles.notes}>
        <h3>How this is worked out</h3>
        <ul>
          {schoolNotes(report).map((note, i) => (
            <li key={i}>{note}</li>
          ))}
        </ul>
      </div>
    </>
  )
}

// ─── Class pages ────────────────────────────────────────────────────────────

function StudentRow({
  student,
  index,
  hasWednesday,
  moved,
}: {
  student: ReportStudent
  index: number
  hasWednesday: boolean
  moved: boolean
}): ReactElement {
  const s = student
  const zero = <span className={styles.muted}>0</span>
  return (
    <tr>
      <td className={cx(styles.num, styles.muted)}>{index + 1}</td>
      <td className={styles.name}>
        {tableName(s)}
        {moved && (
          <span className={styles.note}>
            {s.nowIn ? `now in ${s.nowIn}` : 'no longer in class'}
          </span>
        )}
      </td>
      <PctCell attended={s.attended} possible={s.possible} />
      {hasWednesday && (
        <PctCell attended={s.wedAttended} possible={s.wedPossible} />
      )}
      <PctCell attended={s.satAttended} possible={s.satPossible} />
      <td className={styles.num}>{s.late || zero}</td>
      <td className={styles.num}>{s.absent || zero}</td>
      <td className={styles.num}>{s.unmarked || zero}</td>
    </tr>
  )
}

function DayStrip({ cls }: { cls: ReportClass }): ReactElement | null {
  if (!cls.days.length) return null
  return (
    <>
      <h2>
        Register by school day{' '}
        <span className={styles.muted}>(students attended / on register)</span>
      </h2>
      <div className={styles.days}>
        {cls.days.map((d) => {
          const value = percent(d.attended, d.possible)
          return (
            <div
              key={d.date}
              className={cx(styles.day, !d.taken && styles.missed)}
            >
              <div className={styles.dayDate}>{shortDate(d.date)}</div>
              <div className={styles.dayValue}>
                {!d.taken ? (
                  'No register'
                ) : (
                  <>
                    {value !== null && <Dot value={value} />}
                    {d.attended}/{d.possible}
                  </>
                )}
              </div>
            </div>
          )
        })}
      </div>
    </>
  )
}

function ClassSheet({
  cls,
  eyebrow,
}: {
  cls: ReportClass
  eyebrow: string
}): ReactElement {
  const { totals: t, registers: r } = cls
  const expected = r.satExpected + r.wedExpected
  const cols = cls.hasWednesday ? 8 : 7
  return (
    <>
      <header className={styles.header}>
        <div className={styles.eyebrow}>{eyebrow}</div>
        <h1>
          {cls.name}
          {!cls.active && (
            <>
              {' '}
              <span className={styles.tag}>closed</span>
            </>
          )}
        </h1>
        <div className={styles.sub}>
          Year group {cls.yearGroup} · {cls.teacher ?? 'No teacher assigned'}
          {cls.room && ` · Room ${cls.room}`} ·{' '}
          {cls.hasWednesday
            ? 'Wednesday and Saturday lessons'
            : 'Saturday lessons only'}
        </div>
      </header>
      <div className={styles.tiles}>
        <Tile
          label="Class attendance"
          attended={t.attended}
          possible={t.possible}
          sub={`${num(t.attended)} of ${num(t.possible)} sessions`}
        />
        {cls.hasWednesday ? (
          <Tile
            label="Wednesday attendance"
            attended={t.wedAttended}
            possible={t.wedPossible}
            sub={`${num(t.wedPossible)} sessions`}
          />
        ) : (
          <div className={styles.tile}>
            <div className={styles.tileLabel}>Wednesday attendance</div>
            <div className={cx(styles.tileValue, styles.muted)}>n/a</div>
            <div className={styles.tileSub}>No Wednesday lessons</div>
          </div>
        )}
        <Tile
          label="Saturday attendance"
          attended={t.satAttended}
          possible={t.satPossible}
          sub={`${num(t.satPossible)} sessions`}
        />
        <RegisterTile
          taken={r.satTaken + r.wedTaken}
          expected={expected}
          sub={
            cls.hasWednesday
              ? `Wed ${r.wedTaken}/${r.wedExpected} · Sat ${r.satTaken}/${r.satExpected}`
              : `Saturdays ${r.satTaken}/${r.satExpected}`
          }
        />
      </div>

      {r.missing.length > 0 ? (
        <div className={cx(styles.callout, styles.calloutBad)}>
          <strong>
            ⚠ Register not taken on {plural(r.missing.length, 'school day')}:
          </strong>{' '}
          {capped(
            r.missing.map((m) => shortDate(m.date)),
            MISSING_LISTED,
          )}
        </div>
      ) : (
        expected > 0 && (
          <div className={cx(styles.callout, styles.calloutGood)}>
            <strong>✓ Register taken on every school day</strong> since{' '}
            {shortDate(cls.fromDate)}.
          </div>
        )
      )}

      <DayStrip cls={cls} />

      <h2>
        Students <span className={styles.muted}>({cls.students.length})</span>
      </h2>
      <table className={styles.grid}>
        <thead>
          <tr>
            <th className={styles.num}>#</th>
            <th>Student</th>
            <th className={styles.pct}>Overall</th>
            {cls.hasWednesday && <th className={styles.pct}>Wednesday</th>}
            <th className={styles.pct}>Saturday</th>
            <th className={styles.num}>Late</th>
            <th className={styles.num}>Absent</th>
            <th className={styles.num}>Unmarked</th>
          </tr>
        </thead>
        <tbody>
          {cls.students.length === 0 ? (
            <tr>
              <td colSpan={cols} className={styles.muted}>
                No students
              </td>
            </tr>
          ) : (
            cls.students.map((s, i) => (
              <StudentRow
                key={s.studentId}
                student={s}
                index={i}
                hasWednesday={cls.hasWednesday}
                moved={false}
              />
            ))
          )}
        </tbody>
        {cls.moved.length > 0 && (
          <>
            <tbody className={styles.movedHead}>
              <tr>
                <td colSpan={cols}>
                  Moved out of this class during the period — sessions while in{' '}
                  {cls.name}
                </td>
              </tr>
            </tbody>
            <tbody>
              {cls.moved.map((s, i) => (
                <StudentRow
                  key={s.studentId}
                  student={s}
                  index={cls.students.length + i}
                  hasWednesday={cls.hasWednesday}
                  moved
                />
              ))}
            </tbody>
          </>
        )}
      </table>
      <Legend />
      <div className={styles.notes}>
        <ul>
          <li>
            Percentages are sessions attended (present or late) out of registers
            taken while the student was in the class. Unmarked counts as not
            attended.
            {!cls.hasWednesday && ' This class has no Wednesday lessons.'}
          </li>
          {cls.leavers > 0 && (
            <li>
              {plural(cls.leavers, 'student')} who left the school{' '}
              {cls.leavers === 1 ? 'is' : 'are'} excluded from this page and the
              class figures.
            </li>
          )}
        </ul>
      </div>
    </>
  )
}

// ─── Document ───────────────────────────────────────────────────────────────

function yearLabel(codes: string[]): string | null {
  if (codes.length === 0) return null
  if (codes.length === 1) return `Academic year ${codes[0]}`
  return `Academic years ${codes.slice(0, -1).join(', ')} and ${codes.at(-1)}`
}

/** The headings and footer every page of a report shares. */
function pageText(
  report: { from: string; to: string; yearCodes: string[] },
  generated: string,
) {
  const year = yearLabel(report.yearCodes)
  const period = `${longDate(report.from)} – ${longDate(report.to)}`
  return {
    schoolEyebrow: [SCHOOL, year].filter(Boolean).join(' · '),
    classEyebrow: [SCHOOL, year, period].filter(Boolean).join(' · '),
    footer: `HSHB attendance report · ${period} · Generated ${generated}`,
  }
}

/** The whole school on page 1, then a page for each class. */
export default function FullAttendanceReport({
  report,
  generated,
}: {
  report: Report
  /** When the report was generated, as shown in each page's footer. */
  generated: string
}): ReactElement {
  const { schoolEyebrow, classEyebrow, footer } = pageText(report, generated)
  const pages = 1 + report.classes.length

  return (
    <div className={styles.sheets}>
      <Sheet page={1} pages={pages} footer={footer} label="Whole school">
        <SchoolSheet report={report} eyebrow={schoolEyebrow} />
      </Sheet>
      {report.classes.map((cls, i) => (
        <Sheet
          key={cls.id}
          page={i + 2}
          pages={pages}
          footer={footer}
          label={cls.name}
        >
          <ClassSheet cls={cls} eyebrow={classEyebrow} />
        </Sheet>
      ))}
    </div>
  )
}

/** One class's page, exactly as in the full report, as a report of its own. */
export function ClassAttendanceReport({
  report,
  generated,
}: {
  report: ClassReport
  /** When the report was generated, as shown in the page's footer. */
  generated: string
}): ReactElement {
  const { classEyebrow, footer } = pageText(report, generated)
  return (
    <div className={styles.sheets}>
      <Sheet page={1} pages={1} footer={footer} label={report.cls.name}>
        <ClassSheet cls={report.cls} eyebrow={classEyebrow} />
      </Sheet>
    </div>
  )
}
