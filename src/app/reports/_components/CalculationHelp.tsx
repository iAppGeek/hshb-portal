import type { ReactElement, ReactNode } from 'react'
import { QuestionMarkCircleIcon } from '@heroicons/react/20/solid'

import InfoPopover from '@/components/InfoPopover'

/**
 * A question-mark button beside a card's title that explains how the card's
 * percentage is worked out. Opens on hover with a mouse and on tap with touch.
 */
export default function CalculationHelp({
  label,
  children,
}: {
  /** Names the button, such as "How attendance % is worked out". */
  label: string
  children: ReactNode
}): ReactElement {
  return (
    <InfoPopover
      aria-label={label}
      className="inline-flex shrink-0 text-gray-400 hover:text-gray-600 print:hidden"
      content={<div className="space-y-1.5 font-normal">{children}</div>}
    >
      <QuestionMarkCircleIcon className="h-4 w-4" aria-hidden="true" />
    </InfoPopover>
  )
}
