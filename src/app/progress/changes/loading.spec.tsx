import { render } from '@testing-library/react'
import { describe, expect, it } from 'vitest'

import ProgressChangesLoading from './loading'

describe('ProgressChangesLoading', () => {
  it('renders a pulsing placeholder', () => {
    const { container } = render(<ProgressChangesLoading />)
    expect(container.querySelector('.animate-pulse')).toBeTruthy()
    expect(container.querySelectorAll('.h-16')).toHaveLength(6)
  })
})
