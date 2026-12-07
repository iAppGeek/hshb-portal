import { afterAll, describe, expect, it } from 'vitest'

import { addNote, deleteNote, getNoteById, updateNote } from './student-notes'
import { resetDatabase, SEED } from './test-db'

afterAll(resetDatabase)

describe('student notes', () => {
  it('adds, updates and deletes a note, tracking who', async () => {
    const note = await addNote({
      class_id: SEED.classes.beta,
      student_id: SEED.students.carol,
      noted_on: '2026-10-03',
      kind: 'achievement',
      body: 'Read a whole page aloud',
      created_by: SEED.staff.teacher2,
    })
    expect(note).toMatchObject({
      kind: 'achievement',
      created_by: SEED.staff.teacher2,
      updated_by: null,
    })

    const { before, after } = await updateNote(note.id, {
      noted_on: '2026-10-10',
      kind: 'handover',
      body: 'Ready for Year 3 reading',
      updated_by: SEED.staff.admin,
    })
    expect(before).toEqual(note)
    expect(after).toMatchObject({
      noted_on: '2026-10-10',
      kind: 'handover',
      body: 'Ready for Year 3 reading',
      updated_by: SEED.staff.admin,
    })

    expect(await deleteNote(note.id)).toEqual(after)
    expect(await getNoteById(note.id)).toBeNull()
  })

  it('checks the date and enrolment on add and on a moved date', async () => {
    await expect(
      addNote({
        class_id: SEED.classes.beta,
        student_id: SEED.students.alice,
        noted_on: '2026-10-03',
        kind: 'general',
        body: 'x',
        created_by: SEED.staff.admin,
      }),
    ).rejects.toThrow("Alice Student wasn't in Beta on 3 Oct 2026.")

    const note = await addNote({
      class_id: SEED.classes.beta,
      student_id: SEED.students.carol,
      noted_on: '2026-10-03',
      kind: 'concern',
      body: 'Tired',
      created_by: SEED.staff.teacher2,
    })
    await expect(
      updateNote(note.id, {
        noted_on: '2026-08-01',
        kind: 'concern',
        body: 'Tired',
        updated_by: SEED.staff.admin,
      }),
    ).rejects.toThrow("Choose a date in 2026-27 that isn't in the future.")
  })
})
