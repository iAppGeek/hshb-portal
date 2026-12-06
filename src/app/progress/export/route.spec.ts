import { beforeEach, describe, expect, it, vi } from 'vitest'

import { getActor, type Actor } from '@/auth/require'
import { getCurrentAcademicYear, getProgressFeed, type FeedEntry } from '@/db'

import { resolveSchoolFeed } from '../schoolFeed'

import { GET } from './route'

vi.mock('@/auth/require', () => ({ getActor: vi.fn() }))
vi.mock('@/db', () => ({
  getCurrentAcademicYear: vi.fn(),
  getProgressFeed: vi.fn(),
}))
vi.mock('../schoolFeed', () => ({ resolveSchoolFeed: vi.fn() }))

function as(role: Actor['role'] | null): void {
  vi.mocked(getActor).mockResolvedValue(
    role ? { staffId: 'me', role, name: null, email: '' } : null,
  )
}

const ENTRY: FeedEntry = {
  entity: 'student_note',
  id: 'n1',
  student_id: 's1',
  student_first_name: 'Eleni',
  student_last_name: 'P',
  class_id: 'c1',
  class_name: 'Alpha',
  date: '2026-12-05',
  title: 'concern',
  ref_id: null,
  value: null,
  max_value: null,
  scale: null,
  status: null,
  detail: '=HYPERLINK("x"), then more',
  created_by: 'me',
  created_by_name: 'Tom Teacher',
  created_at: '2026-12-05T10:00:00.000Z',
  updated_by: null,
  updated_by_name: null,
  updated_at: '2026-12-05T10:00:00.000Z',
}

beforeEach(() => {
  vi.clearAllMocks()
  vi.mocked(getCurrentAcademicYear).mockResolvedValue({ id: 'y1' } as never)
  vi.mocked(resolveSchoolFeed).mockResolvedValue({
    from: '2026-09-01',
    to: '2026-12-06',
    filter: { classIds: ['c1'] },
  } as never)
  vi.mocked(getProgressFeed).mockResolvedValue([ENTRY])
})

describe('GET /progress/export', () => {
  it('refuses a request with no session', async () => {
    as(null)
    const res = await GET(new Request('http://x/progress/export'))
    expect(res.status).toBe(401)
    expect(getProgressFeed).not.toHaveBeenCalled()
  })

  it.each(['teacher', 'secretary'] as const)('refuses a %s', async (role) => {
    as(role)
    const res = await GET(new Request('http://x/progress/export'))
    expect(res.status).toBe(403)
    expect(getProgressFeed).not.toHaveBeenCalled()
  })

  it('sends the filtered feed as a CSV file for a headteacher', async () => {
    as('headteacher')
    const res = await GET(
      new Request('http://x/progress/export?class=c1&type=student_note'),
    )
    expect(res.status).toBe(200)
    expect(res.headers.get('Content-Type')).toBe('text/csv; charset=utf-8')
    expect(res.headers.get('Content-Disposition')).toBe(
      'attachment; filename="progress-activity-2026-09-01-to-2026-12-06.csv"',
    )
    expect(resolveSchoolFeed).toHaveBeenCalledWith(
      { class: 'c1', type: 'student_note' },
      'y1',
      expect.any(String),
    )
    expect(getProgressFeed).toHaveBeenCalledWith({
      classIds: ['c1'],
      limit: 10000,
      offset: 0,
    })
    const [header, line] = (await res.text()).split('\r\n')
    expect(header).toBe(
      'Lesson date,Class,Student,Type,Entry,Detail,Added by,Added at,Edited by,Edited at',
    )
    expect(line).toContain('2026-12-05,Alpha,Eleni P,Notes,Concern note,')
    expect(line).toContain(`"'=HYPERLINK(""x""), then more"`)
    expect(line).toContain('Tom Teacher')
    expect(line.endsWith(',,')).toBe(true)
  })

  it('works for an admin too', async () => {
    as('admin')
    const res = await GET(new Request('http://x/progress/export'))
    expect(res.status).toBe(200)
  })
})
