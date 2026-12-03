import { describe, expect, it } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'

import CalculationHelp from './CalculationHelp'

describe('CalculationHelp', () => {
  it('is a named button that shows the explanation when tapped', () => {
    render(
      <CalculationHelp label="How attendance % is worked out">
        <p>Attended ÷ possible.</p>
      </CalculationHelp>,
    )
    expect(screen.queryByRole('tooltip')).toBeNull()
    fireEvent.click(
      screen.getByRole('button', { name: 'How attendance % is worked out' }),
    )
    expect(screen.getByRole('tooltip').textContent).toBe('Attended ÷ possible.')
  })
})
