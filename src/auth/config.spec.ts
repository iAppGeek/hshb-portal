import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'

let capturedConfig: any

vi.mock('next-auth', () => ({
  default: vi.fn((config) => {
    capturedConfig = config
    return {
      handlers: { GET: vi.fn(), POST: vi.fn() },
      auth: vi.fn(),
      signIn: vi.fn(),
      signOut: vi.fn(),
    }
  }),
}))

vi.mock('next-auth/providers/microsoft-entra-id', () => ({
  default: vi.fn(() => ({ id: 'microsoft-entra-id' })),
}))

vi.mock('next-auth/providers/credentials', () => ({
  default: vi.fn(() => ({ id: 'test-credentials' })),
}))

vi.mock('@/db', () => ({
  getStaffByEmail: vi.fn(),
  getStaffById: vi.fn(),
}))

import { getStaffByEmail, getStaffById } from '@/db'

beforeEach(() => {
  vi.clearAllMocks()
})

describe('NextAuth config', () => {
  it('is initialised with the microsoft-entra-id provider', async () => {
    await import('./config')
    expect(capturedConfig.providers).toHaveLength(1)
    expect(capturedConfig.providers[0].id).toBe('microsoft-entra-id')
  })

  it('sets the sign-in page to /login', async () => {
    await import('./config')
    expect(capturedConfig.pages.signIn).toBe('/login')
  })
})

describe('signIn callback', () => {
  beforeEach(async () => {
    await import('./config')
  })

  it('returns false when user has no email', async () => {
    const result = await capturedConfig.callbacks.signIn({ user: {} })
    expect(result).toBe(false)
  })

  it('returns true when user email exists in staff table', async () => {
    vi.mocked(getStaffByEmail).mockResolvedValue({
      id: 'staff-1',
      role: 'teacher',
      left_on: null,
    } as any)
    const result = await capturedConfig.callbacks.signIn({
      user: { email: 'teacher@school.com' },
    })
    expect(result).toBe(true)
  })

  it('returns false for a leaver', async () => {
    vi.mocked(getStaffByEmail).mockResolvedValue({
      id: 'staff-1',
      role: 'teacher',
      left_on: '2026-11-01',
    } as any)
    const result = await capturedConfig.callbacks.signIn({
      user: { email: 'teacher@school.com' },
    })
    expect(result).toBe(false)
  })

  it('lets someone serving notice sign in until their last day', async () => {
    vi.mocked(getStaffByEmail).mockResolvedValue({
      id: 'staff-1',
      role: 'teacher',
      left_on: '2999-07-20',
    } as any)
    const result = await capturedConfig.callbacks.signIn({
      user: { email: 'teacher@school.com' },
    })
    expect(result).toBe(true)
  })

  it('returns false when user email is not in staff table', async () => {
    vi.mocked(getStaffByEmail).mockResolvedValue(null)
    const result = await capturedConfig.callbacks.signIn({
      user: { email: 'unknown@gmail.com' },
    })
    expect(result).toBe(false)
  })
})

