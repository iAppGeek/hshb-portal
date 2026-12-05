import 'server-only'

import { redirect } from 'next/navigation'

import { canAccessPath } from '@/lib/routes'
import type { StaffRole } from '@/types/next-auth'

import { auth } from './index'

export type Actor = {
  staffId: string
  role: StaffRole
  name: string | null
  email: string
}

/**
 * The actor behind the current request, or null when there is no usable
 * session. Server actions use this because they return an error to the form
 * rather than navigating away.
 *
 * With `verifyStaff`, the staff record is read again through the same check
 * as sign-in (getEntitledStaff): null unless they may use the portal today,
 * and the role is the record's, not the session's. The session only rechecks
 * every few minutes, so writes ask for this: a leaver whose session is still
 * open records nothing, and a changed role applies to the next write.
 */
export async function getActor(
  opts: { verifyStaff?: boolean } = {},
): Promise<Actor | null> {
  const session = await auth()
  const user = session?.user
  if (!user?.staffId) return null
  let role = user.role
  if (opts.verifyStaff) {
    // Loaded here so pages, which never verify, don't pull in the database.
    const { getEntitledStaff } = await import('./staffAccess')
    const staff = await getEntitledStaff({ id: user.staffId })
    if (!staff) return null
    role = staff.role as StaffRole
  }
  return {
    staffId: user.staffId,
    role,
    name: user.name ?? null,
    email: user.email ?? '',
  }
}

/** Redirects to /login when there is no session or the session has no staffId. */
export async function requireSession(): Promise<Actor> {
  const actor = await getActor()
  if (!actor) redirect('/login')
  return actor
}

/** requireSession, then redirect('/dashboard') if `check(role)` is false. */
export async function requireRole(
  check: (role: StaffRole) => boolean,
): Promise<Actor> {
  const actor = await requireSession()
  if (!check(actor.role)) redirect('/dashboard')
  return actor
}

/** requireRole, gated by the route's own permission from `src/lib/routes.ts`. */
export async function requireRouteAccess(pathname: string): Promise<Actor> {
  return requireRole((role) => canAccessPath(pathname, role))
}
