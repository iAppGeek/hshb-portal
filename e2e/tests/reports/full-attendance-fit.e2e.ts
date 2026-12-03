import { test, expect } from '../../fixtures/index'
import {
  measureSheets,
  onOrAfter,
  pdfPageCount,
  plusDays,
} from '../../fixtures/report'
import {
  deleteAcademicYearByCode,
  insertRow,
  insertRows,
  isolatedPastAcademicYear,
  SEED_IDS,
  sql,
} from '../../fixtures/seed'

test.use({ storageState: 'e2e/.auth/admin.json' })

// A whole school year, as full as a real one gets: every class at its
// biggest, long names, and more of every list than the report has room for.
const STAGES = [
  'Nursery',
  'Reception',
  'Year 1',
  'Year 2',
  'Year 3',
  'Year 4',
  'Year 5',
  'Year 6',
  'Year 7',
  'Year 8',
  'Year 9',
  'Year 10',
  'Year 11',
  'GCSE 1',
  'A Level',
]
const SATURDAY_ONLY = 4 // Nursery to Year 2
const CURRENT = 36 // students in each class all year
const LEAVERS = 2 // and who left the school
const MOVERS = 3 // who move up a class in January
const FORGETFUL = 7 // the class that misses a third of its registers

const FIRST = [
  'Alexandros',
  'Anastasia',
  'Konstantinos',
  'Eleftheria',
  'Panagiotis',
  'Theodora',
  'Christoforos',
  'Aikaterini',
  'Dimitrios',
  'Paraskevi',
  'Charalampos',
]
const LAST = [
  'Papadopoulos',
  'Konstantinopoulou-Papadimitriou',
  'Christodoulopoulos',
  'Hadjigeorgiou',
  'Theodorakopoulou',
  'Vasilopoulos-Karagiannis',
  'Antoniadou',
  'Michailidis',
  'Stavropoulou-Economou',
  'Georgiadis',
  'Kyriakopoulos',
  'Panagiotopoulou',
  'Nikolaidis',
]

/** Wednesdays and Saturdays in term time: September to July, less holidays. */
function lessonDays(start: string): string[] {
  const holidays: [string, string][] = [
    [plusDays(start, 110), plusDays(start, 125)], // Christmas
    [plusDays(start, 215), plusDays(start, 229)], // Easter
  ]
  const last = plusDays(start, 322) // late July
  const days: string[] = []
  for (let day = start; day <= last; day = plusDays(day, 1)) {
    const weekday = new Date(`${day}T00:00:00Z`).getUTCDay()
    if (weekday !== 3 && weekday !== 6) continue
    if (holidays.some(([from, to]) => day >= from && day <= to)) continue
    days.push(day)
  }
  return days
}

