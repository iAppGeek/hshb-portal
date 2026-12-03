'use client'

import { useEffect, useState } from 'react'

/** Every sheet starts at this size (pt) and shrinks in steps to fit. */
const BASE_PT = 9
const MIN_PT = 5.5
const STEP_PT = 0.25

/** Set on a sheet still too full at the smallest size. */
const OVERFLOW = 'data-overflow'

function overflows(sheet: HTMLElement): boolean {
  // The sheet is one A4 page and clips what doesn't fit, so anything below
  // its bottom padding (and so the footer), or past its sides, makes it
  // scroll.
  const tall = sheet.scrollHeight > sheet.clientHeight
  const wide =
    sheet.scrollWidth > sheet.clientWidth ||
    [...sheet.querySelectorAll('table')].some(
      (table) =>
        table.parentElement !== null &&
        table.scrollWidth > table.parentElement.clientWidth + 1,
    )
  return tall || wide
}

/**
 * Shrinks a sheet's text until its content fits above the footer and its
 * tables fit across, so each sheet prints as exactly one A4 page. A sheet
 * still too full at the smallest size is marked, and grows to show it all
 * (printing over more than one page) rather than cutting it off.
 */
export function fitSheet(sheet: HTMLElement): { size: number; fits: boolean } {
  sheet.removeAttribute(OVERFLOW)
  let size = BASE_PT
  sheet.style.fontSize = `${size}pt`
  while (size > MIN_PT && overflows(sheet)) {
    size -= STEP_PT
    sheet.style.fontSize = `${size}pt`
  }
  const fits = !overflows(sheet)
  if (!fits) sheet.setAttribute(OVERFLOW, '')
  return { size, fits }
}

/**
 * Fits every report sheet once painted, once fonts arrive and before
 * printing, and warns about any sheet too full for one page.
 */
export default function FitSheets(): React.ReactElement | null {
  const [tooFull, setTooFull] = useState<string[]>([])

  useEffect(() => {
    const fitAll = () => {
      const sheets = [
        ...document.querySelectorAll<HTMLElement>('[data-report-sheet]'),
      ]
      setTooFull(
        sheets
          .filter((sheet) => !fitSheet(sheet).fits)
          .map((sheet) => sheet.getAttribute('aria-label') ?? 'A page'),
      )
    }
    const frame = requestAnimationFrame(fitAll)
    let active = true
    void document.fonts?.ready.then(() => {
      if (active) fitAll()
    })
    window.addEventListener('beforeprint', fitAll)
    return () => {
      active = false
      cancelAnimationFrame(frame)
      window.removeEventListener('beforeprint', fitAll)
    }
  }, [])

  if (tooFull.length === 0) return null
  return (
    <div
      role="alert"
      className="mb-4 rounded-lg bg-amber-50 px-4 py-3 text-sm text-amber-900 ring-1 ring-amber-200 print:hidden"
    >
      <strong className="font-semibold">
        {tooFull.length === 1
          ? '1 page is too full for one A4 sheet'
          : `${tooFull.length} pages are too full for one A4 sheet`}
        :
      </strong>{' '}
      {tooFull.join(', ')}. Even at the smallest text size they don’t fit, so
      each prints over more than one page. Choose a shorter period to fit them.
    </div>
  )
}
