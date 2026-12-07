import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { createAssessment, saveAssessmentResults } from './assessments'
import { awardPoints } from './behaviour-points'
import { saveHomeworkMarks, setHomework } from './homework'
import { getProgressFeed } from './progress-feed'
import {
  getClassProgressSummary,
  getProgressOverview,
} from './progress-summary'
import { recordGrade } from './skill-grades'
import { addNote } from './student-notes'
import { addTarget } from './student-targets'
import { resetDatabase, SEED } from './test-db'

const BY = SEED.staff.teacher

beforeAll(async () => {
  // Alice: 2 positive (Kindness twice), 1 negative.
  for (const [category, date] of [
    [SEED.categories.kindness, '2026-10-03'],
    [SEED.categories.kindness, '2026-10-10'],
    [SEED.categories.offTask, '2026-10-10'],
  ] as const) {
    await awardPoints({
      class_id: SEED.classes.alpha,
      student_ids: [SEED.students.alice],
      occurred_on: date,
      category_id: category,
      note: null,
      created_by: BY,
    })
  }
  const hw1 = await setHomework({
    class_id: SEED.classes.alpha,
    set_on: '2026-10-03',
    due_on: '2026-10-10',
    title: 'One',
    description: null,
    created_by: BY,
  })
  const hw2 = await setHomework({
    class_id: SEED.classes.alpha,
    set_on: '2026-10-10',
    due_on: '2026-10-17',
    title: 'Two',
    description: null,
    created_by: BY,
  })
  const hw3 = await setHomework({
    class_id: SEED.classes.alpha,
    set_on: '2026-10-10',
    due_on: '2026-10-17',
    title: 'Three',
    description: null,
    created_by: BY,
  })
  for (const [hw, status] of [
    [hw1.id, 'late'],
    [hw2.id, 'not_completed'],
    [hw3.id, 'not_assigned'],
  ] as const) {
    await saveHomeworkMarks(
      hw,
      [{ student_id: SEED.students.alice, status, note: null }],
      BY,
    )
  }
  await recordGrade({
    class_id: SEED.classes.alpha,
    student_id: SEED.students.alice,
    skill_id: SEED.skills.speaking,
    assessed_on: '2026-10-24',
    grade: 3,
    comment: null,
    created_by: BY,
  })
  const test = await createAssessment({
    class_id: SEED.classes.alpha,
    held_on: '2026-10-17',
    title: 'Unit 1',
    kind: 'class_test',
    max_mark: 40,
    created_by: BY,
  })
  await saveAssessmentResults(
    test.id,
    [
      {
        student_id: SEED.students.alice,
        mark: 30,
        absent: false,
        comment: 'Good',
      },
    ],
    BY,
  )
  await addTarget({
    class_id: SEED.classes.alpha,
    student_id: SEED.students.alice,
    set_on: '2026-10-03',
    body: 'Speak up',
    created_by: BY,
  })
  await addNote({
    class_id: SEED.classes.alpha,
    student_id: SEED.students.alice,
    noted_on: '2026-10-20',
    kind: 'achievement',
    body: 'Lovely reading',
    created_by: BY,
  })
})

afterAll(resetDatabase)

describe('getClassProgressSummary', () => {
  it('sums up each student in the class for the period', async () => {
    const rows = await getClassProgressSummary(
      SEED.classes.alpha,
      '2026-09-01',
      '2026-12-31',
    )
    expect(rows.map((r) => r.first_name)).toEqual(['Alice', 'Bob'])
    expect(rows[0]).toEqual({
      student_id: SEED.students.alice,
      first_name: 'Alice',
      last_name: 'Student',
      // The seeded Effort point on 12 Sept, plus Kindness twice.
      positive: 3,
      negative: 1,
      top_category: 'Kindness',
      // Late counts as done; Not assigned is left out.
      homework_done: 1,
      homework_counted: 2,
      grades: [
        {
          skill_id: SEED.skills.speaking,
          grade: 3,
          scale: 'expectations',
          previous: 2,
        },
      ],
      last_test_percent: 75,
      open_targets: 1,
      last_note: 'Lovely reading',
    })
    expect(rows[1]).toMatchObject({
      positive: 0,
      top_category: null,
      homework_counted: 0,
      grades: [],
      last_test_percent: null,
      last_note: null,
    })
  })

  it('keeps to the period', async () => {
    const [alice] = await getClassProgressSummary(
      SEED.classes.alpha,
      '2026-10-05',
      '2026-10-12',
    )
    expect(alice).toMatchObject({
      positive: 1,
      negative: 1,
      homework_done: 1,
      grades: [],
      last_test_percent: null,
      last_note: null,
    })
  })
})

