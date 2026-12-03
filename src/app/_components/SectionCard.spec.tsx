import { describe, it, expect } from 'vitest'
import { render, screen } from '@testing-library/react'

import SectionCard from './SectionCard'

describe('SectionCard', () => {
  it('renders the title', () => {
    render(<SectionCard title="Monday">content</SectionCard>)
    expect(screen.getByRole('heading', { name: 'Monday' })).toBeTruthy()
  })

  it('renders children', () => {
    render(
      <SectionCard title="Section">
        <p>Inner content</p>
      </SectionCard>,
    )
    expect(screen.getByText('Inner content')).toBeTruthy()
  })

  it('renders help beside the title', () => {
    render(
      <SectionCard title="Section" help={<button>How it works</button>}>
        content
      </SectionCard>,
    )
    const heading = screen.getByRole('heading', { name: 'Section' })
    expect(
      heading.parentElement!.contains(
        screen.getByRole('button', { name: 'How it works' }),
      ),
    ).toBe(true)
  })
})
