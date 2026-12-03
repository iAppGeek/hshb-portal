import { afterEach, describe, expect, it } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'

import FitSheets, { fitSheet } from './FitSheets'

/**
 * A one-page sheet 800px wide and 1000px tall whose content is `height` px
 * tall (and `width` px wide) at 9pt, shrinking with the text.
 */
function sheetWith(height: number, label = 'Year 3', width = 700) {
  const sheet = document.createElement('section')
  sheet.setAttribute('data-report-sheet', '')
  sheet.setAttribute('aria-label', label)
  const pt = () => parseFloat(sheet.style.fontSize) || 9
  Object.defineProperty(sheet, 'clientHeight', { get: () => 1000 })
  Object.defineProperty(sheet, 'scrollHeight', {
    // A sheet marked too full grows to its content.
    get: () => Math.max(1000, Math.ceil((height * pt()) / 9)),
  })
  Object.defineProperty(sheet, 'clientWidth', { get: () => 800 })
  Object.defineProperty(sheet, 'scrollWidth', {
    get: () => Math.max(800, Math.ceil((width * pt()) / 9)),
  })
  return sheet
}

afterEach(() => {
  cleanup()
  document.body.innerHTML = ''
})

describe('fitSheet', () => {
  it('leaves a sheet that fits at full size', () => {
    const sheet = sheetWith(900)
    expect(fitSheet(sheet)).toEqual({ size: 9, fits: true })
    expect(sheet.style.fontSize).toBe('9pt')
    expect(sheet.hasAttribute('data-overflow')).toBe(false)
  })

  it('shrinks the text until the content fits on the page', () => {
    const sheet = sheetWith(1100)
    const { size, fits } = fitSheet(sheet)
    expect(size).toBe(8)
    expect(fits).toBe(true)
    expect((1100 * size) / 9).toBeLessThanOrEqual(1000)
  })

  it('shrinks the text until the content fits across the page', () => {
    const sheet = sheetWith(900, 'Year 3', 1000)
    expect(fitSheet(sheet)).toEqual({ size: 7, fits: true })
  })

  it('marks a sheet still too full at the smallest size', () => {
    const sheet = sheetWith(5000)
    expect(fitSheet(sheet)).toEqual({ size: 5.5, fits: false })
    expect(sheet.hasAttribute('data-overflow')).toBe(true)
  })

  it('measures a marked sheet afresh', () => {
    const sheet = sheetWith(900)
    sheet.setAttribute('data-overflow', '')
    expect(fitSheet(sheet).fits).toBe(true)
    expect(sheet.hasAttribute('data-overflow')).toBe(false)
  })
})

describe('FitSheets', () => {
  it('warns about the pages too full for one sheet', async () => {
    document.body.append(
      sheetWith(900, 'Whole school'),
      sheetWith(5000, 'Year 3'),
      sheetWith(6000, 'Year 4'),
    )
    render(<FitSheets />)
    const alert = await screen.findByRole('alert')
    expect(alert.textContent).toContain(
      '2 pages are too full for one A4 sheet: Year 3, Year 4.',
    )
  })

  it('says nothing when every page fits', async () => {
    document.body.append(sheetWith(900, 'Whole school'))
    render(<FitSheets />)
    await new Promise((resolve) => requestAnimationFrame(resolve))
    expect(screen.queryByRole('alert')).toBeNull()
  })
})
