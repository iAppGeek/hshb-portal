import { describe, expect, it } from 'vitest'

import { createdRow, deletedRow, updatedRow } from './progressAudit'

const POINT = {
  id: 'p1',
  student_id: 's1',
  class_id: 'c1',
  occurred_on: '2026-12-05',
  category_id: 'cat1',
  value: 1,
  note: null,
  source: 'portal',
  created_by: 'staff-1',
  created_at: '2026-12-05T10:00:00Z',
  updated_by: null,
  updated_at: '2026-12-05T10:00:00Z',
}

describe('createdRow', () => {
  it("records the new row's values without its bookkeeping", () => {
    expect(createdRow('behaviour_point', POINT)).toEqual({
      action: 'create',
      entity: 'behaviour_point',
      entityId: 'p1',
      details: {
        student_id: 's1',
        class_id: 'c1',
        occurred_on: '2026-12-05',
        category_id: 'cat1',
        value: 1,
        note: null,
        source: 'portal',
      },
    })
  })
})

describe('updatedRow', () => {
  it('records each changed field with its old and new value', () => {
    const after = {
      ...POINT,
      note: 'Shouting',
      updated_by: 'staff-2',
      updated_at: '2026-12-07T09:00:00Z',
    }
    expect(updatedRow('behaviour_point', { before: POINT, after })).toEqual({
      action: 'update',
      entity: 'behaviour_point',
      entityId: 'p1',
      details: {
        student_id: 's1',
        class_id: 'c1',
        changes: { note: { from: null, to: 'Shouting' } },
      },
    })
  })

  it('is null when only the bookkeeping changed', () => {
    const after = { ...POINT, updated_by: 'staff-2', updated_at: 'later' }
    expect(updatedRow('behaviour_point', { before: POINT, after })).toBeNull()
  })

  it('leaves out the context for rows without a student or class', () => {
    const before = { id: 'k1', name: 'Effort', updated_by: null }
    const after = { id: 'k1', name: 'Hard work', updated_by: 'staff-1' }
    expect(updatedRow('behaviour_category', { before, after })).toEqual({
      action: 'update',
      entity: 'behaviour_category',
      entityId: 'k1',
      details: { changes: { name: { from: 'Effort', to: 'Hard work' } } },
    })
  })
})

describe('deletedRow', () => {
  it('records the row as it was, and marks an undo', () => {
    expect(deletedRow('behaviour_point', POINT).details).not.toHaveProperty(
      'undo',
    )
    expect(deletedRow('behaviour_point', POINT, { undo: true })).toEqual({
      action: 'delete',
      entity: 'behaviour_point',
      entityId: 'p1',
      details: {
        student_id: 's1',
        class_id: 'c1',
        occurred_on: '2026-12-05',
        category_id: 'cat1',
        value: 1,
        note: null,
        source: 'portal',
        undo: true,
      },
    })
  })
})

describe('extra details', () => {
  const MARK = { id: 'm1', student_id: 's1', status: 'late' }
  const EXTRA = { class_id: 'c1' }

  it('adds the class to a created, updated or deleted mark', () => {
    expect(createdRow('homework_record', MARK, EXTRA).details).toEqual({
      student_id: 's1',
      status: 'late',
      class_id: 'c1',
    })
    expect(
      updatedRow(
        'homework_record',
        { before: MARK, after: { ...MARK, status: 'completed' } },
        EXTRA,
      )?.details,
    ).toEqual({
      student_id: 's1',
      class_id: 'c1',
      changes: { status: { from: 'late', to: 'completed' } },
    })
    expect(deletedRow('homework_record', MARK, {}, EXTRA).details).toEqual({
      student_id: 's1',
      status: 'late',
      class_id: 'c1',
    })
  })
})
