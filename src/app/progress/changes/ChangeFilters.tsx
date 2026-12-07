import { PROGRESS_ENTITY_LABELS } from '@/lib/progress'

export type ChangeFilterValues = {
  by?: string
  class?: string
  student?: string
  type?: string
  action?: string
  from?: string
  to?: string
}

const selectClass =
  'mt-1 block w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm shadow-sm'
const labelClass = 'text-xs font-medium tracking-wide text-gray-500 uppercase'

const ACTIONS = [
  { value: 'create', label: 'Added' },
  { value: 'update', label: 'Changed' },
  { value: 'delete', label: 'Deleted' },
]

/** The change log's filters, as a plain GET form so the URL can be shared. */
export default function ChangeFilters({
  values,
  staff,
  classes,
  students,
}: {
  values: ChangeFilterValues
  staff: { id: string; first_name: string; last_name: string }[]
  classes: { id: string; name: string; year: string }[]
  students: { id: string; first_name: string; last_name: string }[]
}): React.ReactElement {
  return (
    <form
      method="get"
      action="/progress/changes"
      className="grid grid-cols-2 gap-3 rounded-xl bg-white p-4 shadow-sm ring-1 ring-gray-200 sm:grid-cols-3 lg:grid-cols-6"
    >
      <label className={labelClass}>
        Staff
        <select
          name="by"
          defaultValue={values.by ?? ''}
          className={selectClass}
        >
          <option value="">Anyone</option>
          {staff.map((s) => (
            <option key={s.id} value={s.id}>
              {s.first_name} {s.last_name}
            </option>
          ))}
        </select>
      </label>
      <label className={labelClass}>
        Class
        <select
          name="class"
          defaultValue={values.class ?? ''}
          className={selectClass}
        >
          <option value="">All classes</option>
          {classes.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name} ({c.year})
            </option>
          ))}
        </select>
      </label>
      <label className={labelClass}>
        Student
        <select
          name="student"
          defaultValue={values.student ?? ''}
          className={selectClass}
        >
          <option value="">Everyone</option>
          {students.map((s) => (
            <option key={s.id} value={s.id}>
              {s.last_name}, {s.first_name}
            </option>
          ))}
        </select>
      </label>
      <label className={labelClass}>
        Type
        <select
          name="type"
          defaultValue={values.type ?? ''}
          className={selectClass}
        >
          <option value="">Everything</option>
          {Object.entries(PROGRESS_ENTITY_LABELS).map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </select>
      </label>
      <label className={labelClass}>
        Action
        <select
          name="action"
          defaultValue={values.action ?? ''}
          className={selectClass}
        >
          <option value="">Any</option>
          {ACTIONS.map((a) => (
            <option key={a.value} value={a.value}>
              {a.label}
            </option>
          ))}
        </select>
      </label>
      <label className={labelClass}>
        From
        <input
          type="date"
          name="from"
          defaultValue={values.from}
          className={selectClass}
        />
      </label>
      <label className={labelClass}>
        To
        <input
          type="date"
          name="to"
          defaultValue={values.to}
          className={selectClass}
        />
      </label>
      <div className="col-span-full flex justify-end">
        <button
          type="submit"
          className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white shadow-sm hover:bg-blue-700"
        >
          Filter
        </button>
      </div>
    </form>
  )
}
