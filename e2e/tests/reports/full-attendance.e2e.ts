import { test, expect } from '../../fixtures/index'
import {
  deleteAcademicYearByCode,
  insertRow,
  isolatedPastAcademicYear,
  sql,
} from '../../fixtures/seed'

test.use({ storageState: 'e2e/.auth/admin.json' })

function plusDays(date: string, days: number): string {
  const [year, month, day] = date.split('-').map(Number)
  return new Date(Date.UTC(year, month - 1, day + days))
    .toISOString()
    .slice(0, 10)
}

/** The first date on or after `date` that falls on `weekday` (0 = Sunday). */
function onOrAfter(date: string, weekday: number): string {
  const [year, month, day] = date.split('-').map(Number)
  const current = new Date(Date.UTC(year, month - 1, day)).getUTCDay()
  return plusDays(date, (weekday - current + 7) % 7)
}

/** Pages in a PDF Chromium printed: one `/Type /Page` object each. */
function pdfPageCount(pdf: Buffer): number {
  return pdf.toString('latin1').match(/\/Type\s*\/Page\b(?!s)/g)?.length ?? 0
}

test('prints the whole school and each class on its own A4 page', async ({
  page,
}, testInfo) => {
  // An academic year of its own, so the report holds only this test's classes.
  const year = await isolatedPastAcademicYear(testInfo)
  const sat1 = onOrAfter(year.start_date, 6)
  const wed1 = onOrAfter(sat1, 3)
  const sat2 = plusDays(sat1, 7)
  const from = year.start_date
  const to = sat2

  const guardianId = await insertRow('guardians', {
    first_name: 'E2E',
    last_name: 'FullReportGuardian',
    phone: '07700000151',
  })
  const studentIds: string[] = []
  async function pupil(
    firstName: string,
    lastName: string,
    active = true,
  ): Promise<string> {
    const id = await insertRow('students', {
      first_name: firstName,
      last_name: lastName,
      student_code: `E2E-full-${crypto.randomUUID()}`,
      primary_guardian_id: guardianId,
      address_guardian_id: guardianId,
      active,
    })
    studentIds.push(id)
    return id
  }
  const classIds: string[] = []
  async function schoolClass(name: string, yearGroup: string) {
    const id = await insertRow('classes', {
      name,
      year_group: yearGroup,
      academic_year_id: year.id,
      active: true,
    })
    classIds.push(id)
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
    // Year 1 has Saturday lessons only, and forgets its second register.
    const year1 = await schoolClass('Year 1', '1')
    // Year 3 has Wednesday and Saturday lessons, and takes every register.
    const year3 = await schoolClass('Year 3', '3')
    // A test class is left out, even with a register.
    const testClass = await schoolClass('Test class', 'Test')

    const amy = await pupil('Amy', 'Able')
    const ben = await pupil('Ben', 'Brown')
    const cat = await pupil('Cat', 'Cole')
    const lea = await pupil('Lea', 'Leaver', false)
    for (const [studentId, classId] of [
      [amy, year1],
      [ben, year1],
      [cat, year3],
      [lea, year3],
    ]) {
      await insertRow('student_classes', {
        student_id: studentId,
        class_id: classId,
        start_date: from,
      })
    }

    await take(year1, sat1, [
      [amy, 'present'],
      [ben, 'absent'],
    ])
    await take(year3, sat1, [
      [cat, 'present'],
      [lea, 'present'],
    ])
    await take(year3, wed1, [[cat, 'late']])
    await take(year3, sat2, [[cat, 'present']])
    await take(testClass, sat1, [])

    // The Reports page links to the full report for the range shown.
    await page.goto(`/reports?mode=range&from=${from}&to=${to}`)
    await page.getByRole('link', { name: 'Open full report' }).click()
    await expect(page).toHaveURL(
      `/reports/full-attendance?from=${from}&to=${to}`,
    )

    const sheets = page.locator('[data-report-sheet]')
    await expect(sheets).toHaveCount(3)
    expect(
      await sheets.evaluateAll((els) =>
        els.map((el) => el.getAttribute('aria-label')),
      ),
    ).toEqual(['Whole school', 'Year 1', 'Year 3'])

    // Whole school: 4 of 5 sessions (Ben absent); 4 of 5 registers.
    const school = page.getByRole('region', { name: 'Whole school' })
    await expect(
      school.getByRole('heading', { name: 'Attendance report — whole school' }),
    ).toBeVisible()
    await expect(school.getByText('80.0%')).toBeVisible()
    await expect(school.getByText('⚠ 1 missed')).toBeVisible()
    // Amy and Cat came to every session; Ben missed his only one.
    const perfect = school
      .getByText('100% attendance', { exact: true })
      .locator('..')
    await expect(perfect).toContainText('2 / 3')
    await expect(perfect).toContainText('66.7% of ranked students')
    const year1Row = school.getByRole('row').filter({ hasText: 'Year 1' })
    await expect(year1Row.getByText('No Wed')).toBeVisible()
    await expect(year1Row.getByText('(−1)')).toBeVisible()
    await expect(school.getByText('Page 1 of 3')).toBeVisible()
    await expect(
      school.getByText(/Not included: Test class \(test class\)/),
    ).toBeVisible()
    await expect(
      school.getByText(/1 student who left the school is excluded/),
    ).toBeVisible()

    // Year 1: Saturdays only, one register missed.
    const year1Sheet = page.getByRole('region', { name: 'Year 1' })
    await expect(year1Sheet.getByText(/Saturday lessons only/)).toBeVisible()
    await expect(
      year1Sheet.getByText(/Register not taken on 1 school day/),
    ).toBeVisible()
    await expect(year1Sheet.getByText('No register')).toBeVisible()
    await expect(
      year1Sheet.getByRole('columnheader', { name: 'Wednesday' }),
    ).toHaveCount(0)
    await expect(year1Sheet.getByText('Brown, Ben')).toBeVisible()

    // Year 3: both days, every register taken, the leaver left out.
    const year3Sheet = page.getByRole('region', { name: 'Year 3' })
    await expect(
      year3Sheet.getByText(/Wednesday and Saturday lessons/),
    ).toBeVisible()
    await expect(
      year3Sheet.getByText('✓ Register taken on every school day'),
    ).toBeVisible()
    await expect(
      year3Sheet.getByRole('columnheader', { name: 'Wednesday' }),
    ).toBeVisible()
    await expect(year3Sheet.getByText('Cole, Cat')).toBeVisible()
    await expect(year3Sheet.getByText('Leaver, Lea')).toHaveCount(0)

    // Saved as PDF, each sheet is exactly one A4 page.
    await page.emulateMedia({ media: 'print' })
    const pdf = await page.pdf({
      preferCSSPageSize: true,
      printBackground: true,
    })
    expect(pdfPageCount(pdf)).toBe(3)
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