describe('jwt callback', () => {
  beforeEach(async () => {
    await import('./config')
  })

  it('attaches role and staffId to token on first sign-in', async () => {
    vi.mocked(getStaffByEmail).mockResolvedValue({
      id: 'staff-1',
      role: 'admin',
    } as any)
    const result = await capturedConfig.callbacks.jwt({
      token: {},
      user: { email: 'admin@school.com' },
    })
    expect(result.role).toBe('admin')
    expect(result.staffId).toBe('staff-1')
    expect(result.staffCheckedAt).toEqual(expect.any(Number))
  })

  it('returns the token unchanged within the recheck interval', async () => {
    const token = {
      role: 'teacher',
      staffId: 'staff-2',
      staffCheckedAt: Date.now() - 1000,
    }
    const result = await capturedConfig.callbacks.jwt({ token })
    expect(result).toEqual(token)
    expect(getStaffById).not.toHaveBeenCalled()
  })

  it('returns a token without a staff id unchanged', async () => {
    const token = { email: 'nobody@school.com' }
    const result = await capturedConfig.callbacks.jwt({ token })
    expect(result).toEqual(token)
    expect(getStaffById).not.toHaveBeenCalled()
  })

  it('rereads the staff record once the interval has passed and picks up a role change', async () => {
    const { STAFF_RECHECK_MS } = await import('./config')
    vi.mocked(getStaffById).mockResolvedValue({
      id: 'staff-2',
      role: 'admin',
      left_on: null,
    } as any)
    const before = Date.now()
    const result = await capturedConfig.callbacks.jwt({
      token: {
        role: 'teacher',
        staffId: 'staff-2',
        staffCheckedAt: before - STAFF_RECHECK_MS - 1,
      },
    })
    expect(getStaffById).toHaveBeenCalledWith('staff-2')
    expect(result.role).toBe('admin')
    expect(result.staffCheckedAt).toBeGreaterThanOrEqual(before)
  })

  it('rereads a token from before the recheck was added', async () => {
    vi.mocked(getStaffById).mockResolvedValue({
      id: 'staff-2',
      role: 'teacher',
      left_on: null,
    } as any)
    await capturedConfig.callbacks.jwt({
      token: { role: 'teacher', staffId: 'staff-2' },
    })
    expect(getStaffById).toHaveBeenCalledWith('staff-2')
  })

  it('ends the session of a leaver', async () => {
    vi.mocked(getStaffById).mockResolvedValue({
      id: 'staff-2',
      role: 'teacher',
      left_on: '2026-11-01',
    } as any)
    const result = await capturedConfig.callbacks.jwt({
      token: { role: 'teacher', staffId: 'staff-2', staffCheckedAt: 0 },
    })
    expect(result).toBeNull()
  })

  it('keeps the session of someone with a leaving date still to come', async () => {
    vi.mocked(getStaffById).mockResolvedValue({
      id: 'staff-2',
      role: 'teacher',
      left_on: '2999-07-20',
    } as any)
    const result = await capturedConfig.callbacks.jwt({
      token: { role: 'teacher', staffId: 'staff-2', staffCheckedAt: 0 },
    })
    expect(result).toMatchObject({ staffId: 'staff-2', role: 'teacher' })
  })

  it('keeps the session, unchanged, when the recheck lookup fails', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {})
    vi.mocked(getStaffById).mockRejectedValue(new Error('connection refused'))
    const token = { role: 'teacher', staffId: 'staff-2', staffCheckedAt: 0 }

    const result = await capturedConfig.callbacks.jwt({ token: { ...token } })

    expect(result).toEqual(token)
    expect(error).toHaveBeenCalledWith(
      '[auth.staff-recheck]',
      expect.objectContaining({ message: 'connection refused' }),
    )
    error.mockRestore()
  })

  it('retries the recheck on the next request after a failed lookup', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    vi.mocked(getStaffById)
      .mockRejectedValueOnce(new Error('timeout'))
      .mockResolvedValueOnce({
        id: 'staff-2',
        role: 'teacher',
        left_on: '2026-11-01',
      } as any)
    const token = { role: 'teacher', staffId: 'staff-2', staffCheckedAt: 0 }

    const first = await capturedConfig.callbacks.jwt({ token })
    const second = await capturedConfig.callbacks.jwt({ token: first })

    expect(first).not.toBeNull()
    expect(second).toBeNull()
    vi.mocked(console.error).mockRestore()
  })

  it('ends the session when the staff record is gone', async () => {
    vi.mocked(getStaffById).mockResolvedValue(null)
    const result = await capturedConfig.callbacks.jwt({
      token: { role: 'teacher', staffId: 'staff-2', staffCheckedAt: 0 },
    })
    expect(result).toBeNull()
  })
})

describe('session callback', () => {
  beforeEach(async () => {
    await import('./config')
  })

  it('adds role and staffId from token to session user', async () => {
    const session = { user: { name: 'Jane' } }
    const token = { role: 'headteacher', staffId: 'staff-3' }
    const result = await capturedConfig.callbacks.session({ session, token })
    expect(result.user.role).toBe('headteacher')
    expect(result.user.staffId).toBe('staff-3')
  })
})

describe('E2E_TEST provider guard', () => {
  // Each test resets modules so config.ts re-runs its top-level provider setup
  beforeEach(() => {
    vi.resetModules()
    vi.clearAllMocks()
  })

  afterEach(() => {
    vi.unstubAllEnvs()
  })

  it('only includes MicrosoftEntraID when E2E_TEST is unset (production)', async () => {
    delete process.env.E2E_TEST
    await import('./config')
    expect(capturedConfig.providers).toHaveLength(1)
    expect(capturedConfig.providers[0].id).toBe('microsoft-entra-id')
  })

  it('adds CredentialsProvider as second provider when E2E_TEST is "true"', async () => {
    vi.stubEnv('E2E_TEST', 'true')
    vi.stubEnv('E2E_TEST_SECRET', 'test-secret')
    await import('./config')
    expect(capturedConfig.providers).toHaveLength(2)
    expect(capturedConfig.providers[1].id).toBe('test-credentials')
  })
})
