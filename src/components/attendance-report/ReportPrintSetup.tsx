// Each sheet is exactly one A4 page, so the page itself has no margin, and
// the portal's layout (sidebar, padding, grey background) is printed away.
const PRINT_SETUP = `
@page { size: A4 portrait; margin: 0; }
@media print {
  html, body { background: #fff !important; }
  body > div { display: block !important; min-height: 0 !important; background: #fff !important; }
  main { padding: 0 !important; overflow: visible !important; }
}`

/** Print set-up for a page of report sheets. */
export default function ReportPrintSetup(): React.ReactElement {
  return <style>{PRINT_SETUP}</style>
}
