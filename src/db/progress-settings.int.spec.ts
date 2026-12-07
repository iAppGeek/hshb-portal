import { afterAll, describe, expect, it } from 'vitest'

import {
  createReviewPeriod,
  deleteReviewPeriod,
  getReviewPeriods,
  updateReviewPeriod,
  createBehaviourCategory,
  createProgressSkill,
  deleteBehaviourCategory,
  deleteProgressSkill,
  getBehaviourCategories,
  getProgressSkills,
  setBehaviourCategoryActive,
  setProgressSkillActive,
  updateBehaviourCategory,
  updateProgressSkill,
} from './progress-settings'
import { resetDatabase, SEED } from './test-db'

afterAll(resetDatabase)

describe('behaviour categories', () => {
  it('lists the defaults in order, positive first', async () => {
    const all = await getBehaviourCategories()
    expect(all.map((c) => c.name)).toEqual([
      'Effort',
      'Participation',
      'Kindness',
      'Speaking Greek',
      'Helping others',
      'Off task',
      'Disruption',
      'Unkind',
      'No equipment',
      'Not listening',
    ])
    expect(all[0]).toMatchObject({
      kind: 'positive',
      active: true,
      created_by: SEED.staff.admin,
      updated_by: null,
    })
  })

  it('creates, updates and deletes an unused category, tracking who', async () => {
    const created = await createBehaviourCategory({
      name: 'Teamwork',
      kind: 'positive',
      sort_order: 11,
      created_by: SEED.staff.headteacher,
    })
    expect(created).toMatchObject({
      name: 'Teamwork',
      created_by: SEED.staff.headteacher,
      updated_by: null,
    })

    const { before, after } = await updateBehaviourCategory(created.id, {
      name: 'Team work',
      kind: 'negative',
      sort_order: 11,
      updated_by: SEED.staff.admin,
    })
    expect(before).toEqual(created)
    expect(after).toMatchObject({
      name: 'Team work',
      kind: 'negative',
      updated_by: SEED.staff.admin,
    })

    expect(await deleteBehaviourCategory(created.id)).toEqual(after)
    expect(
      (await getBehaviourCategories()).some((c) => c.id === created.id),
    ).toBe(false)
  })

  it('rejects a duplicate name, and points to an archived one', async () => {
    await expect(
      createBehaviourCategory({
        name: 'Effort',
        kind: 'positive',
        sort_order: 1,
        created_by: SEED.staff.admin,
      }),
    ).rejects.toThrow('A category called “Effort” already exists.')

    await setBehaviourCategoryActive(
      SEED.categories.kindness,
      false,
      SEED.staff.admin,
    )
    await expect(
      createBehaviourCategory({
        name: 'Kindness',
        kind: 'positive',
        sort_order: 3,
        created_by: SEED.staff.admin,
      }),
    ).rejects.toThrow(
      'An archived category is called “Kindness”. Restore it instead of adding it again.',
    )
    await expect(
      updateBehaviourCategory(SEED.categories.offTask, {
        name: 'Effort',
        kind: 'negative',
        sort_order: 6,
        updated_by: SEED.staff.admin,
      }),
    ).rejects.toThrow('A category called “Effort” already exists.')
  })

  it('archives and restores, and lists only active ones on request', async () => {
    const { before, after } = await setBehaviourCategoryActive(
      SEED.categories.offTask,
      false,
      SEED.staff.headteacher,
    )
    expect(before.active).toBe(true)
    expect(after).toMatchObject({
      active: false,
      updated_by: SEED.staff.headteacher,
    })
    const active = await getBehaviourCategories({ activeOnly: true })
    expect(active.some((c) => c.id === SEED.categories.offTask)).toBe(false)

    const restored = await setBehaviourCategoryActive(
      SEED.categories.offTask,
      true,
      SEED.staff.admin,
    )
    expect(restored.after.active).toBe(true)
  })

  it('keeps the kind and the row of a category that has points', async () => {
    await expect(
      updateBehaviourCategory(SEED.categories.effort, {
        name: 'Effort',
        kind: 'negative',
        sort_order: 1,
        updated_by: SEED.staff.admin,
      }),
    ).rejects.toThrow(/can’t change between positive and negative/)
    await expect(
      deleteBehaviourCategory(SEED.categories.effort),
    ).rejects.toThrow(
      'This category already has points, so it can only be archived.',
    )
    const renamed = await updateBehaviourCategory(SEED.categories.effort, {
      name: 'Hard work',
      kind: 'positive',
      sort_order: 1,
      updated_by: SEED.staff.admin,
    })
    expect(renamed.after.name).toBe('Hard work')
  })

  it('reports a category that no longer exists', async () => {
    await expect(
      setBehaviourCategoryActive(
        'a0000000-0000-0000-0000-0000000000ff',
        false,
        SEED.staff.admin,
      ),
    ).rejects.toThrow('That category no longer exists.')
  })
})

