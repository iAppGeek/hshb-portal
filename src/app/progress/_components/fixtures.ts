import type { TimelineEntry } from './Timeline'

/** A timeline entry for the specs, with whatever differs given. */
export function timelineEntry(
  overrides: Partial<TimelineEntry> = {},
): TimelineEntry {
  return {
    entity: 'behaviour_point',
    id: 'p1',
    student_id: 's1',
    student_first_name: 'Eleni',
    student_last_name: 'P',
    class_id: 'c1',
    class_name: 'Alpha',
    date: '2026-12-05',
    title: 'Kindness',
    ref_id: 'cat1',
    value: 1,
    max_value: null,
    scale: null,
    status: null,
    detail: 'Shared',
    created_by: 'me',
    created_by_name: 'Tom Teacher',
    created_at: '2026-12-05T10:00:00.000Z',
    updated_by: null,
    updated_by_name: null,
    updated_at: '2026-12-05T10:00:00.000Z',
    can_edit: true,
    ...overrides,
  }
}
