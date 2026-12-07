import 'server-only'

import { getProgressClass, type FeedEntry, type ProgressClass } from '@/db'
import { isEditableEntity } from '@/lib/progress'
import { canEditEntry, type ProgressActor } from '@/lib/progressAccess'

import type { TimelineEntry } from './Timeline'

/**
 * Marks each feed entry with whether this viewer may change it. That
 * depends on the entry's own class (a timeline can show other classes), so
 * each class is read once. Homework and test marks are changed on their
 * marking sheet, never from the timeline.
 */
export async function withEditRights(
  entries: FeedEntry[],
  actor: ProgressActor,
  currentYearId: string,
  today: string,
  known: ProgressClass[] = [],
): Promise<TimelineEntry[]> {
  const classes = new Map<string, ProgressClass | null>(
    known.map((c) => [c.id, c]),
  )
  for (const id of new Set(entries.map((e) => e.class_id))) {
    if (!classes.has(id)) classes.set(id, await getProgressClass(id))
  }
  return entries.map((e) => {
    const cls = classes.get(e.class_id)
    return {
      ...e,
      can_edit:
        isEditableEntity(e.entity) &&
        !!cls &&
        canEditEntry(actor, e, cls, currentYearId, today),
    }
  })
}