describe('skills', () => {
  it('lists the defaults in order', async () => {
    expect((await getProgressSkills()).map((s) => [s.name, s.kind])).toEqual([
      ['Speaking', 'attainment'],
      ['Listening', 'attainment'],
      ['Reading', 'attainment'],
      ['Writing', 'attainment'],
      ['Effort', 'effort'],
    ])
  })

  it('creates, updates, archives and deletes an unused skill', async () => {
    const created = await createProgressSkill({
      name: 'Grammar',
      kind: 'attainment',
      sort_order: 6,
      created_by: SEED.staff.admin,
    })
    const { after } = await updateProgressSkill(created.id, {
      name: 'Grammar',
      kind: 'effort',
      sort_order: 7,
      updated_by: SEED.staff.headteacher,
    })
    expect(after).toMatchObject({ kind: 'effort', sort_order: 7 })
    const archived = await setProgressSkillActive(
      created.id,
      false,
      SEED.staff.admin,
    )
    expect(archived.after.active).toBe(false)
    expect(
      (await getProgressSkills({ activeOnly: true })).map((s) => s.name),
    ).not.toContain('Grammar')
    await expect(
      createProgressSkill({
        name: 'Grammar',
        kind: 'attainment',
        sort_order: 6,
        created_by: SEED.staff.admin,
      }),
    ).rejects.toThrow(/archived skill is called “Grammar”/)
    expect((await deleteProgressSkill(created.id)).id).toBe(created.id)
  })

  it('keeps the kind and the row of a skill that has grades', async () => {
    await expect(
      updateProgressSkill(SEED.skills.speaking, {
        name: 'Speaking',
        kind: 'effort',
        sort_order: 1,
        updated_by: SEED.staff.admin,
      }),
    ).rejects.toThrow(/can’t change between attainment and effort/)
    await expect(deleteProgressSkill(SEED.skills.speaking)).rejects.toThrow(
      'This skill already has grades, so it can only be archived.',
    )
    await expect(
      createProgressSkill({
        name: 'Reading',
        kind: 'attainment',
        sort_order: 1,
        created_by: SEED.staff.admin,
      }),
    ).rejects.toThrow('A skill called “Reading” already exists.')
  })
})

describe('review periods', () => {
  it('adds, orders, changes and deletes periods inside the year', async () => {
    const spring = await createReviewPeriod({
      academic_year_id: SEED.years.current,
      name: 'Spring review',
      start_date: '2027-01-04',
      end_date: '2027-03-31',
      created_by: SEED.staff.headteacher,
    })
    const autumn = await createReviewPeriod({
      academic_year_id: SEED.years.current,
      name: 'Autumn review',
      start_date: '2026-09-01',
      end_date: '2026-12-18',
      created_by: SEED.staff.headteacher,
    })
    expect(
      (await getReviewPeriods(SEED.years.current)).map((p) => p.name),
    ).toEqual(['Autumn review', 'Spring review'])
    expect(await getReviewPeriods(SEED.years.prior)).toEqual([])

    const { before, after } = await updateReviewPeriod(spring.id, {
      name: 'Spring',
      start_date: '2027-01-04',
      end_date: '2027-04-02',
      updated_by: SEED.staff.admin,
    })
    expect(before.name).toBe('Spring review')
    expect(after).toMatchObject({ name: 'Spring', end_date: '2027-04-02' })

    expect((await deleteReviewPeriod(autumn.id)).id).toBe(autumn.id)
  })

  it('rejects dates outside the year, backwards dates and a repeated name', async () => {
    const base = {
      academic_year_id: SEED.years.current,
      name: 'Summer',
      start_date: '2027-05-01',
      end_date: '2027-07-20',
      created_by: SEED.staff.admin,
    }
    await expect(
      createReviewPeriod({ ...base, end_date: '2027-09-30' }),
    ).rejects.toThrow('A review period must fall within 2026-27.')
    await expect(
      createReviewPeriod({ ...base, end_date: '2027-04-01' }),
    ).rejects.toThrow('The end date can’t be before the start date.')
    await createReviewPeriod(base)
    await expect(createReviewPeriod(base)).rejects.toThrow(
      'A review period called “Summer” already exists.',
    )
  })
})
