import { test, expect } from '../../fixtures/index'
import { SEED_IDS, setCurrentAcademicYear, sql } from '../../fixtures/seed'

// Clearing the current academic year affects every page, so this file runs in
// the `global` project once the per-role projects have finished.

test.describe.serial('Reports with no current academic year', () => {
  test.beforeAll(async () => {
    await sql`update academic_years set is_current = false where is_current`
  })

  test.afterAll(async () => {
    await setCurrentAcademicYear(SEED_IDS.academicYears.current)
  })

  test('"This academic year" explains why it cannot be shown', async ({
    page,
  }) => {
    await page.goto('/reports?mode=year')

    const alert = page
      .getByRole('alert')
      .filter({ hasText: 'This academic year can’t be shown' })
    await expect(alert).toBeVisible()
    await expect(alert).toContainText(
      'No academic year is marked as current. An admin can mark one under Admin → Academic years.',
    )
    // The rest of the page still works: other views are a click away.
    await expect(
      page.getByRole('button', { name: 'Range', exact: true }),
    ).toBeVisible()
    await expect(page.getByText('Something went wrong')).toHaveCount(0)
  })
})
