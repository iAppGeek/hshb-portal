import { describe, expect, it } from 'vitest'

import { lessonAlerts, type AlertStudent } from './lessonAlerts'

function student(overrides: Partial<AlertStudent> = {}): AlertStudent {
  return {
    id: 's1',
    first_name: 'Eleni',
    last_name: 'Papadopoulou',
    date_of_birth: null,
    allergies: null,
    photo_video_consent: true,
    may_leave_unaccompanied: false,
    ...overrides,
  }
}

// Saturday 5 December 2026: its week runs Monday 30 Nov to Sunday 6 Dec.
const LESSON = '2026-12-05'

describe('lessonAlerts', () => {
  it('lists allergies, no-photo and leaving-alone students', () => {
    const alerts = lessonAlerts(
      [
        student({ allergies: ' Peanuts ' }),
        student({ id: 's2', first_name: 'Nikos', photo_video_consent: false }),
        student({
          id: 's3',
          first_name: 'Maria',
          may_leave_unaccompanied: true,
        }),
        student({ id: 's4', first_name: 'Kostas', allergies: '  ' }),
      ],
      LESSON,
    )
    expect(alerts.allergies).toEqual([
      { id: 's1', name: 'Eleni Papadopoulou', allergy: 'Peanuts' },
    ])
    expect(alerts.noPhotos).toEqual([{ id: 's2', name: 'Nikos Papadopoulou' }])
    expect(alerts.leavesAlone).toEqual([
      { id: 's3', name: 'Maria Papadopoulou' },
    ])
  })

  it('finds birthdays in the lesson’s week, Monday to Sunday', () => {
    const alerts = lessonAlerts(
      [
        student({ id: 'today', date_of_birth: '2016-12-05' }),
        student({ id: 'monday', date_of_birth: '2015-11-30' }),
        student({ id: 'sunday', date_of_birth: '2017-12-06' }),
        student({ id: 'next-week', date_of_birth: '2016-12-07' }),
        student({ id: 'last-week', date_of_birth: '2016-11-29' }),
      ],
      LESSON,
    )
    expect(alerts.birthdays.map((b) => [b.id, b.on, b.today])).toEqual([
      ['monday', '2026-11-30', false],
      ['today', '2026-12-05', true],
      ['sunday', '2026-12-06', false],
    ])
  })

  it('handles a week that spans the new year', () => {
    // Thursday 31 Dec 2026: week runs Mon 28 Dec to Sun 3 Jan 2027.
    const alerts = lessonAlerts(
      [
        student({ id: 'jan', date_of_birth: '2016-01-02' }),
        student({ id: 'dec', date_of_birth: '2016-12-28' }),
      ],
      '2026-12-31',
    )
    expect(alerts.birthdays.map((b) => b.on)).toEqual([
      '2026-12-28',
      '2027-01-02',
    ])
  })

  it('puts a 29 February birthday on 28 February in other years', () => {
    // Saturday 27 Feb 2027: week runs Mon 22 Feb to Sun 28 Feb.
    const alerts = lessonAlerts(
      [student({ date_of_birth: '2016-02-29' })],
      '2027-02-27',
    )
    expect(alerts.birthdays.map((b) => b.on)).toEqual(['2027-02-28'])
  })
})
