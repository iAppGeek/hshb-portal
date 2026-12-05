import 'server-only'

import { and, eq, inArray } from 'drizzle-orm'

import { NOTIFICATION_ROLES } from '@/lib/permissions'

import { toCamel, type Snake } from './casing'
import { db } from './client'
import {
  pushSubscriptions,
  staff,
  type NewPushSubscription,
  type PushSubscription,
} from './schema'
import { employedBetween } from './staff'

export type PushSubscriptionRow = PushSubscription

export type SavePushSubscriptionInput = Snake<NewPushSubscription>

/** Saves a browser's subscription, replacing any earlier one for the same endpoint. */
export async function savePushSubscription(
  input: SavePushSubscriptionInput,
): Promise<void> {
  const values = toCamel(input)
  await db
    .insert(pushSubscriptions)
    .values(values)
    .onConflictDoUpdate({
      target: pushSubscriptions.endpoint,
      set: {
        staffId: values.staffId,
        p256dh: values.p256dh,
        auth: values.auth,
      },
    })
}

export async function deletePushSubscription(endpoint: string): Promise<void> {
  await db
    .delete(pushSubscriptions)
    .where(eq(pushSubscriptions.endpoint, endpoint))
}

export async function pushSubscriptionExists(
  endpoint: string,
): Promise<boolean> {
  const rows = await db
    .select({ id: pushSubscriptions.id })
    .from(pushSubscriptions)
    .where(eq(pushSubscriptions.endpoint, endpoint))
  return rows.length > 0
}

/**
 * Subscriptions of the staff who get admin notifications and may use the
 * portal `today` (employed on it, as sign-in requires).
 */
export async function getAdminSubscriptions(
  today: string,
): Promise<PushSubscriptionRow[]> {
  return db
    .select({
      id: pushSubscriptions.id,
      staffId: pushSubscriptions.staffId,
      endpoint: pushSubscriptions.endpoint,
      p256dh: pushSubscriptions.p256dh,
      auth: pushSubscriptions.auth,
      createdAt: pushSubscriptions.createdAt,
    })
    .from(pushSubscriptions)
    .innerJoin(staff, eq(staff.id, pushSubscriptions.staffId))
    .where(
      and(
        inArray(staff.role, NOTIFICATION_ROLES),
        employedBetween(today, today),
      ),
    )
}
