'use client'

import { useState } from 'react'
import Link from 'next/link'

import type { ClassSummaryRow } from '@/db'
import { gradeLabel } from '@/lib/progress'

type SortKey = 'name' | 'positive' | 'negative' | 'net' | 'homework' | 'test'

type Props = {
  classId: string
  rows: ClassSummaryRow[]
  skills: { id: string; name: string }[]
}

function homeworkRate(r: ClassSummaryRow): number | null {
  return r.homework_counted === 0
    ? null
    : Math.round((r.homework_done / r.homework_counted) * 100)
}

function sortValue(r: ClassSummaryRow, key: SortKey): number | string {
  switch (key) {
    case 'name':
      return `${r.last_name} ${r.first_name}`
    case 'positive':
      return r.positive
    case 'negative':
      return r.negative
    case 'net':
      return r.positive - r.negative
    case 'homework':
      return homeworkRate(r) ?? -1
    case 'test':
      return r.last_test_percent ?? -1
  }
}

type Sort = { key: SortKey; desc: boolean }

/** A sortable column heading: names sort A–Z first, numbers high to low. */
function Heading({
  k,
  sort,
  onSort,
  children,
}: {
  k: SortKey
  sort: Sort
  onSort: (sort: Sort) => void
  children: React.ReactNode
}): React.ReactElement {
  const active = sort.key === k
  return (
    <th
      scope="col"
      aria-sort={active ? (sort.desc ? 'descending' : 'ascending') : 'none'}
      className="px-3 py-2 text-left font-medium whitespace-nowrap"
    >
      <button
        type="button"
        onClick={() =>
          onSort({ key: k, desc: active ? !sort.desc : k !== 'name' })
        }
        className="hover:text-gray-900"
      >
        {children}
        {active && (sort.desc ? ' ↓' : ' ↑')}
      </button>
    </th>
  )
}

/** One row per student for the chosen period; click a heading to sort. */
export default function SummaryTable({
  classId,
  rows,
  skills,
}: Props): React.ReactElement {
  const [sort, setSort] = useState<Sort>({
    key: 'name',
    desc: false,
  })
  const sorted = [...rows].sort((a, b) => {
    const x = sortValue(a, sort.key)
    const y = sortValue(b, sort.key)
    const order =
      typeof x === 'string' && typeof y === 'string'
        ? x.localeCompare(y)
        : Number(x) - Number(y)
    return sort.desc ? -order : order
  })

  if (rows.length === 0)
    return (
      <p className="rounded-xl bg-white p-12 text-center text-gray-500 shadow-sm ring-1 ring-gray-200">
        No students were in this class in this period.
      </p>
    )

  return (
    <div className="overflow-x-auto rounded-xl bg-white shadow-sm ring-1 ring-gray-200 print:overflow-visible print:shadow-none print:ring-0">
      <table className="min-w-full text-sm">
        <thead className="bg-gray-50 text-xs text-gray-500 uppercase">
          <tr>
            <Heading k="name" sort={sort} onSort={setSort}>
              Student
            </Heading>
            <Heading k="positive" sort={sort} onSort={setSort}>
              +
            </Heading>
            <Heading k="negative" sort={sort} onSort={setSort}>
              −
            </Heading>
            <Heading k="net" sort={sort} onSort={setSort}>
              Net
            </Heading>
            <th scope="col" className="px-3 py-2 text-left font-medium">
              Most often
            </th>
            <Heading k="homework" sort={sort} onSort={setSort}>
              Homework
            </Heading>
            {skills.map((s) => (
              <th
                key={s.id}
                scope="col"
                className="px-3 py-2 text-left font-medium whitespace-nowrap"
              >
                {s.name}
              </th>
            ))}
            <Heading k="test" sort={sort} onSort={setSort}>
              Last test
            </Heading>
            <th scope="col" className="px-3 py-2 text-left font-medium">
              Targets
            </th>
            <th scope="col" className="px-3 py-2 text-left font-medium">
              Last note
            </th>
          </tr>
        </thead>
        <tbody className="divide-y divide-gray-100">
          {sorted.map((r) => {
            const rate = homeworkRate(r)
            return (
              <tr key={r.student_id}>
                <td className="px-3 py-2 font-medium whitespace-nowrap">
                  <Link
                    href={`/progress/${classId}/students/${r.student_id}`}
                    className="text-blue-700 hover:text-blue-900 print:text-gray-900"
                  >
                    {r.last_name}, {r.first_name}
                  </Link>
                </td>
                <td className="px-3 py-2 text-green-700 tabular-nums">
                  {r.positive}
                </td>
                <td className="px-3 py-2 text-red-700 tabular-nums">
                  {r.negative}
                </td>
                <td className="px-3 py-2 tabular-nums">
                  {r.positive - r.negative}
                </td>
                <td className="px-3 py-2">{r.top_category ?? '—'}</td>
                <td className="px-3 py-2 tabular-nums">
                  {rate === null
                    ? '—'
                    : `${rate}% (${r.homework_done}/${r.homework_counted})`}
                </td>
                {skills.map((s) => {
                  const g = r.grades.find((x) => x.skill_id === s.id)
                  return (
                    <td key={s.id} className="px-3 py-2 whitespace-nowrap">
                      {g ? gradeLabel(g.scale, g.grade) : '—'}
                      {g?.previous !== null &&
                        g?.previous !== undefined &&
                        g.previous !== g.grade && (
                          <span
                            aria-label={g.grade > g.previous ? 'up' : 'down'}
                            className={
                              g.grade > g.previous
                                ? 'ml-1 text-green-700'
                                : 'ml-1 text-red-700'
                            }
                          >
                            {g.grade > g.previous ? '↑' : '↓'}
                          </span>
                        )}
                    </td>
                  )
                })}
                <td className="px-3 py-2 tabular-nums">
                  {r.last_test_percent === null
                    ? '—'
                    : `${r.last_test_percent}%`}
                </td>
                <td className="px-3 py-2 tabular-nums">{r.open_targets}</td>
                <td className="max-w-xs truncate px-3 py-2 text-gray-600 print:whitespace-normal">
                  {r.last_note ?? '—'}
                </td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}
