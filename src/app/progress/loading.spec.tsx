import { render } from '@testing-library/react'
import { describe, expect, it } from 'vitest'

import ProgressLoading from './loading'

describe('ProgressLoading', () => {
  it('renders a pulsing placeholder list', () => {
    const { container } = render(<ProgressLoading />)
    expect(container.querySelector('.animate-pulse')).toBeTruthy()
    expect(container.querySelectorAll('.h-16')).toHaveLength(6)
  })
})
