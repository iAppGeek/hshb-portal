import { describe, expect, it } from 'vitest'

import { select, selectBase, selectCompact } from './styles'

// @tailwindcss/forms draws the chevron in a select's right padding; a
// symmetric `px-*` shrinks that padding and puts the text under the arrow.
describe.each([
  ['selectBase', selectBase],
  ['select', select],
  ['selectCompact', selectCompact],
])('%s', (_name, classes) => {
  const tokens = classes.split(/\s+/)

  it('leaves right padding for the chevron', () => {
    expect(tokens.some((t) => /^pr-(9|10|11|12)$/.test(t))).toBe(true)
  })

  it('sets no symmetric horizontal padding', () => {
    expect(tokens.some((t) => t.startsWith('px-'))).toBe(false)
  })
})

describe('select', () => {
  it('is full width below its label', () => {
    expect(select.split(/\s+/)).toEqual(
      expect.arrayContaining(['mt-1', 'w-full']),
    )
  })
})
