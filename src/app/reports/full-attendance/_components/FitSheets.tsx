'use client'

import { useEffect } from 'react'

/** Every sheet starts at this size (pt) and shrinks in steps to fit. */
const BASE_PT = 9
const MIN_PT = 5.5
const STEP_PT = 0.25
/** Space kept clear above the footer, in px. */
const FOOT_GAP = 4

function overflows(sheet: HTMLElement): boolean {
  const foot = sheet.querySelector<HTMLElement>('[data-sheet-foot]')
  const limit = (foot?.getBoundingClientRect().top ?? Infinity) - FOOT_GAP
  const bottom = Math.max(
    ...[...sheet.children]
      .filter((el) => el !== foot)
      .map((el) => el.getBoundingClientRect().bottom),
  )
  const wide = [...sheet.querySelectorAll('table')].some(
    (table) =>
      table.parentElement !== null &&
      table.scrollWidth > table.parentElement.clientWidth + 1,
  )
  return bottom > limit || wide
}

/**
 * Shrinks a sheet's text until its content fits above the footer and its
 * tables fit across, so each sheet prints as exactly one A4 page.
 */
export function fitSheet(sheet: HTMLElement): number {
  let size = BASE_PT
  sheet.style.fontSize = `${size}pt`
  while (size > MIN_PT && overflows(sheet)) {
    size -= STEP_PT
    sheet.style.fontSize = `${size}pt`
  }
  return size
}

/** Fits every report sheet on load, once fonts arrive, and before printing. */
export default function FitSheets(): null {
  useEffect(() => {
    const fitAll = () => {
      document
        .querySelectorAll<HTMLElement>('[data-report-sheet]')
        .forEach(fitSheet)
    }
    fitAll()
    let active = true
    void document.fonts?.ready.then(() => {
      if (active) fitAll()
    })
    window.addEventListener('beforeprint', fitAll)
    return () => {
      active = false
      window.removeEventListener('beforeprint', fitAll)
    }
  }, [])
  return null
}
