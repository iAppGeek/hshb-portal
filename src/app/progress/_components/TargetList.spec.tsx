import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { setTargetStatusAction } from '../actions'

import TargetList from './TargetList'

const refresh = vi.fn()
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh }) }))
vi.mock('../actions', () => ({ setTargetStatusAction: vi.fn() }))

const TARGETS = [{ id: 't1', body: 'Speak up', set_on: '2026-10-03' }]

beforeEach(() => {
  vi.clearAllMocks()
})

describe('TargetList', () => {
  it('closes a target as achieved', async () => {
    vi.mocked(setTargetStatusAction).mockResolvedValue({ data: {} as never })
    render(<TargetList targets={TARGETS} canRecord />)
    expect(screen.getByText('Set 3 Oct')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Achieved' }))
    await waitFor(() => expect(refresh).toHaveBeenCalled())
    expect(setTargetStatusAction).toHaveBeenCalledWith('t1', 'achieved')
  })

  it('shows an error, and no buttons without recording rights', async () => {
    vi.mocked(setTargetStatusAction).mockResolvedValue({ error: 'No' })
    const { rerender } = render(<TargetList targets={TARGETS} canRecord />)
    fireEvent.click(screen.getByRole('button', { name: 'Dropped' }))
    expect(await screen.findByText('No')).toBeTruthy()
    rerender(<TargetList targets={TARGETS} canRecord={false} />)
    expect(screen.queryByRole('button', { name: 'Dropped' })).toBeNull()
  })

  it('says when there are none', () => {
    render(<TargetList targets={[]} canRecord />)
    expect(screen.getByText('No open targets.')).toBeTruthy()
  })
})
