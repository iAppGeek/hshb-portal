import { DefaultSession } from 'next-auth'

export type StaffRole = 'teacher' | 'admin' | 'headteacher' | 'secretary'

declare module 'next-auth' {
  interface Session {
    user: {
      role: StaffRole
      staffId: string
    } & DefaultSession['user']
  }
}

declare module 'next-auth/jwt' {
  interface JWT {
    role?: StaffRole
    staffId?: string
    /** When the staff record was last read, in ms since the epoch. */
    staffCheckedAt?: number
  }
}
