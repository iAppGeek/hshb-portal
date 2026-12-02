// Renders the JSON from attendance-report.sql as a PDF: one page for the
// school, then one page per class.
//
//   node scripts/reports/attendance-report.mjs attendance-report.json attendance-report.pdf
//
// Needs Playwright's Chromium (`npx playwright install chromium` once), or
// CHROME_PATH set to another Chromium.
import { readFile, writeFile } from 'node:fs/promises'
import { createRequire } from 'node:module'

const [input, output = 'attendance-report.pdf'] = process.argv.slice(2)
if (!input) {
  console.error('Usage: node attendance-report.mjs <report.json> [out.pdf]')
  process.exit(1)
}

/** psql writes the bare JSON; a CSV export wraps it in quotes and doubles them. */
function parseReport(text) {
  const start = text.indexOf('{')
  const end = text.lastIndexOf('}')
  let body = text.slice(start, end + 1)
  if (text[start - 1] === '"') body = body.replace(/""/g, '"')
  return JSON.parse(body)
}

const report = parseReport(await readFile(input, 'utf8'))
const { school, classes, year } = report

// ─── Formatting ─────────────────────────────────────────────────────────────

const esc = (value) =>
  String(value ?? '').replace(
    /[&<>"']/g,
    (ch) =>
      ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[
        ch
      ],
  )

const dateFmt = (iso, opts) =>
  new Date(`${iso}T12:00:00Z`).toLocaleDateString('en-GB', {
    timeZone: 'UTC',
    ...opts,
  })
const shortDate = (iso) =>
  dateFmt(iso, { weekday: 'short', day: 'numeric', month: 'short' })
const longDate = (iso) =>
  dateFmt(iso, { day: 'numeric', month: 'long', year: 'numeric' })

const num = (n) => Number(n).toLocaleString('en-GB')

function pct(attended, possible, digits = 0) {
  if (!possible) return null
  return Math.round((attended / possible) * 100 * 10 ** digits) / 10 ** digits
}

/** Attendance bands. 90% is the DfE persistent-absence line. */
function band(value) {
  if (value === null) return 'none'
  if (value >= 95) return 'good'
  if (value >= 90) return 'ok'
  if (value >= 80) return 'serious'
  return 'critical'
}

/** `92%` with a status dot, and the counts beneath when asked. */
function pctCell(attended, possible, { counts = true, na = '—' } = {}) {
  const value = pct(attended, possible)
  if (value === null) return `<td class="pct na">${na}</td>`
  return `<td class="pct"><span class="dot ${band(value)}"></span>${value}%${
    counts ? `<span class="frac">${attended}/${possible}</span>` : ''
  }</td>`
}

function tile(label, attended, possible, sub) {
  const value = pct(attended, possible, 1)
  return `<div class="tile">
    <div class="tile-label">${esc(label)}</div>
    <div class="tile-value">${
      value === null
        ? '<span class="muted">n/a</span>'
        : `<span class="dot ${band(value)}"></span>${value.toFixed(1)}%`
    }</div>
    <div class="tile-sub">${sub}</div>
  </div>`
}

function registerTile(taken, expected, sub) {
  const missed = expected - taken
  return `<div class="tile">
    <div class="tile-label">Registers taken</div>
    <div class="tile-value">${taken}<span class="of"> / ${expected}</span></div>
    <div class="tile-sub">${
      expected === 0
        ? 'No school days yet'
        : missed === 0
          ? '<span class="ok-text">✓ None missed</span>'
          : `<span class="bad-text">⚠ ${missed} missed</span>`
    }${sub ? ` · ${sub}` : ''}</div>
  </div>`
}

const studentName = (s) => `${esc(s.last_name)}, ${esc(s.first_name)}`
const registerCount = (taken, expected) =>
  expected === 0
    ? '<span class="muted">—</span>'
    : `${taken}/${expected}${
        taken < expected
          ? ` <span class="bad-text">(−${expected - taken})</span>`
          : ''
      }`

const legend = `<div class="legend">
  <span><span class="dot good"></span>95% and above</span>
  <span><span class="dot ok"></span>90–94%</span>
  <span><span class="dot serious"></span>80–89%</span>
  <span><span class="dot critical"></span>Below 80%</span>
  <span class="muted">Below 90% is the DfE persistent-absence threshold.</span>
</div>`

const yearLabel = `Academic year ${esc(year.code)}`
const periodLabel = school.first_day
  ? `${longDate(school.first_day)} – ${longDate(school.last_day)}`
  : 'No registers taken yet'

// ─── School page ────────────────────────────────────────────────────────────

function rankTable(title, rows, startRank = 1) {
  const body = rows
    .map(
      (s, i) => `<tr>
        <td class="num muted">${startRank + i}</td>
        <td class="name nowrap">${studentName(s)}</td>
        <td class="cls">${esc(s.classes ?? '—')}</td>
        ${pctCell(s.attended, s.possible)}
      </tr>`,
    )
    .join('')
  return `<div class="rank">
    <h3>${title}</h3>
    <table class="grid compact fixed">
      <colgroup><col style="width:7%"><col style="width:47%"><col style="width:20%">
        <col style="width:26%"></colgroup>
      <thead><tr><th class="num">#</th><th>Student</th><th>Class</th>
        <th class="pct">Attendance</th></tr></thead>
      <tbody>${body || '<tr><td colspan="4" class="muted">No students</td></tr>'}</tbody>
    </table>
  </div>`
}

function schoolPage() {
  const classRows = classes
    .map((c) => {
      const t = c.totals
      const r = c.registers
      return `<tr>
        <td class="name">${esc(c.name)}${c.active ? '' : ' <span class="tag">closed</span>'}</td>
        <td>${esc(c.teacher ?? '—')}</td>
        <td class="num">${c.current_students}</td>
        <td class="num">${registerCount(r.wed_taken, r.wed_expected)}</td>
        <td class="num">${registerCount(r.sat_taken, r.sat_expected)}</td>
        ${pctCell(t.attended, t.possible, { counts: false })}
        ${pctCell(t.wed_attended, t.wed_possible, { counts: false, na: c.has_wednesday ? '—' : '<span class="muted">No Wed</span>' })}
        ${pctCell(t.sat_attended, t.sat_possible, { counts: false })}
      </tr>`
    })
    .join('')

  const shownIds = new Set(
    school.top.map((s) => `${s.last_name}|${s.first_name}`),
  )
  const extraPerfect = school.perfect.filter(
    (s) => !shownIds.has(`${s.last_name}|${s.first_name}`),
  )
  const lowDays = school.days.filter((d) => d.taken * 2 < d.expected)
  const notes = [
    `School days are the dates on which at least one class took a register: ${school.wed_days} Wednesday${school.wed_days === 1 ? '' : 's'} and ${school.sat_days} Saturday${school.sat_days === 1 ? '' : 's'} so far. Nursery, Reception, Year 1 and Year 2 have no Wednesday lessons, so they are measured on Saturdays only.`,
    `A session is one student on one taken register. Present and late count as attended; absent and unmarked do not (${num(school.late)} late, ${num(school.unmarked)} unmarked). Days with no register are not counted against students.`,
    `${school.leavers_excluded} student${school.leavers_excluded === 1 ? '' : 's'} who left during the year ${school.leavers_excluded === 1 ? 'is' : 'are'} excluded from every figure, including earlier attendance.`,
    `Top and bottom 10 rank ${school.ranked_students} students with sessions on at least half the school days open to them, so recent joiners are left out. ${school.perfect_attendance} student${school.perfect_attendance === 1 ? ' has' : 's have'} 100% attendance${school.perfect_attendance > 10 ? '; ties are broken by most sessions, then surname' : ''}.${
      extraPerfect.length && extraPerfect.length <= 30
        ? ` Also on 100%: ${extraPerfect.map((s) => `${esc(s.first_name)} ${esc(s.last_name)} (${esc(s.classes ?? '—')})`).join(', ')}.`
        : ''
    }`,
  ]
  if (lowDays.length) {
    notes.push(
      `Fewer than half of classes took a register on ${lowDays
        .map((d) => `${shortDate(d.date)} (${d.taken}/${d.expected})`)
        .join(
          ', ',
        )}. Check whether the school was open that day; if not, those registers were entered on the wrong date.`,
    )
  }
  // Students who have missed every Wednesday may be Saturday-only by agreement.
  const noWednesday = classes.flatMap((c) =>
    c.students
      .filter((s) => s.current && s.wed_possible >= 4 && s.wed_attended === 0)
      .map((s) => ({ ...s, className: c.name })),
  )
  if (noWednesday.length) {
    const bottomIds = new Set(school.bottom.map((s) => s.student_id))
    const inBottom = noWednesday.filter((s) => bottomIds.has(s.student_id))
    notes.push(
      `<strong>${noWednesday.length} student${noWednesday.length === 1 ? ' has' : 's have'} not attended any Wednesday lesson this year</strong>${inBottom.length ? ` (${inBottom.length} of the bottom 10)` : ''}: ${noWednesday
        .map(
          (s) =>
            `${esc(s.first_name)} ${esc(s.last_name)} (${esc(s.className)})`,
        )
        .join(
          ', ',
        )}. If any are enrolled for Saturdays only, their overall and Wednesday figures understate their attendance.`,
    )
  }
  if (school.excluded_classes?.length) {
    notes.push(
      `Not included: ${school.excluded_classes
        .map((c) => `${esc(c.class)} (${esc(c.reason)})`)
        .join(', ')}.`,
    )
  }
  if (school.anomalies.length) {
    notes.push(
      `Not counted: ${school.anomalies
        .map(
          (a) =>
            `${esc(a.class)} register on ${shortDate(a.date)}${a.reason.startsWith('Wednesday') ? ' (class has no Wednesday lessons)' : ' (not a school day)'}`,
        )
        .join('; ')}.`,
    )
  }

  return `<section class="page">
    <header>
      <div class="eyebrow">Hellenic School of High Barnet · ${yearLabel}</div>
      <h1>Attendance report — whole school</h1>
      <div class="sub">${periodLabel} · ${school.wed_days} Wednesdays and ${school.sat_days} Saturdays · ${num(school.students)} students on roll</div>
    </header>
    <div class="tiles">
      ${tile('Overall attendance', school.attended, school.possible, `${num(school.attended)} of ${num(school.possible)} sessions`)}
      ${tile('Wednesday attendance', school.wed_attended, school.wed_possible, `Year 3 and above · ${num(school.wed_possible)} sessions`)}
      ${tile('Saturday attendance', school.sat_attended, school.sat_possible, `All classes · ${num(school.sat_possible)} sessions`)}
      ${registerTile(school.registers_taken, school.registers_expected, `${pct(school.registers_taken, school.registers_expected, 1) ?? '—'}%`)}
    </div>
    <h2>By class</h2>
    <table class="grid">
      <thead><tr><th>Class</th><th>Teacher</th><th class="num">Students</th>
        <th class="num">Wed registers</th><th class="num">Sat registers</th>
        <th class="pct">Overall</th><th class="pct">Wed</th><th class="pct">Sat</th></tr></thead>
      <tbody>${classRows}</tbody>
      <tfoot><tr><td>Whole school</td><td></td><td class="num">${num(school.students)}</td>
        <td class="num">${registerCount(school.wed_registers_taken, school.wed_registers_expected)}</td>
        <td class="num">${registerCount(school.sat_registers_taken, school.sat_registers_expected)}</td>
        ${pctCell(school.attended, school.possible, { counts: false })}
        ${pctCell(school.wed_attended, school.wed_possible, { counts: false })}
        ${pctCell(school.sat_attended, school.sat_possible, { counts: false })}</tr></tfoot>
    </table>
    <div class="ranks">
      ${rankTable('Best attendance — top 10', school.top)}
      ${rankTable('Lowest attendance — bottom 10', school.bottom)}
    </div>
    ${legend}
    <div class="notes"><h3>How this is worked out</h3><ul>${notes.map((n) => `<li>${n}</li>`).join('')}</ul></div>
  </section>`
}

// ─── Class pages ────────────────────────────────────────────────────────────

function studentRow(s, i, hasWednesday) {
  return `<tr class="${s.current ? '' : 'moved'}">
    <td class="num muted">${i + 1}</td>
    <td class="name">${studentName(s)}${s.current ? '' : `<span class="note">${s.now_in ? `now in ${esc(s.now_in)}` : 'no longer in class'}</span>`}</td>
    ${pctCell(s.attended, s.possible)}
    ${hasWednesday ? pctCell(s.wed_attended, s.wed_possible) : ''}
    ${pctCell(s.sat_attended, s.sat_possible)}
    <td class="num">${s.late || '<span class="muted">0</span>'}</td>
    <td class="num">${s.absent || '<span class="muted">0</span>'}</td>
    <td class="num">${s.unmarked || '<span class="muted">0</span>'}</td>
  </tr>`
}

function dayStrip(c) {
  if (!c.days.length) return ''
  const cells = c.days
    .map((d) => {
      if (!d.taken) {
        return `<div class="day missed"><div class="d">${shortDate(d.date)}</div><div class="v">No register</div></div>`
      }
      const value = pct(d.attended, d.possible)
      return `<div class="day"><div class="d">${shortDate(d.date)}</div><div class="v"><span class="dot ${band(value)}"></span>${d.attended}/${d.possible}</div></div>`
    })
    .join('')
  return `<h2>Register by school day <span class="muted">(students attended / on register)</span></h2>
    <div class="days">${cells}</div>`
}

function classPage(c) {
  const t = c.totals
  const r = c.registers
  const missing = r.missing
  const registerBox = missing.length
    ? `<div class="callout bad"><strong>⚠ Register not taken on ${missing.length} school day${missing.length === 1 ? '' : 's'}:</strong> ${missing.map((m) => shortDate(m.date)).join(', ')}</div>`
    : r.sat_expected + r.wed_expected > 0
      ? `<div class="callout good"><strong>✓ Register taken on every school day</strong> since ${shortDate(c.from_date)}.</div>`
      : ''
  const cols = c.has_wednesday ? 8 : 7
  const current = c.students.filter((s) => s.current)
  const moved = c.students.filter((s) => !s.current)
  const wedTile = c.has_wednesday
    ? tile(
        'Wednesday attendance',
        t.wed_attended,
        t.wed_possible,
        `${num(t.wed_possible)} sessions`,
      )
    : `<div class="tile"><div class="tile-label">Wednesday attendance</div><div class="tile-value muted">n/a</div><div class="tile-sub">No Wednesday lessons</div></div>`
  const regSub = c.has_wednesday
    ? `Wed ${r.wed_taken}/${r.wed_expected} · Sat ${r.sat_taken}/${r.sat_expected}`
    : `Saturdays ${r.sat_taken}/${r.sat_expected}`

  return `<section class="page">
    <header>
      <div class="eyebrow">Hellenic School of High Barnet · ${yearLabel} · ${periodLabel}</div>
      <h1>${esc(c.name)}${c.active ? '' : ' <span class="tag">closed</span>'}</h1>
      <div class="sub">Year group ${esc(c.year_group)} · ${esc(c.teacher ?? 'No teacher assigned')}${c.room ? ` · Room ${esc(c.room)}` : ''} · ${c.has_wednesday ? 'Wednesday and Saturday lessons' : 'Saturday lessons only'}</div>
    </header>
    <div class="tiles">
      ${tile('Class attendance', t.attended, t.possible, `${num(t.attended)} of ${num(t.possible)} sessions`)}
      ${wedTile}
      ${tile('Saturday attendance', t.sat_attended, t.sat_possible, `${num(t.sat_possible)} sessions`)}
      ${registerTile(r.sat_taken + r.wed_taken, r.sat_expected + r.wed_expected, regSub)}
    </div>
    ${registerBox}
    ${dayStrip(c)}
    <h2>Students <span class="muted">(${current.length})</span></h2>
    <table class="grid">
      <thead><tr><th class="num">#</th><th>Student</th><th class="pct">Overall</th>
        ${c.has_wednesday ? '<th class="pct">Wednesday</th>' : ''}<th class="pct">Saturday</th>
        <th class="num">Late</th><th class="num">Absent</th><th class="num">Unmarked</th></tr></thead>
      <tbody>${current.map((s, i) => studentRow(s, i, c.has_wednesday)).join('') || `<tr><td colspan="${cols}" class="muted">No students</td></tr>`}</tbody>
      ${
        moved.length
          ? `<tbody class="moved-head"><tr><td colspan="${cols}">Moved out of this class during the year — sessions while in ${esc(c.name)}</td></tr></tbody>
             <tbody>${moved.map((s, i) => studentRow(s, current.length + i, c.has_wednesday)).join('')}</tbody>`
          : ''
      }
    </table>
    ${legend}
    <div class="notes"><ul>
      <li>Percentages are sessions attended (present or late) out of registers taken while the student was in the class. Unmarked counts as not attended.${c.has_wednesday ? '' : ' This class has no Wednesday lessons.'}</li>
      ${c.leavers_excluded ? `<li>${c.leavers_excluded} student${c.leavers_excluded === 1 ? '' : 's'} who left the school ${c.leavers_excluded === 1 ? 'is' : 'are'} excluded from this page and the class figures.</li>` : ''}
    </ul></div>
  </section>`
}

// ─── Document ───────────────────────────────────────────────────────────────

const pages = [schoolPage(), ...classes.map(classPage)]
const generated = `Generated ${esc(report.generated_at)}`

const html = `<!doctype html>
<html lang="en-GB"><head><meta charset="utf-8"><title>Attendance report ${esc(year.code)}</title>
<style>
  @page { size: A4; margin: 0; }
  :root {
    --ink: #1a1a1a; --ink-2: #555; --ink-3: #8a8a8a; --rule: #e3e3e3; --rule-2: #c2c2c2;
    --wash: #f6f6f4; --accent: #1f4e79;
    --good: #0aac23; --ok: #9a9a9a; --serious: #f18a59; --critical: #dc3c3d;
    --good-text: #006c10; --bad-text: #b3261e;
  }
  * { box-sizing: border-box; }
  html, body { margin: 0; background: #fff; color: var(--ink);
    font-family: 'Inter', 'Helvetica Neue', Arial, sans-serif; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  .page { width: 210mm; height: 297mm; padding: 13mm 13mm 16mm; position: relative; overflow: hidden;
    page-break-after: always; break-after: page; font-size: 9pt; line-height: 1.35; }
  .page:last-child { page-break-after: auto; break-after: auto; }
  .page-foot { position: absolute; left: 13mm; right: 13mm; bottom: 8mm; display: flex; justify-content: space-between;
    font-size: 7pt; color: var(--ink-3); border-top: 0.5pt solid var(--rule); padding-top: 2mm; }
  header { border-bottom: 1.5pt solid var(--accent); padding-bottom: 0.7em; margin-bottom: 1em; }
  .eyebrow { font-size: 0.8em; letter-spacing: 0.04em; text-transform: uppercase; color: var(--accent); font-weight: 600; }
  h1 { font-size: 1.9em; margin: 0.15em 0 0.1em; font-weight: 700; letter-spacing: -0.01em; }
  h2 { font-size: 1.15em; margin: 1.1em 0 0.45em; font-weight: 650; }
  h3 { font-size: 1em; margin: 0 0 0.4em; font-weight: 650; }
  .sub { color: var(--ink-2); }
  .muted { color: var(--ink-3); }
  .tiles { display: grid; grid-template-columns: repeat(4, 1fr); gap: 0.7em; }
  .tile { background: var(--wash); border-radius: 4px; padding: 0.6em 0.75em; }
  .tile-label { font-size: 0.82em; color: var(--ink-2); }
  .tile-value { font-size: 1.85em; font-weight: 650; margin: 0.1em 0; display: flex; align-items: center; gap: 0.25em; font-variant-numeric: tabular-nums; }
  .tile-value .dot { width: 0.32em; height: 0.32em; }
  .tile-value .of { font-size: 0.55em; color: var(--ink-3); font-weight: 500; }
  .tile-sub { font-size: 0.8em; color: var(--ink-2); }
  .ok-text { color: var(--good-text); font-weight: 600; }
  .bad-text { color: var(--bad-text); font-weight: 600; }
  .dot { display: inline-block; width: 0.6em; height: 0.6em; border-radius: 50%; margin-right: 0.35em; vertical-align: 0.05em; flex: none; }
  .dot.good { background: var(--good); } .dot.ok { background: var(--ok); }
  .dot.serious { background: var(--serious); } .dot.critical { background: var(--critical); }
  table.grid { width: 100%; border-collapse: collapse; font-variant-numeric: tabular-nums; }
  .grid th { text-align: left; font-weight: 600; font-size: 0.85em; color: var(--ink-2); border-bottom: 0.75pt solid var(--rule-2); padding: 0.3em 0.45em; }
  .grid td { border-bottom: 0.5pt solid var(--rule); padding: 0.26em 0.45em; vertical-align: baseline; }
  .grid tfoot td { border-top: 0.75pt solid var(--rule-2); border-bottom: none; font-weight: 650; }
  .grid .num { text-align: right; white-space: nowrap; }
  .grid .pct { text-align: right; white-space: nowrap; }
  .grid td.pct.na { color: var(--ink-3); }
  .frac { color: var(--ink-3); font-size: 0.85em; margin-left: 0.4em; display: inline-block; min-width: 3.2em; text-align: left; }
  .grid .name { font-weight: 500; }
  .grid .nowrap { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  table.fixed { table-layout: fixed; }
  table.fixed .pct .dot { margin-right: 0.2em; }
  table.fixed .frac { min-width: 0; margin-left: 0.25em; }
  .days { display: grid; grid-template-columns: repeat(8, 1fr); gap: 0.3em; }
  .day { border: 0.5pt solid var(--rule); border-radius: 3px; padding: 0.25em 0.4em; font-variant-numeric: tabular-nums; }
  .day .d { font-size: 0.78em; color: var(--ink-2); white-space: nowrap; }
  .day .v { font-weight: 600; white-space: nowrap; }
  .day .v .dot { width: 0.5em; height: 0.5em; }
  .day.missed { background: #fdf0ee; border-color: var(--critical); }
  .day.missed .v { color: var(--bad-text); font-size: 0.85em; }
  .grid .note { display: inline-block; margin-left: 0.6em; font-size: 0.85em; color: var(--ink-3); font-weight: 400; font-style: italic; }
  .grid .cls { color: var(--ink-2); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .moved-head td { font-size: 0.85em; color: var(--ink-2); font-style: italic; padding-top: 0.8em; border-bottom: 0.75pt solid var(--rule-2); }
  .grid.compact td, .grid.compact th { padding: 0.22em 0.35em; }
  .ranks { display: grid; grid-template-columns: 1fr 1fr; gap: 1.1em; margin-top: 1.2em; }
  .tag { font-size: 0.45em; vertical-align: middle; border: 0.75pt solid var(--rule-2); color: var(--ink-2); border-radius: 3px; padding: 0.1em 0.4em; font-weight: 500; text-transform: uppercase; letter-spacing: 0.04em; }
  .grid .tag { font-size: 0.75em; }
  .callout { margin-top: 0.8em; padding: 0.55em 0.8em; border-radius: 4px; border-left: 3pt solid; }
  .callout.bad { background: #fdf0ee; border-color: var(--critical); }
  .callout.good { background: #eef7ef; border-color: var(--good); }
  .legend { display: flex; flex-wrap: wrap; gap: 0.4em 1.2em; margin-top: 0.9em; font-size: 0.8em; color: var(--ink-2); }
  .notes { margin-top: 0.8em; font-size: 0.8em; color: var(--ink-2); }
  .notes ul { margin: 0; padding-left: 1.1em; }
  .notes li { margin-bottom: 0.2em; }
</style></head>
<body>${pages
  .map((p, i) =>
    p.replace(
      '</section>',
      `<div class="page-foot"><span>HSHB attendance report · ${esc(year.code)} · ${generated}</span><span>Page ${i + 1} of ${pages.length}</span></div></section>`,
    ),
  )
  .join('')}</body></html>`

// The repo's @playwright/test, or a global playwright install.
let chromium
try {
  ;({ chromium } = await import('@playwright/test'))
} catch {
  ;({ chromium } = createRequire(import.meta.url)('playwright'))
}
// CHROME_PATH points at a Chromium other than the one Playwright downloaded.
const browser = await chromium.launch(
  process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {},
)
const page = await browser.newPage()
await page.setContent(html, { waitUntil: 'load' })
// Shrink any page whose content would spill over, so each stays one sheet.
const shrunk = await page.evaluate(() => {
  const out = []
  for (const [i, section] of [
    ...document.querySelectorAll('.page'),
  ].entries()) {
    const foot = section.querySelector('.page-foot')
    const limit = () => foot.getBoundingClientRect().top - 4
    const bottom = () =>
      Math.max(
        ...[...section.children]
          .filter((el) => el !== foot)
          .map((el) => el.getBoundingClientRect().bottom),
      )
    const wide = () =>
      [...section.querySelectorAll('table')].some(
        (t) => t.scrollWidth > t.parentElement.clientWidth + 1,
      )
    let size = 9
    while ((bottom() > limit() || wide()) && size > 5.5) {
      size -= 0.25
      section.style.fontSize = `${size}pt`
    }
    if (size < 9) out.push({ page: i + 1, size })
  }
  return out
})
for (const { page: n, size } of shrunk) {
  console.warn(`Page ${n}: text reduced to ${size}pt to fit one page`)
}
await page.pdf({ path: output, format: 'A4', printBackground: true })
await browser.close()
if (process.env.HTML_OUT) await writeFile(process.env.HTML_OUT, html)
console.log(`Wrote ${output} (${pages.length} pages)`)
