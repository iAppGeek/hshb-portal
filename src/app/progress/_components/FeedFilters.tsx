import { ENTRY_ENTITIES, ENTRY_LABELS } from '@/lib/progress'

type Option = { id: string; first_name: string; last_name: string }

export type FeedFilterValues = {
  type?: string
  student?: string
  class?: string
  from?: string
  to?: string
  by?: string
}

const selectClass =
  'mt-1 block w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm shadow-sm'
const labelClass = 'text-xs font-medium tracking-wide text-gray-500 uppercase'

/**
 * The feed's filters as a plain GET form, so they work before the page's
 * scripts load and the URL can be shared. Hidden `keep` fields carry the
 * rest of the query (the tab or view).
 */
export default function FeedFilters({
  values,
  students,
  recorders,
  classes,
  keep,
  action,
}: {
  values: FeedFilterValues
  students?: Option[]
  recorders: Option[]
  classes?: { id: string; name: string }[]
  keep: Record<string, string>
  action: string
}): React.ReactElement {
  return (
    <form
      method="get"
      action={action}
      className="grid grid-cols-2 gap-3 rounded-xl bg-white p-4 shadow-sm ring-1 ring-gray-200 sm:grid-cols-3 lg:grid-cols-6 print:hidden"
    >
      {Object.entries(keep).map(([k, v]) => (
        <input key={k} type="hidden" name={k} value={v} />
      ))}
      <label className={labelClass}>
        Type
        <select
          name="type"
          defaultValue={values.type ?? ''}
          className={selectClass}
        >
          <option value="">Everything</option>
          {ENTRY_ENTITIES.map((e) => (
            <option key={e} value={e}>
              {ENTRY_LABELS[e]}
            </option>
          ))}
        </select>
      </label>
      {classes && (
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
                {c.name}
              </option>
            ))}
          </select>
        </label>
      )}
      {students && (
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
      )}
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
      <label className={labelClass}>
        Recorded by
        <select
          name="by"
          defaultValue={values.by ?? ''}
          className={selectClass}
        >
          <option value="">Anyone</option>
          {recorders.map((s) => (
            <option key={s.id} value={s.id}>
              {s.first_name} {s.last_name}
            </option>
          ))}
        </select>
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
