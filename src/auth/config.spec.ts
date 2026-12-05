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

vi.mock('./staffAccess', () => ({
  getEntitledStaff: vi.fn(),
}))

import { getEntitledStaff } from './staffAccess'

/** A record getEntitledStaff returns for someone who may use the portal. */
function entitled(role = 'teacher'): unknown {
  return { id: 'staff-2', email: 'staff@school.com', role }
}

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

// Who counts as entitled (employed today: not a leaver, not away, not before
// their first day) is getEntitledStaff's rule, tested against the database in
// src/db/staff.int.spec.ts. These tests check the callbacks apply it.
describe('signIn callback', () => {
  beforeEach(async () => {
    await import('./config')
  })

  it('returns false when user has no email', async () => {
    const result = await capturedConfig.callbacks.signIn({ user: {} })
    expect(result).toBe(false)
    expect(getEntitledStaff).not.toHaveBeenCalled()
  })

  it('lets in someone entitled to use the portal today', async () => {
    vi.mocked(getEntitledStaff).mockResolvedValue(entitled() as never)
    const result = await capturedConfig.callbacks.signIn({
      user: { email: 'teacher@school.com' },
    })
    expect(result).toBe(true)
    expect(getEntitledStaff).toHaveBeenCalledWith({
      email: 'teacher@school.com',
    })
  })

  it('refuses anyone else: unknown, a leaver, away or not started yet', async () => {
    vi.mocked(getEntitledStaff).mockResolvedValue(null)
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
    vi.mocked(getEntitledStaff).mockResolvedValue(entitled('admin') as never)
    const result = await capturedConfig.callbacks.jwt({
      token: {},
      user: { email: 'admin@school.com' },
    })
    expect(getEntitledStaff).toHaveBeenCalledWith({ email: 'admin@school.com' })
    expect(result.role).toBe('admin')
    expect(result.staffId).toBe('staff-2')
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
    expect(getEntitledStaff).not.toHaveBeenCalled()
  })

  it('returns a token without a staff id unchanged', async () => {
    const token = { email: 'nobody@school.com' }
    const result = await capturedConfig.callbacks.jwt({ token })
    expect(result).toEqual(token)
    expect(getEntitledStaff).not.toHaveBeenCalled()
  })

  it('rechecks entitlement once the interval has passed and picks up a role change', async () => {
    const { STAFF_RECHECK_MS } = await import('./config')
    vi.mocked(getEntitledStaff).mockResolvedValue(entitled('admin') as never)
    const before = Date.now()
    const result = await capturedConfig.callbacks.jwt({
      token: {
        role: 'teacher',
        staffId: 'staff-2',
        staffCheckedAt: before - STAFF_RECHECK_MS - 1,
      },
    })
    expect(getEntitledStaff).toHaveBeenCalledWith({ id: 'staff-2' })
    expect(result.role).toBe('admin')
    expect(result.staffCheckedAt).toBeGreaterThanOrEqual(before)
  })

  it('rechecks a token from before the recheck was added', async () => {
    vi.mocked(getEntitledStaff).mockResolvedValue(entitled() as never)
    await capturedConfig.callbacks.jwt({
      token: { role: 'teacher', staffId: 'staff-2' },
    })
    expect(getEntitledStaff).toHaveBeenCalledWith({ id: 'staff-2' })
  })

  it('ends the session of someone no longer entitled, or whose record is gone', async () => {
    vi.mocked(getEntitledStaff).mockResolvedValue(null)
    const result = await capturedConfig.callbacks.jwt({
      token: { role: 'teacher', staffId: 'staff-2', staffCheckedAt: 0 },
    })
    expect(result).toBeNull()
  })

  it('keeps the session, unchanged, when the recheck lookup fails', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {})
    vi.mocked(getEntitledStaff).mockRejectedValue(
      new Error('connection refused'),
    )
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
    vi.mocked(getEntitledStaff)
      .mockRejectedValueOnce(new Error('timeout'))
      .mockResolvedValueOnce(null)
    const token = { role: 'teacher', staffId: 'staff-2', staffCheckedAt: 0 }

    const first = await capturedConfig.callbacks.jwt({ token })
    const second = await capturedConfig.callbacks.jwt({ token: first })

    expect(first).not.toBeNull()
    expect(second).toBeNull()
    vi.mocked(console.error).mockRestore()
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
