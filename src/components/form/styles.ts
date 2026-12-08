export const label = 'block text-sm font-medium text-gray-700'
/** `input` without the top margin, for inputs wrapped with an adornment. */
export const inputBase =
  'block w-full rounded-lg border border-gray-300 px-3 py-2 text-sm text-gray-900 shadow-sm placeholder:text-gray-400 focus:border-blue-500 focus:ring-1 focus:ring-blue-500 focus:outline-none'
export const input = `mt-1 ${inputBase}`
/**
 * A `<select>` without width or margin. `@tailwindcss/forms` draws the chevron
 * in the right padding, so keep `pr-10`: a symmetric `px-*` puts the text
 * under the arrow.
 */
export const selectBase =
  'block rounded-lg border border-gray-300 bg-white py-2 pr-10 pl-3 text-sm text-gray-900 shadow-sm focus:border-blue-500 focus:ring-1 focus:ring-blue-500 focus:outline-none disabled:opacity-60'
/** A full-width form `<select>`, spaced like `input` below its label. */
export const select = `mt-1 w-full ${selectBase}`
/** A small `<select>` for use inside a list row. */
export const selectCompact =
  'block rounded-lg border border-gray-300 bg-white py-1 pr-9 pl-2 text-sm text-gray-900 shadow-sm focus:border-blue-500 focus:ring-1 focus:ring-blue-500 focus:outline-none disabled:opacity-60'
export const inputInvalid =
  'border-red-400 focus:border-red-500 focus:ring-red-500'
export const inputReadOnly = 'bg-gray-50 text-gray-500'
export const hint = 'mt-1 text-xs text-gray-400'
export const errorText = 'mt-1 text-sm text-red-600'
export const requiredMark = 'ml-0.5 text-red-500'
