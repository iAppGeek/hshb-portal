import { describe, expect, it } from 'vitest'
import { render, screen, within } from '@testing-library/react'

import {
  buildClassAttendanceReport,
  buildFullAttendanceReport,
  type FullAttendanceData,
  type ReportClassDayRow,
  type ReportRankedRow,
  type ReportClassSource,
} from '@/lib/fullAttendanceReport'

import FullAttendanceReport, {
  capped,
  ClassAttendanceReport,
} from './FullAttendanceReport'

const counts = {
  possible: 0,
  attended: 0,
  wedPossible: 0,
  wedAttended: 0,
  satPossible: 0,
  satAttended: 0,
}

const sources: ReportClassSource[] = [
  {
    id: 'y1',
    name: 'Year 1',
    yearGroup: '1',
    roomNumber: '3',
    active: true,
    teacher: 'Ms Tom Teacher',
    academicYearCode: '2026-27',
  },
  {
    id: 'y3',
    name: 'Year 3',
    yearGroup: '3',
    roomNumber: null,
    active: true,
    teacher: null,
    academicYearCode: '2026-27',
  },
  {
    id: 't',
    name: 'Example Class',
    yearGroup: 'Test',
    roomNumber: null,
    active: true,
    teacher: null,
    academicYearCode: '2026-27',
  },
]

const data: FullAttendanceData = {
  classes: [
    {
      ...counts,
      classId: 'y1',
      fromDate: '2026-09-01',
      possible: 4,
      attended: 4,
      satPossible: 4,
      satAttended: 4,
      wedExpected: 0,
      wedTaken: 0,
      satExpected: 2,
      satTaken: 2,
      late: 0,
      absent: 0,
      unmarked: 0,
      currentStudents: 2,
      leavers: 1,
    },
    {
      ...counts,
      classId: 'y3',
      fromDate: '2026-09-01',
      possible: 3,
      attended: 2,
      wedPossible: 1,
      wedAttended: 0,
      satPossible: 2,
      satAttended: 2,
      wedExpected: 2,
      wedTaken: 1,
      satExpected: 2,
      satTaken: 2,
      late: 0,
      absent: 1,
      unmarked: 0,
      currentStudents: 1,
      leavers: 0,
    },
  ],
  classDays: [
    {
      classId: 'y3',
      date: '2026-09-05',
      day: 'sat',
      taken: true,
      attended: 1,
      possible: 1,
    },
    {
      classId: 'y3',
      date: '2026-09-09',
      day: 'wed',
      taken: true,
      attended: 0,
      possible: 1,
    },
    {
      classId: 'y3',
      date: '2026-09-12',
      day: 'sat',
      taken: true,
      attended: 1,
      possible: 1,
    },
    {
      classId: 'y3',
      date: '2026-09-16',
      day: 'wed',
      taken: false,
      attended: 0,
      possible: 0,
    },
  ],
  students: [
    {
      ...counts,
      classId: 'y3',
      studentId: 's1',
      firstName: 'Dave',
      lastName: 'Pupil',
      current: true,
      classes: ['Year 3'],
      possible: 3,
      attended: 2,
      wedPossible: 1,
      wedAttended: 0,
      satPossible: 2,
      satAttended: 2,
      late: 0,
      absent: 1,
      unmarked: 0,
    },
    {
      ...counts,
      classId: 'y3',
      studentId: 's2',
      firstName: 'Carol',
      lastName: 'Mover',
      current: false,
      classes: ['Year 4'],
      late: 0,
      absent: 0,
      unmarked: 0,
    },
  ],
  schoolDays: [
    { date: '2026-09-05', day: 'sat', taken: 2, expected: 2 },
    { date: '2026-09-09', day: 'wed', taken: 1, expected: 1 },
    { date: '2026-09-12', day: 'sat', taken: 2, expected: 2 },
    { date: '2026-09-16', day: 'wed', taken: 0, expected: 1 },
  ],
  totals: {
    ...counts,
    possible: 7,
    attended: 6,
    wedPossible: 1,
    wedAttended: 0,
    satPossible: 6,
    satAttended: 6,
    wedDays: 2,
    satDays: 2,
    students: 3,
    leavers: 1,
    late: 0,
    unmarked: 0,
    registersExpected: 6,
    registersTaken: 5,
    wedRegistersExpected: 2,
    wedRegistersTaken: 1,
    satRegistersExpected: 4,
    satRegistersTaken: 4,
  },
  ranked: [],
  anomalies: [],
}

