import { describe, expect, it } from 'vitest'

import { auditChanges } from './auditChanges'

describe('auditChanges', () => {
  it('lists only the fields that changed, with old and new values', () => {
    expect(
      auditChanges(
        { title: 'Ms', role: 'teacher', display_name: null },
        { title: 'Dr', role: 'teacher', display_name: 'Dr S' },
      ),
    ).toEqual({
      title: { from: 'Ms', to: 'Dr' },
      display_name: { from: null, to: 'Dr S' },
    })
  })

  it('treats undefined and missing values as null', () => {
    expect(auditChanges({ a: null }, { a: undefined, b: undefined })).toEqual(
      {},
    )
    expect(auditChanges({}, { b: 'x' })).toEqual({
      b: { from: null, to: 'x' },
    })
  })

  it('leaves out the ignored fields', () => {
    expect(
      auditChanges(
        { grade: 2, updated_by: null, updated_at: 'a' },
        { grade: 3, updated_by: 'x', updated_at: 'b' },
        ['updated_by', 'updated_at'],
      ),
    ).toEqual({ grade: { from: 2, to: 3 } })
  })
})
