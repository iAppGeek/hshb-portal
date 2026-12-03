import { expect, type Page } from '@playwright/test'

export function plusDays(date: string, days: number): string {
  const [year, month, day] = date.split('-').map(Number)
  return new Date(Date.UTC(year, month - 1, day + days))
    .toISOString()
    .slice(0, 10)
}

/** The first date on or after `date` that falls on `weekday` (0 = Sunday). */
export function onOrAfter(date: string, weekday: number): string {
  const [year, month, day] = date.split('-').map(Number)
  const current = new Date(Date.UTC(year, month - 1, day)).getUTCDay()
  return plusDays(date, (weekday - current + 7) % 7)
}

/** Pages in a PDF Chromium printed: one `/Type /Page` object each. */
export function pdfPageCount(pdf: Buffer): number {
  return pdf.toString('latin1').match(/\/Type\s*\/Page\b(?!s)/g)?.length ?? 0
}

export type SheetFit = {
  label: string | null
  fontSize: string
  scrollHeight: number
  clientHeight: number
  scrollWidth: number
  clientWidth: number
  /** Marked by FitSheets as too full for one page, even at its smallest. */
  overflowing: boolean
  /** Tables wider than the space they sit in. */
  wideTables: number
}

/**
 * Each report sheet's size once FitSheets has shrunk its text to fit: it
 * fits again when the web fonts arrive, so this waits for those too.
 */
export async function measureSheets(page: Page): Promise<SheetFit[]> {
  const sheets = page.locator('[data-report-sheet]')
  await expect
    .poll(() =>
      sheets.evaluateAll((els) =>
        els.every((el) => (el as HTMLElement).style.fontSize !== ''),
      ),
    )
    .toBe(true)
  await page.evaluate(async () => {
    await document.fonts.ready
    await new Promise((resolve) =>
      requestAnimationFrame(() => requestAnimationFrame(resolve)),
    )
  })
  return sheets.evaluateAll((els) =>
    els.map((el) => ({
      label: el.getAttribute('aria-label'),
      fontSize: (el as HTMLElement).style.fontSize,
      scrollHeight: el.scrollHeight,
      clientHeight: el.clientHeight,
      scrollWidth: el.scrollWidth,
      clientWidth: el.clientWidth,
      overflowing: el.hasAttribute('data-overflow'),
      wideTables: [...el.querySelectorAll('table')].filter(
        (t) =>
          t.parentElement !== null &&
          t.scrollWidth > t.parentElement.clientWidth + 1,
      ).length,
    })),
  )
}

/**
 * A sheet's markup without its footer, whose page number and generated time
 * differ from one copy of the report to another, or the comments React puts
 * between server-rendered text (a page reached by a link has none).
 */
export async function sheetBody(
  page: Page,
  label: string,
): Promise<{ html: string; fontSize: string }> {
  return page
    .getByRole('region', { name: label, exact: true })
    .evaluate((el) => {
      const copy = el.cloneNode(true) as HTMLElement
      copy.querySelector('[data-sheet-foot]')?.remove()
      const comments = document.createTreeWalker(copy, NodeFilter.SHOW_COMMENT)
      const found: Node[] = []
      while (comments.nextNode()) found.push(comments.currentNode)
      for (const comment of found) comment.parentNode?.removeChild(comment)
      return {
        html: copy.innerHTML,
        fontSize: (el as HTMLElement).style.fontSize,
      }
    })
}
