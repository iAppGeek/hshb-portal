import NextAuth from 'next-auth'
import type { Provider } from '@auth/core/providers'
import Credentials from 'next-auth/providers/credentials'
import MicrosoftEntraID from 'next-auth/providers/microsoft-entra-id'

import { env } from '@/env.server'
import { logError } from '@/lib/log'
import { StaffRole } from '@/types/next-auth'

import { getEntitledStaff } from './staffAccess'

/**
 * How often a session re-reads its staff record. Someone no longer entitled
 * (see getEntitledStaff) is signed out at the next check; a changed role
 * takes effect then. Writes don't wait for it: runAction checks every time.
 */
export const STAFF_RECHECK_MS = 5 * 60 * 1000

const providers: Provider[] = [
  MicrosoftEntraID({
    clientId: env.AZURE_AD_CLIENT_ID,
    clientSecret: env.AZURE_AD_CLIENT_SECRET,
    issuer: `https://login.microsoftonline.com/${env.AZURE_AD_TENANT_ID}/v2.0`,
  }),
]

if (env.E2E_TEST && env.NODE_ENV !== 'production') {
  providers.push(
    Credentials({
      id: 'test-credentials',
      credentials: { email: {}, password: {} },
      async authorize(credentials) {
        if (credentials?.password !== env.E2E_TEST_SECRET) return null
        const staff = await getEntitledStaff({
          email: credentials.email as string,
        })
        if (!staff) return null
        return {
          id: staff.id,
          email: staff.email,
          name: `${staff.first_name} ${staff.last_name}`,
        }
      },
    }),
  )
}

export const { handlers, auth, signIn, signOut } = NextAuth({
  providers,
  callbacks: {
    async signIn({ user }) {
      if (!user.email) return false
      return (await getEntitledStaff({ email: user.email })) !== null
    },
    async jwt({ token, user }) {
      // user is only present on first sign-in
      if (user?.email) {
        const staff = await getEntitledStaff({ email: user.email })
        if (staff) {
          token.role = staff.role as StaffRole
          token.staffId = staff.id
          token.staffCheckedAt = Date.now()
        }
        return token
      }

      const { staffId, staffCheckedAt } = token
      if (typeof staffId !== 'string') return token
      const checkedAt = typeof staffCheckedAt === 'number' ? staffCheckedAt : 0
      if (Date.now() - checkedAt < STAFF_RECHECK_MS) return token

      let staff: Awaited<ReturnType<typeof getEntitledStaff>>
      try {
        staff = await getEntitledStaff({ id: staffId })
      } catch (err) {
        // A failed lookup (the database briefly unreachable) must not sign
        // anyone out: Auth.js clears the cookie when this callback throws.
        // Keep the token as it is and check again on the next request.
        logError('auth.staff-recheck', err)
        return token
      }
      // Returning null ends the session: the record is gone, or no employment
      // period covers today (left, or away until a return date).
      if (!staff) return null
      token.role = staff.role as StaffRole
      token.staffCheckedAt = Date.now()
      return token
    },
    async session({ session, token }) {
      if (session.user) {
        session.user.role = token.role as StaffRole // TODO fix the types here
        session.user.staffId = token.staffId as string
      }
      return session
    },
  },
  pages: {
    signIn: '/login',
    error: '/login',
  },
})
