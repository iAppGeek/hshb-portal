'use client'

import type { ReactElement } from 'react'

import { formStyles } from '@/components/form'

type Option = { value: string; label: string }

type Props = {
  value: string
  onChange: (value: string) => void
  label: string
  placeholderOption: string
  options: Option[]
}

/** One dropdown column filter in a `FunctionalGrid` toolbar. Empty value means "no filter". */
export default function FacetSelect({
  value,
  onChange,
  label,
  placeholderOption,
  options,
}: Props): ReactElement {
  return (
    <select
      aria-label={label}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      className={formStyles.selectBase}
    >
      <option value="">{placeholderOption}</option>
      {options.map((option) => (
        <option key={option.value} value={option.value}>
          {option.label}
        </option>
      ))}
    </select>
  )
}
