import { describe, expect, it } from 'vitest'

import { toCsv } from './csv'

describe('toCsv', () => {
  it('joins cells with commas and rows with CRLF', () => {
    expect(
      toCsv([
        ['a', 'b'],
        ['c', 'd'],
      ]),
    ).toBe('a,b\r\nc,d\r\n')
  })

  it('quotes cells with commas, quotes and line breaks, doubling quotes', () => {
    expect(toCsv([['a,b', 'say "hi"', 'one\ntwo', 'x\ry']])).toBe(
      '"a,b","say ""hi""","one\ntwo","x\ry"\r\n',
    )
  })

  it('prefixes a quote to cells a spreadsheet would run as formulas', () => {
    expect(toCsv([['=1+1', '+1', '-1', '@SUM(A1)', 'safe=']])).toBe(
      "'=1+1,'+1,'-1,'@SUM(A1),safe=\r\n",
    )
  })

  it('also guards cells starting with a tab or carriage return', () => {
    expect(toCsv([['\t=1', '\rx']])).toBe('\'\t=1,"\'\rx"\r\n')
  })

  it('quotes a guarded cell that also needs quotes', () => {
    expect(toCsv([['=a,b']])).toBe(`"'=a,b"\r\n`)
  })

  it('gives an empty string for no rows and keeps empty cells', () => {
    expect(toCsv([])).toBe('')
    expect(toCsv([['', 'x']])).toBe(',x\r\n')
  })
})
