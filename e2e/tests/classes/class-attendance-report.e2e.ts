import { test, expect } from '../../fixtures/index'
import {
  measureSheets,
  onOrAfter,
  pdfPageCount,
  plusDays,
  sheetBody,
} from '../../fixtures/report'
import {
  deleteAcademicYearByCode,
  insertRow,
  isolatedPastAcademicYear,
  SEED_IDS,
  sql,
} from '../../fixtures/seed'

// The seed teacher: they teach Year 4 below, and not Year 5.
test.use({ storageState: 'e2e/.auth/teacher.json' })

test("a teacher's class report is their class's page of the full report", async ({
  page,
  browser,
}, testInfo) => {
  // An academic year of its own, so the reports hold only this test's classes.
  const year = await isolatedPastAcademicYear(testInfo)
  const sat1 = onOrAfter(year.start_date, 6)
  const wed1 = onOrAfter(sat1, 3)
  const sat2 = plusDays(sat1, 7)
  const wed2 = plusDays(wed1, 7)

  const guardianId = await insertRow('guardians', {
    first_name: 'E2E',
    last_name: 'ClassReportGuardian',
    phone: '07700000153',
  })
  const studentIds: string[] = []
  const classIds: string[] = []
  async function schoolClass(
    name: string,
    yearGroup: string,
    teacherId: string | null,
  ) {
    const id = await insertRow('classes', {
      name,
      year_group: yearGroup,
      academic_year_id: year.id,
      teacher_id: teacherId,
      active: true,
    })
    classIds.push(id)
    return id
  }
  async function pupil(
    firstName: string,
    lastName: string,
    classId: string,
    active = true,
  ) {
    const id = await insertRow('students', {
      first_name: firstName,
      last_name: lastName,
      student_code: `E2E-class-${crypto.randomUUID()}`,
      primary_guardian_id: guardianId,
      address_guardian_id: guardianId,
      active,
    })
    studentIds.push(id)
    await insertRow('student_classes', {
      student_id: id,
      class_id: classId,
      start_date: year.start_date,
    })
    return id
  }
  async function take(
    classId: string,
    date: string,
    marks: [string, 'present' | 'late' | 'absent'][],
  ) {
    await insertRow('attendance_registers', { class_id: classId, date })
    for (const [studentId, status] of marks) {
      await insertRow('attendance', {
        class_id: classId,
        student_id: studentId,
        date,
        status,
      })
    }
  }

  try {
    const year1 = await schoolClass('Year 1', '1', null)
    const year4 = await schoolClass('Year 4', '4', SEED_IDS.staff.teacher)
    const year5 = await schoolClass('Year 5', '5', SEED_IDS.staff.teacher2)

    const cat = await pupil('Cat', 'Cole', year1)
    const amy = await pupil('Amy', 'Able', year4)
    const ben = await pupil('Ben', 'Brown', year4)
    const lea = await pupil('Lea', 'Leaver', year4, false)
    const dan = await pupil('Dan', 'Dunn', year5)

    // Year 4 takes its first two registers only. The school was open on the
    // next two days because other classes took registers then, so Year 4
    // missed those: the class report has to count the whole school's days.
    await take(year4, sat1, [
      [amy, 'present'],
      [ben, 'absent'],
      [lea, 'present'],
    ])
    await take(year4, wed1, [
      [amy, 'present'],
      [ben, 'late'],
    ])
    await take(year1, sat1, [[cat, 'present']])
    await take(year1, sat2, [[cat, 'present']])
    await take(year5, wed2, [[dan, 'present']])

    // The class's register page links to its attendance report, which
    // covers the class's academic year.
    await page.goto(`/classes/${year4}`)
    await page.getByRole('link', { name: 'Attendance report' }).click()
    await expect(page).toHaveURL(`/classes/${year4}/attendance-report`)
    await expect(
      page.getByRole('heading', { name: 'Year 4 — Attendance report' }),
    ).toBeVisible()

    const sheet = page.getByRole('region', { name: 'Year 4', exact: true })
    await expect(page.locator('[data-report-sheet]')).toHaveCount(1)
    await expect(sheet.getByText('Page 1 of 1')).toBeVisible()
    await expect(
      sheet.getByText(/Register not taken on 2 school days/),
    ).toBeVisible()
    await expect(sheet.getByText('Able, Amy')).toBeVisible()
    await expect(sheet.getByText('Brown, Ben')).toBeVisible()
    await expect(sheet.getByText('Leaver, Lea')).toHaveCount(0)
    const [fit] = await measureSheets(page)
    expect(fit.overflowing).toBe(false)
    expect(fit.scrollHeight).toBeLessThanOrEqual(fit.clientHeight)
    const teacherCopy = await sheetBody(page, 'Year 4')

    // The same page of the full report, which only the office can open, is
    // identical: same figures, same layout, same text size.
    const office = await browser.newContext({
      storageState: 'e2e/.auth/admin.json',
    })
    try {
      const officePage = await office.newPage()
      await officePage.goto(
        `/reports/full-attendance?from=${year.start_date}&to=${year.end_date}`,
      )
      await expect(officePage.locator('[data-report-sheet]')).toHaveCount(4)
      await measureSheets(officePage)
      expect(await sheetBody(officePage, 'Year 4')).toEqual(teacherCopy)
    } finally {
      await office.close()
    }

    // A shorter period, chosen on the page, is reported the same way.
    await page.getByLabel('To', { exact: true }).fill(wed1)
    await page.getByRole('button', { name: 'Load', exact: true }).click()
    await expect(page).toHaveURL(
      `/classes/${year4}/attendance-report?from=${year.start_date}&to=${wed1}`,
    )
    await expect(
      sheet.getByText('✓ Register taken on every school day'),
    ).toBeVisible()

    // Saved as PDF, the report is one A4 page.
    await page.emulateMedia({ media: 'print' })
    const pdf = await page.pdf({
      preferCSSPageSize: true,
      printBackground: true,
    })
    expect(pdfPageCount(pdf)).toBe(1)
    await page.emulateMedia({ media: 'screen' })

    // Another teacher's class is not theirs to see.
    await page.goto(`/classes/${year5}/attendance-report`)
    await expect(page.getByRole('heading', { name: 'Not found' })).toBeVisible()
    await expect(page.getByText('Dunn, Dan')).toHaveCount(0)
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