test('fits every sheet on its A4 page, even for a full school year', async ({
  page,
}, testInfo) => {
  // The layout is the same on every device and for every role; one run of
  // this heavy data set covers it.
  test.skip(
    testInfo.project.name !== 'desktop:admin',
    'Layout check with a large data set: runs once, on desktop:admin',
  )
  test.setTimeout(180_000)

  const year = await isolatedPastAcademicYear(testInfo)
  const from = year.start_date
  const to = year.end_date
  const days = lessonDays(from)
  const isWednesday = (day: string) =>
    new Date(`${day}T00:00:00Z`).getUTCDay() === 3
  const moveDate = plusDays(from, 130) // early January
  // Saturdays when only the two youngest classes took a register.
  const lowDays = [plusDays(from, 61), plusDays(from, 180), plusDays(from, 250)]
    .map((d) => onOrAfter(d, 6))
    .filter((d) => days.includes(d))

  const guardianId = await insertRow('guardians', {
    first_name: 'E2E',
    last_name: 'FitGuardian',
    phone: '07700000152',
  })
  const classIds: string[] = []
  const studentIds: string[] = []

  try {
    // The classes in the report, with teachers and long room names.
    classIds.push(
      ...(await insertRows(
        'classes',
        STAGES.map((stage, i) => ({
          name: `${stage} — ${LAST[i % LAST.length]} group`,
          year_group: stage,
          academic_year_id: year.id,
          room_number: `Room ${i + 1} (main building, upper floor)`,
          teacher_id: i % 3 === 0 ? SEED_IDS.staff.teacher2 : null,
          active: true,
        })),
      )),
    )
    const reported = [...classIds]
    // Classes left out: test classes, and classes with nothing in them.
    classIds.push(
      ...(await insertRows('classes', [
        ...Array.from({ length: 12 }, (_, i) => ({
          name: `Test class ${i + 1} for the new register screens`,
          year_group: 'Test',
          academic_year_id: year.id,
          room_number: null,
          teacher_id: null,
          active: true,
        })),
        ...['Year 12', 'GCSE 2'].map((stage) => ({
          name: `${stage} — not running this year`,
          year_group: stage,
          academic_year_id: year.id,
          room_number: null,
          teacher_id: null,
          active: true,
        })),
      ])),
    )

    // Students: some never miss a session, some never come on Wednesdays.
    const perClass = CURRENT + LEAVERS
    studentIds.push(
      ...(await insertRows(
        'students',
        reported.flatMap((_, c) =>
          Array.from({ length: perClass }, (_, j) => {
            const n = c * perClass + j
            const kind =
              j % 5 === 0 ? 'perfect' : j % 7 === 3 ? 'nowed' : 'usual'
            return {
              first_name: FIRST[n % FIRST.length],
              last_name: LAST[(n * 7) % LAST.length],
              student_code: `E2E-fit-${kind}-${crypto.randomUUID()}`,
              primary_guardian_id: guardianId,
              address_guardian_id: guardianId,
              active: j < CURRENT,
            }
          }),
        ),
      )),
    )
    await insertRows(
      'student_classes',
      reported.flatMap((classId, c) =>
        Array.from({ length: perClass }, (_, j) => {
          const studentId = studentIds[c * perClass + j]
          // The first few move up to the next class in January.
          if (j >= MOVERS || c === reported.length - 1) {
            return [
              {
                student_id: studentId,
                class_id: classId,
                start_date: from,
                end_date: null,
              },
            ]
          }
          return [
            {
              student_id: studentId,
              class_id: classId,
              start_date: from,
              end_date: plusDays(moveDate, -1),
            },
            {
              student_id: studentId,
              class_id: reported[c + 1],
              start_date: moveDate,
              end_date: null,
            },
          ]
        }).flat(),
      ),
    )

    // Registers: every lesson day, less a few each class forgot.
    await insertRows(
      'attendance_registers',
      reported.flatMap((classId, c) =>
        days
          .filter((day, d) => {
            if (c < SATURDAY_ONLY && isWednesday(day)) return false
            if (c >= 2 && lowDays.includes(day)) return false
            return c === FORGETFUL ? d % 3 !== 0 : (d + c * 5) % 13 !== 0
          })
          .map((date) => ({ class_id: classId, date })),
      ),
    )
    // Registers the report does not count: Thursdays, and Wednesdays for
    // classes with Saturday lessons only.
    const thursday = onOrAfter(plusDays(from, 40), 4)
    const wednesday = onOrAfter(plusDays(from, 40), 3)
    await insertRows('attendance_registers', [
      ...reported.slice(SATURDAY_ONLY, SATURDAY_ONLY + 6).map((classId, i) => ({
        class_id: classId,
        date: plusDays(thursday, 7 * i),
      })),
      ...reported.slice(0, SATURDAY_ONLY).map((classId) => ({
        class_id: classId,
        date: wednesday,
      })),
    ])

    // Marks for everyone in the class on each register: mostly present,
    // some late or absent, a few left unmarked.
    await sql`
      insert into attendance (class_id, student_id, date, status)
      select r.class_id, sc.student_id, r.date,
        case
          when s.student_code like 'E2E-fit-perfect-%' then 'present'
          when s.student_code like 'E2E-fit-nowed-%'
            and extract(isodow from r.date) = 3 then 'absent'
          when abs(hashtext(sc.student_id::text || r.date::text)::bigint) % 100 < 82
            then 'present'
          when abs(hashtext(sc.student_id::text || r.date::text)::bigint) % 100 < 90
            then 'late'
          else 'absent'
        end
      from attendance_registers r
      join student_classes sc
        on sc.class_id = r.class_id
        and r.date >= sc.start_date
        and (sc.end_date is null or r.date <= sc.end_date)
      join students s on s.id = sc.student_id
      where r.class_id in ${sql(reported)}
        and (
          s.student_code like 'E2E-fit-perfect-%'
          or abs(hashtext(sc.student_id::text || r.date::text || 'u')::bigint) % 40 <> 0
        )`

    await page.goto(`/reports/full-attendance?from=${from}&to=${to}`)
    const sheets = page.locator('[data-report-sheet]')
    await expect(sheets).toHaveCount(1 + STAGES.length)

    // The lists too long for the page end in "+N more".
    const school = page.getByRole('region', { name: 'Whole school' })
    await expect(
      school.getByText(/Also on 100%: .* \+\d+ more\./),
    ).toBeVisible()
    await expect(
      school.getByText(/not attended any Wednesday lesson/).locator('..'),
    ).toContainText(/ \+\d+ more\.$/)
    await expect(school.getByText(/Not included: .* \+4 more\./)).toBeVisible()
    await expect(school.getByText(/Not counted: .* \+2 more\./)).toBeVisible()
    await expect(
      school.getByText(/Fewer than half of classes took a register on/),
    ).toBeVisible()
    const forgetful = page.getByRole('region', {
      name: `${STAGES[FORGETFUL]} — ${LAST[FORGETFUL]} group`,
    })
    await expect(
      forgetful
        .getByText(/Register not taken on \d+ school days/)
        .locator('..'),
    ).toContainText(/ \+\d+ more$/)
    await expect(
      forgetful.getByText(/Moved out of this class during the period/),
    ).toBeVisible()

    // Every sheet's content fits on its page, with nothing cut off.
    const fits = await measureSheets(page)
    expect(fits).toHaveLength(1 + STAGES.length)
    for (const sheet of fits) {
      expect(sheet, `${sheet.label} fits its A4 page`).toMatchObject({
        overflowing: false,
        wideTables: 0,
      })
      expect(
        sheet.scrollHeight,
        `${sheet.label}: content height ≤ page height`,
      ).toBeLessThanOrEqual(sheet.clientHeight)
      expect(
        sheet.scrollWidth,
        `${sheet.label}: content width ≤ page width`,
      ).toBeLessThanOrEqual(sheet.clientWidth)
    }
    await expect(
      page.getByRole('alert').filter({ hasText: 'too full' }),
    ).toHaveCount(0)

    // Saved as PDF, each sheet is still exactly one page.
    await page.emulateMedia({ media: 'print' })
    const pdf = await page.pdf({
      preferCSSPageSize: true,
      printBackground: true,
    })
    expect(pdfPageCount(pdf)).toBe(1 + STAGES.length)
  } finally {
    if (classIds.length) {
      await sql`delete from attendance where class_id in ${sql(classIds)}`
      await sql`delete from attendance_registers where class_id in ${sql(classIds)}`
      await sql`delete from student_classes where class_id in ${sql(classIds)}`
    }
    if (studentIds.length) {
      await sql`delete from students where id in ${sql(studentIds)}`
    }
    if (classIds.length) {
      await sql`delete from classes where id in ${sql(classIds)}`
    }
    await sql`delete from guardians where id = ${guardianId}`
    await deleteAcademicYearByCode(year.code)
  }
})
