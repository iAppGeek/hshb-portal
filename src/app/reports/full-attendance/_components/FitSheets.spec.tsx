import { describe, expect, it } from 'vitest'

import { fitSheet } from './FitSheets'

/** A sheet whose content is `height` px tall at 9pt, shrinking with the text. */
function sheetWith(height: number, footTop = 1000) {
  const sheet = document.createElement('section')
  const content = document.createElement('div')
  const foot = document.createElement('div')
  foot.setAttribute('data-sheet-foot', '')
  sheet.append(content, foot)
  const pt = () => parseFloat(sheet.style.fontSize) || 9
  content.getBoundingClientRect = () =>
    ({ bottom: (height * pt()) / 9 }) as DOMRect
  foot.getBoundingClientRect = () => ({ top: footTop }) as DOMRect
  return sheet
}

describe('fitSheet', () => {
  it('leaves a sheet that fits at full size', () => {
    const sheet = sheetWith(900)
    expect(fitSheet(sheet)).toBe(9)
    expect(sheet.style.fontSize).toBe('9pt')
  })

  it('shrinks the text until the content clears the footer', () => {
    const sheet = sheetWith(1100)
    const size = fitSheet(sheet)
    expect(size).toBe(8)
    expect((1100 * size) / 9).toBeLessThanOrEqual(996)
  })

  it('stops at the smallest size', () => {
    expect(fitSheet(sheetWith(5000))).toBe(5.5)
  })
})
