import { describe, expect, it } from 'vitest'
import { render, screen } from '@testing-library/react'

import ReportError from './ReportError'

describe('ReportError', () => {
  it('announces the title and the reason', () => {
    render(<ReportError title="Not loaded">Try again later.</ReportError>)
    const alert = screen.getByRole('alert')
    expect(alert.textContent).toBe('Not loadedTry again later.')
  })
})
