import { test, expect } from '../../fixtures/index'
import { SEED_IDS, sql } from '../../fixtures/seed'

test.describe('Progress overview as the headteacher', () => {
  test.use({ storageState: 'e2e/.auth/headteacher.json' })

  let name: string

  test.beforeEach(async ({}, testInfo) => {
    name = `E2E admin ${testInfo.project.name.replace(/\W/g, '')} ${testInfo.retry}`
  })

  test.afterEach(async () => {
    await sql`delete from behaviour_categories where name = ${name}`
  })

  test('sees every class on the overview, with the change log link', async ({
    page,
  }) => {
    await page.goto('/progress')
    const alpha = page.getByRole('row').filter({ hasText: 'Alpha' })
    await expect(alpha.getByRole('link', { name: 'Alpha' })).toHaveAttribute(
      'href',
      `/progress/${SEED_IDS.classes.alpha}`,
    )
    await expect(alpha).toContainText('Tom Teacher')
    await expect(page.getByRole('link', { name: 'Change log' })).toBeVisible()
    await expect(page.getByRole('link', { name: 'Activity' })).toBeVisible()
  })

  test('finds a settings change in the change log', async ({ page }) => {
    await page.goto('/progress/settings')
    await page.getByRole('button', { name: 'Add category' }).click()
    await page.getByLabel('Name').fill(name)
    await page.getByRole('button', { name: 'Add', exact: true }).click()
    await expect(page.getByText(name).first()).toBeVisible()

    await expect
      .poll(async () => {
        const [audit] = await sql<{ n: number }[]>`
          select count(*)::int as n from audit_log a
          join behaviour_categories c on c.id::text = a.entity_id
          where a.entity = 'behaviour_category' and c.name = ${name}`
        return audit.n
      })
      .toBe(1)

    await page.goto('/progress')
    await page.getByRole('link', { name: 'Change log' }).click()
    await expect(page).toHaveURL(/\/progress\/changes/)
    await page.getByLabel('Type').selectOption({ label: 'Behaviour category' })
    await page.getByRole('button', { name: 'Filter' }).click()
    await expect(page.getByText(`Name: ${name}`)).toBeVisible()
  })

  test('reads the school activity and downloads it as CSV', async ({
    page,
  }) => {
    await page.goto('/progress?view=activity')
    await expect(page.getByText('Alice Student').first()).toBeVisible()

    const link = page.getByRole('link', { name: 'Download CSV' })
    await expect(link).toHaveAttribute('href', /^\/progress\/export\?/)
    const href = (await link.getAttribute('href')) ?? ''
    const response = await page.request.get(href)
    expect(response.status()).toBe(200)
    expect(response.headers()['content-type']).toContain('text/csv')
    expect(response.headers()['content-disposition']).toContain(
      'progress-activity-',
    )
    const body = await response.text()
    expect(body.split('\r\n')[0]).toBe(
      'Lesson date,Class,Student,Type,Entry,Detail,Added by,Added at,Edited by,Edited at',
    )
    expect(body).toContain('Alice Student')
  })
})

test.describe('Progress overview as a teacher', () => {
  test.use({ storageState: 'e2e/.auth/teacher.json' })

  test('is sent away from the change log and the export', async ({ page }) => {
    await page.goto('/progress/changes')
    await expect(page).toHaveURL(/\/dashboard/)

    const response = await page.request.get('/progress/export')
    expect(response.headers()['content-type'] ?? '').not.toContain('text/csv')
  })
})