describe('getProgressOverview', () => {
  it('counts what was recorded in each class of the year', async () => {
    const rows = await getProgressOverview(
      SEED.years.current,
      '2026-09-01',
      '2026-12-31',
    )
    expect(rows.map((r) => r.class_id).sort()).toEqual(
      [SEED.classes.alpha, SEED.classes.beta, SEED.classes.gamma].sort(),
    )
    const alpha = rows.find((r) => r.class_id === SEED.classes.alpha)
    expect(alpha).toMatchObject({
      class_name: 'Alpha',
      active: true,
      students: 2,
      positive: 3,
      negative: 1,
      homework_set: 3,
      homework_marked: 3,
      tests: 1,
      // Alice has a grade, Bob does not.
      graded_percent: 50,
    })
    expect(alpha?.teacher).toEqual({
      first_name: 'Tom',
      last_name: 'Teacher',
      display_name: null,
    })
    // The ISO form every other timestamp in the app has.
    expect(alpha?.last_entry_at).toMatch(
      /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?(Z|[+-]\d{2}:\d{2})$/,
    )
  })

  it('keeps to the period', async () => {
    const rows = await getProgressOverview(
      SEED.years.current,
      '2026-10-05',
      '2026-10-12',
    )
    const alpha = rows.find((r) => r.class_id === SEED.classes.alpha)
    expect(alpha).toMatchObject({
      positive: 1,
      negative: 1,
      homework_set: 1,
      homework_marked: 1,
      tests: 0,
      graded_percent: 0,
    })
  })

  it('shows a class with nothing recorded', async () => {
    const rows = await getProgressOverview(
      SEED.years.current,
      '2026-09-01',
      '2026-12-31',
    )
    const gamma = rows.find((r) => r.class_id === SEED.classes.gamma)
    expect(gamma).toMatchObject({
      students: 0,
      positive: 0,
      negative: 0,
      homework_set: 0,
      homework_marked: 0,
      tests: 0,
      graded_percent: null,
      last_entry_at: null,
    })
  })

  it('has no classes for another year', async () => {
    const rows = await getProgressOverview(
      '05000000-0000-4000-8000-0000000000ff',
      '2026-09-01',
      '2026-12-31',
    )
    expect(rows).toEqual([])
  })
})

describe('the feed', () => {
  it('includes targets, homework marks and test marks', async () => {
    const feed = await getProgressFeed({
      studentId: SEED.students.alice,
      types: ['student_target', 'homework_record', 'assessment_result'],
      limit: 10,
    })
    expect(
      feed.map((e) => [
        e.entity,
        e.date,
        e.title,
        e.value,
        e.max_value,
        e.status,
      ]),
    ).toEqual([
      ['assessment_result', '2026-10-17', 'Unit 1', 30, 40, null],
      ['homework_record', '2026-10-17', 'Three', null, null, 'not_assigned'],
      ['homework_record', '2026-10-17', 'Two', null, null, 'not_completed'],
      ['homework_record', '2026-10-10', 'One', null, null, 'late'],
      ['student_target', '2026-10-03', 'target', null, null, 'open'],
    ])
    expect(feed[0]).toMatchObject({
      class_id: SEED.classes.alpha,
      detail: 'Good',
    })
  })
})
