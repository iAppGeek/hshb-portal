'use client'

/** Opens the print dialog, where "Save as PDF" downloads the report. */
export default function SavePdfButton() {
  return (
    <button
      type="button"
      onClick={() => window.print()}
      className="shrink-0 rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white shadow-sm transition hover:bg-blue-700"
    >
      Download PDF
    </button>
  )
}
