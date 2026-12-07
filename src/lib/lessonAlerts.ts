/**
 * What a teacher needs to know about a class at the start of a lesson: the
 * alerts strip on the Progress lesson page. SEN and medical details are left
 * out on purpose (plans/student-progress.md, decision 17); allergies stay, as
 * on the class register.
 */
import { addDays } from './compliance'
import { personName } from './format'

export type AlertStudent = {
  id: string
  first_name: string
  last_name: string
  date_of_birth: string | null
  allergies: string | null
  photo_video_consent: boolean
  may_leave_unaccompanied: boolean
}

export type LessonAlerts = {
  allergies: { id: string; name: string; allergy: string }[]
  noPhotos: { id: string; name: string }[]
  leavesAlone: { id: string; name: string }[]
  /** Birthdays in the week of the lesson (Monday to Sunday). */
  birthdays: { id: string; name: string; on: string; today: boolean }[]
}

/** Monday of the week containing `date`. */
function weekStart(date: string): string {
  const day = new Date(`${date}T12:00:00Z`).getUTCDay()
  return addDays(date, -((day + 6) % 7))
}

/** The student's birthday in the year of `date`, or null without a birth date. */
function birthdayIn(dateOfBirth: string | null, year: string): string | null {
  if (!dateOfBirth) return null
  const monthDay = dateOfBirth.slice(5, 10)
  // 29 Feb falls on 28 Feb in a non-leap year.
  if (monthDay === '02-29') {
    const y = Number(year)
    const leap = (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0
    return `${year}-${leap ? '02-29' : '02-28'}`
  }
  return `${year}-${monthDay}`
}

export function lessonAlerts(
  students: readonly AlertStudent[],
  date: string,
): LessonAlerts {
  const monday = weekStart(date)
  const sunday = addDays(monday, 6)
  const years = [...new Set([monday.slice(0, 4), sunday.slice(0, 4)])]
  const alerts: LessonAlerts = {
    allergies: [],
    noPhotos: [],
    leavesAlone: [],
    birthdays: [],
  }
  for (const s of students) {
    const name = personName(s)
    const allergy = s.allergies?.trim()
    if (allergy) alerts.allergies.push({ id: s.id, name, allergy })
    if (!s.photo_video_consent) alerts.noPhotos.push({ id: s.id, name })
    if (s.may_leave_unaccompanied) alerts.leavesAlone.push({ id: s.id, name })
    for (const year of years) {
      const on = birthdayIn(s.date_of_birth, year)
      if (on && on >= monday && on <= sunday) {
        alerts.birthdays.push({ id: s.id, name, on, today: on === date })
      }
    }
  }
  alerts.birthdays.sort((a, b) => a.on.localeCompare(b.on))
  return alerts
}
