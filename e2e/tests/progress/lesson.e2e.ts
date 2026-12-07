import { test, expect } from '../../fixtures/index'
import { SEED_IDS, sql } from '../../fixtures/seed'

const ALPHA = `/progress/${SEED_IDS.classes.alpha}`
const BOB = `${ALPHA}/students/${SEED_IDS.students.bob}`

/** A note no other test or project writes, so assertions find only ours. */
function uniqueNote(testId: string, projectName: string): string {
  return `E2E ${projectName} ${testId}`.replace(/[^\w ]/g, '')
}

test.describe('Progress lesson page as the class teacher', () => {
  test.use({ storageState: 'e2e/.auth/teacher.json' })

  let note: string

  test.beforeEach(async ({}, testInfo) => {
    note = uniqueNote(testInfo.testId, testInfo.project.name)
  })

  test.afterEach(async () => {
    await sql`delete from behaviour_points where note = ${note}`
  })

  test('gives a point with a note, undoes it, and sees it on the timeline', async ({
    page,
  }) => {
    await page.goto('/progress')
    // The seed teacher has one class, so Progress opens it.
    await expect(page).toHaveURL(new RegExp(`${ALPHA}$`))

    const bob = page.getByRole('button', { name: /^Bob S\./ })
    await bob.click()
    await page.getByLabel('Note (optional)').fill(note)
    await page.getByRole('button', { name: 'Kindness' }).click()

    const toast = page.getByRole('status')
    await expect(toast).toContainText('+1 Kindness for Bob S.')
    await toast.getByRole('button', { name: 'Undo' }).click()
    await expect(toast).toBeHidden()
    await expect
      .poll(
        async () =>
          (
            await sql`select count(*)::int as n from behaviour_points where note = ${note}`
          )[0].n,
      )
      .toBe(0)

    await bob.click()
    await page.getByLabel('Note (optional)').fill(note)
    await page.getByRole('button', { name: 'Kindness' }).click()
    await expect(page.getByRole('status')).toContainText('+1 Kindness')

    await page.goto(BOB)
    const entry = page.getByRole('listitem').filter({ hasText: note })
    await expect(entry).toContainText('+1 Kindness')
    await expect(entry).toContainText('Added by Tom Teacher')
    await expect(entry.getByRole('button', { name: /^Undo/ })).toBeVisible()

    // Added, undone (deleted), added again. Audit rows are written after the
    // response, so wait for them.
    await expect
      .poll(async () => {
        const [audit] = await sql<{ n: number }[]>`
          select count(*)::int as n from audit_log
          where entity = 'behaviour_point' and details->>'note' = ${note}`
        return audit.n
      })
      .toBe(3)
  })

  test('cannot change an entry more than 14 days after its lesson', async ({
    page,
  }) => {
    await page.goto(`${ALPHA}/students/${SEED_IDS.students.alice}`)
    // Seeded: +1 Effort on 12 September, added by this teacher.
    const seeded = page.getByRole('listitem').filter({ hasText: '+1 Effort' })
    await expect(seeded).toBeVisible()
    await expect(seeded.getByRole('button', { name: 'Edit' })).toHaveCount(0)
    await expect(seeded.getByRole('button', { name: 'Delete' })).toHaveCount(0)
  })

  test("cannot open another teacher's class", async ({ page }) => {
    await page.goto(`/progress/${SEED_IDS.classes.beta}`)
    await expect(page.getByRole('heading', { name: 'Not found' })).toBeVisible()
  })
})

test.describe('Progress lesson page as the secretary', () => {
  test.use({ storageState: 'e2e/.auth/secretary.json' })

  test('sees the class but cannot record', async ({ page }) => {
    await page.goto(ALPHA)
    await expect(page.getByText('View only')).toBeVisible()
    await expect(page.getByRole('button', { name: 'Whole class' })).toHaveCount(
      0,
    )
  })
})

test.describe('Progress settings as the headteacher', () => {
  test.use({ storageState: 'e2e/.auth/headteacher.json' })

  let name: string

  test.beforeEach(async ({}, testInfo) => {
    name = `E2E ${testInfo.project.name.replace(/\W/g, '')} ${testInfo.retry}`
  })

  test.afterEach(async () => {
    await sql`delete from behaviour_categories where name = ${name}`
  })

  test('adds and archives a behaviour category', async ({ page }) => {
    await page.goto('/progress/settings')
    await page.getByRole('button', { name: 'Add category' }).click()
    await page.getByLabel('Name').fill(name)
    await page.getByRole('button', { name: 'Add', exact: true }).click()

    await page.getByRole('button', { name: `Archive ${name}` }).click()
    await expect(
      page.getByRole('button', { name: `Restore ${name}` }),
    ).toBeVisible()

    await expect
      .poll(async () => {
        const [audit] = await sql<{ actions: string[] | null }[]>`
          select array_agg(a.action order by a.created_at) as actions
          from audit_log a
          join behaviour_categories c on c.id::text = a.entity_id
          where a.entity = 'behaviour_category' and c.name = ${name}`
        return audit.actions
      })
      .toEqual(['create', 'update'])
  })
})