function renderReport(extra: Partial<FullAttendanceData> = {}) {
  const report = buildFullAttendanceReport({
    from: '2026-09-01',
    to: '2026-09-30',
    sources,
    data: { ...data, ...extra },
  })
  render(<FullAttendanceReport report={report} generated="03/12/2026, 09:00" />)
}

describe('FullAttendanceReport', () => {
  it('has a page for the school, then one per class, numbered', () => {
    renderReport()
    const sheets = screen.getAllByRole('region')
    expect(sheets.map((s) => s.getAttribute('aria-label'))).toEqual([
      'Whole school',
      'Year 1',
      'Year 3',
    ])
    expect(within(sheets[2]).getByText('Page 3 of 3')).toBeTruthy()
    expect(
      within(sheets[0]).getByText(
        'HSHB attendance report · 1 September 2026 – 30 September 2026 · Generated 03/12/2026, 09:00',
      ),
    ).toBeTruthy()
  })

  it('summarises the school on the first page', () => {
    renderReport()
    const school = screen.getByRole('region', { name: 'Whole school' })
    expect(
      within(school).getByText('Attendance report — whole school'),
    ).toBeTruthy()
    expect(
      within(school).getByText(
        /1 September 2026 – 30 September 2026 · 2 Wednesdays and 2 Saturdays · 3/,
      ),
    ).toBeTruthy()
    expect(within(school).getByText('85.7%')).toBeTruthy()
    // Year 1 has no Wednesday lessons; Year 3 missed a Wednesday register.
    const year1 = within(school).getByText('Year 1').closest('tr')!
    expect(within(year1).getByText('No Wed')).toBeTruthy()
    const year3 = within(school).getByText('Year 3').closest('tr')!
    expect(within(year3).getByText('(−1)')).toBeTruthy()
    expect(
      within(school).getByText(/Not included: Example Class \(test class\)/),
    ).toBeTruthy()
    expect(
      within(school).getByText(/1 student who left the school is excluded/),
    ).toBeTruthy()
  })

  it('counts the students on 100% among those ranked', () => {
    const ranked = {
      classes: ['Year 3'],
      rankedCount: 2,
      perfectCount: 1,
    }
    renderReport({
      ranked: [
        {
          ...ranked,
          studentId: 's3',
          firstName: 'Ann',
          lastName: 'Able',
          possible: 4,
          attended: 4,
          topRank: 1,
          bottomRank: 2,
        },
        {
          ...ranked,
          studentId: 's1',
          firstName: 'Dave',
          lastName: 'Pupil',
          possible: 3,
          attended: 2,
          topRank: 2,
          bottomRank: 1,
        },
      ],
    })
    const school = screen.getByRole('region', { name: 'Whole school' })
    const tile = within(school).getByText('100% attendance').parentElement!
    expect(tile.textContent).toBe('100% attendance1 / 250% of ranked students')
    expect(
      within(school).getByText(/1 student has 100% attendance/),
    ).toBeTruthy()
  })

  it('shows no 100% count when no student was ranked', () => {
    renderReport()
    const school = screen.getByRole('region', { name: 'Whole school' })
    const tile = within(school).getByText('100% attendance').parentElement!
    expect(tile.textContent).toBe('100% attendancen/aNo students ranked')
  })

  it('shows a Saturday-only class without a Wednesday column', () => {
    renderReport()
    const year1 = screen.getByRole('region', { name: 'Year 1' })
    expect(within(year1).getByText(/Saturday lessons only/)).toBeTruthy()
    expect(within(year1).getByText('No Wednesday lessons')).toBeTruthy()
    expect(
      within(year1).queryByRole('columnheader', { name: 'Wednesday' }),
    ).toBeNull()
    expect(
      within(year1).getByText(/Register taken on every school day/),
    ).toBeTruthy()
    expect(
      within(year1).getByText(/1 student who left the school is excluded/),
    ).toBeTruthy()
  })

  it('flags a class’s missed registers and students who moved out', () => {
    renderReport()
    const year3 = screen.getByRole('region', { name: 'Year 3' })
    expect(
      within(year3).getByText(/Register not taken on 1 school day/),
    ).toBeTruthy()
    expect(within(year3).getByText('No register')).toBeTruthy()
    expect(
      within(year3).getByRole('columnheader', { name: 'Wednesday' }),
    ).toBeTruthy()
    expect(within(year3).getByText('Pupil, Dave')).toBeTruthy()
    expect(within(year3).getByText('now in Year 4')).toBeTruthy()
    expect(
      within(year3).getByText(/Moved out of this class during the period/),
    ).toBeTruthy()
  })
})

