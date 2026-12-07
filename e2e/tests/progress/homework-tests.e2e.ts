import { test, expect } from '../../fixtures/index'
import { SEED_IDS, sql } from '../../fixtures/seed'

const ALPHA = `/progress/${SEED_IDS.classes.alpha}`

test.describe('Homework and tests as the class teacher', () => {
  test.use({ storageState: 'e2e/.auth/teacher.json' })

  let title: string

  test.beforeEach(async ({}, testInfo) => {
    title = `E2E ${testInfo.project.name} ${testInfo.testId}`.replace(
      /[^\w ]/g,
      '',
    )
  })

  test.afterEach(async () => {
    await sql`delete from homework where title = ${title}`
    await sql`delete from assessments where title = ${title}`
  })

  test('sets homework and marks the class, with one audit row per mark', async ({
    page,
  }) => {
    await page.goto(`${ALPHA}?tab=homework`)
    await page.getByRole('button', { name: 'Set homework' }).click()
    await page.getByLabel('Title').fill(title)
    await page.getByLabel('Due on').fill('2027-01-30')
    await page.getByRole('button', { name: 'Set homework' }).last().click()

    const row = page.getByRole('listitem').filter({ hasText: title })
    await expect(row).toContainText('0 of 2 done')
    await row.getByRole('link', { name: 'Mark ▸' }).click()

    await page.getByRole('button', { name: 'Mark everyone completed' }).click()
    await page
      .getByRole('group', { name: "Bob Student's homework" })
      .getByRole('button', { name: 'Late' })
      .click()
    await page.getByRole('button', { name: 'Save marks' }).click()
    await expect(page.getByRole('status')).toHaveText('Saved 2 changes.')

    await page.goto(`${ALPHA}?tab=homework`)
    await expect(
      page.getByRole('listitem').filter({ hasText: title }),
    ).toContainText('2 of 2 done')

    await expect
      .poll(async () => {
        const [audit] = await sql<{ n: number }[]>`
          select count(*)::int as n from audit_log a
          join homework_records r on r.id::text = a.entity_id
          join homework h on h.id = r.homework_id
          where a.entity = 'homework_record' and h.title = ${title}`
        return audit.n
      })
      .toBe(2)
  })

  test('adds a test and enters marks, with the average as they are typed', async ({
    page,
  }) => {
    await page.goto(`${ALPHA}?tab=assessments`)
    await page.getByRole('button', { name: 'New test' }).click()
    await page.getByLabel('Title').fill(title)
    await page.getByLabel('Maximum mark').fill('20')
    await page.getByRole('button', { name: 'Add test' }).click()

    await page
      .getByRole('listitem')
      .filter({ hasText: title })
      .getByRole('link', { name: 'Marks ▸' })
      .click()

    await page.getByLabel('Mark for Alice Student').fill('18')
    await page.getByLabel('Mark for Alice Student').press('Enter')
    await expect(page.getByLabel('Mark for Bob Student')).toBeFocused()
    await page.getByLabel('Mark for Bob Student').fill('12')
    await expect(
      page.getByText('Average 15.0 / 20 (75%) · Range 12–18 · 2 marked'),
    ).toBeVisible()
    await page.getByRole('button', { name: 'Save marks' }).click()
    await expect(page.getByRole('status')).toHaveText('Saved 2 changes.')

    await page.goto(`${ALPHA}?tab=assessments`)
    await expect(
      page.getByRole('listitem').filter({ hasText: title }),
    ).toContainText('Average 75% (2 marked)')
  })
})
