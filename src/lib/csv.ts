// Builds CSV text for a download. Cells that a spreadsheet would read as a
// formula are made plain text first, so a note typed as =HYPERLINK(...) can't
// run when someone opens the file.

const FORMULA_START = /^[=+\-@\t\r]/
const NEEDS_QUOTES = /[",\r\n]/

function cell(value: string): string {
  const safe = FORMULA_START.test(value) ? `'${value}` : value
  return NEEDS_QUOTES.test(safe) ? `"${safe.replaceAll('"', '""')}"` : safe
}

/** Rows of cells as CSV text, one line per row, ending in a newline. */
export function toCsv(rows: string[][]): string {
  return rows.map((row) => row.map(cell).join(',') + '\r\n').join('')
}