describe('capped', () => {
  it('lists everything up to the limit', () => {
    expect(capped(['a', 'b', 'c'], 3)).toBe('a, b, c')
    expect(capped([], 3)).toBe('')
  })

  it('says how many more there are past the limit', () => {
    expect(capped(['a', 'b', 'c', 'd'], 2)).toBe('a, b +2 more')
    expect(capped(['a', 'b'], 2, 1_250, '; ')).toBe('a; b +1,248 more')
  })
})

describe('long lists', () => {
  it('lists the first 30 others on 100%, then how many more', () => {
    const ranked: ReportRankedRow[] = Array.from({ length: 45 }, (_, i) => ({
      studentId: `p${i}`,
      firstName: 'Pupil',
      lastName: `Number${String(i).padStart(2, '0')}`,
      classes: ['Year 3'],
      possible: 4,
      attended: 4,
      topRank: i + 1,
      bottomRank: 45 - i,
      rankedCount: 45,
      perfectCount: 45,
    }))
    renderReport({ ranked })
    const school = screen.getByRole('region', { name: 'Whole school' })
    // 10 are in the top 10 table; 30 of the other 35 are named.
    const note = within(school).getByText(/Also on 100%/)
    expect(note.textContent).toMatch(
      /Also on 100%: Pupil Number10 \(Year 3\), .*Pupil Number39 \(Year 3\) \+5 more\.$/,
    )
    expect(note.textContent).not.toContain('Number40')
  })

  it('lists the first 16 missed registers, then how many more', () => {
    const missed: ReportClassDayRow[] = Array.from({ length: 20 }, (_, i) => ({
      classId: 'y3',
      date: `2026-10-${String(i + 1).padStart(2, '0')}`,
      day: 'sat',
      taken: false,
      attended: 0,
      possible: 0,
    }))
    renderReport({ classDays: [...data.classDays, ...missed] })
    const year3 = screen.getByRole('region', { name: 'Year 3' })
    const callout = within(year3).getByText(
      /Register not taken on 21 school days/,
    ).parentElement!
    expect(callout.textContent).toMatch(/\+5 more$/)
  })
})

describe('ClassAttendanceReport', () => {
  it('is the class’s page of the full report, on its own', () => {
    renderReport()
    const full = screen.getByRole('region', { name: 'Year 3' })
    const fullText = full.textContent!.replace('Page 3 of 3', '')
    const fullHtml = full.innerHTML.replace('Page 3 of 3', '')

    const { container } = render(
      <ClassAttendanceReport
        report={buildClassAttendanceReport({
          from: '2026-09-01',
          to: '2026-09-30',
          sources,
          data: { ...data, reportedClassIds: ['y1', 'y3'] },
          classId: 'y3',
        })!}
        generated="03/12/2026, 09:00"
      />,
    )
    const sheets = within(container).getAllByRole('region')
    expect(sheets).toHaveLength(1)
    expect(within(sheets[0]).getByText('Page 1 of 1')).toBeTruthy()
    expect(sheets[0].textContent!.replace('Page 1 of 1', '')).toBe(fullText)
    expect(sheets[0].innerHTML.replace('Page 1 of 1', '')).toBe(fullHtml)
  })
})
