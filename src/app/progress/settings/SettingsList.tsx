'use client'

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'

import {
  FormActions,
  SelectField,
  TextField,
  useServerForm,
} from '@/components/form'
import type { ActionResult } from '@/lib/action'

export type SettingRow = {
  id: string
  name: string
  kind: string
  sort_order: number
  active: boolean
}

type Props = {
  /** "category" or "skill", as the buttons and messages name it. */
  noun: string
  rows: SettingRow[]
  kinds: { value: string; label: string }[]
  save: (
    id: string | null,
    formData: FormData,
  ) => Promise<ActionResult<unknown>>
  setActive: (id: string, active: boolean) => Promise<ActionResult<unknown>>
  remove: (id: string) => Promise<ActionResult<unknown>>
}

function SettingForm({
  row,
  kinds,
  nextOrder,
  save,
  onDone,
}: {
  row: SettingRow | null
  kinds: Props['kinds']
  nextOrder: number
  save: (formData: FormData) => Promise<ActionResult<unknown>>
  onDone: () => void
}): React.ReactElement {
  const router = useRouter()
  const { handleSubmit, isPending, error, fieldError } = useServerForm(save, {
    onSuccess: () => {
      onDone()
      router.refresh()
    },
  })
  return (
    <form onSubmit={handleSubmit} className="space-y-4 bg-gray-50 px-6 py-4">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <TextField
          label="Name"
          name="name"
          required
          defaultValue={row?.name}
          error={fieldError('name')}
        />
        <SelectField
          label="Type"
          name="kind"
          required
          defaultValue={row?.kind ?? kinds[0].value}
          options={kinds}
          error={fieldError('kind')}
        />
        <TextField
          label="Order"
          name="sort_order"
          type="number"
          required
          defaultValue={String(row?.sort_order ?? nextOrder)}
          error={fieldError('sort_order')}
        />
      </div>
      <FormActions
        submitLabel={row ? 'Save' : 'Add'}
        isPending={isPending}
        error={error ?? undefined}
      >
        <button
          type="button"
          onClick={onDone}
          className="text-sm font-medium text-gray-500 hover:text-gray-700"
        >
          Cancel
        </button>
      </FormActions>
    </form>
  )
}

export default function SettingsList({
  noun,
  rows,
  kinds,
  save,
  setActive,
  remove,
}: Props): React.ReactElement {
  const router = useRouter()
  const [editing, setEditing] = useState<string | 'new' | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [isPending, startTransition] = useTransition()
  const kindLabel = (kind: string): string =>
    kinds.find((k) => k.value === kind)?.label ?? kind
  const nextOrder = Math.max(0, ...rows.map((r) => r.sort_order)) + 1

  function run(call: () => Promise<ActionResult<unknown>>): void {
    setError(null)
    startTransition(async () => {
      const result = await call()
      if (result && 'error' in result) setError(result.error)
      else router.refresh()
    })
  }

  return (
    <div>
      {error && (
        <p role="alert" className="bg-red-50 px-6 py-3 text-sm text-red-700">
          {error}
        </p>
      )}
      <ul className="divide-y divide-gray-100">
        {rows.map((row) =>
          editing === row.id ? (
            <li key={row.id}>
              <SettingForm
                row={row}
                kinds={kinds}
                nextOrder={nextOrder}
                save={(fd) => save(row.id, fd)}
                onDone={() => setEditing(null)}
              />
            </li>
          ) : (
            <li
              key={row.id}
              className="flex flex-wrap items-center justify-between gap-2 px-6 py-3"
            >
              <div className="flex items-center gap-2 text-sm">
                <span className="w-8 text-gray-400">{row.sort_order}</span>
                <span
                  className={
                    row.active ? 'font-medium text-gray-900' : 'text-gray-400'
                  }
                >
                  {row.name}
                </span>
                <span className="rounded-full bg-gray-100 px-2 py-0.5 text-xs text-gray-600">
                  {kindLabel(row.kind)}
                </span>
                {!row.active && (
                  <span className="rounded-full bg-amber-100 px-2 py-0.5 text-xs text-amber-800">
                    Archived
                  </span>
                )}
              </div>
              <div className="flex gap-3 text-sm">
                <button
                  type="button"
                  className="font-medium text-blue-600 hover:text-blue-800"
                  onClick={() => setEditing(row.id)}
                  aria-label={`Edit ${row.name}`}
                >
                  Edit
                </button>
                <button
                  type="button"
                  disabled={isPending}
                  className="font-medium text-gray-600 hover:text-gray-800 disabled:opacity-50"
                  onClick={() => run(() => setActive(row.id, !row.active))}
                  aria-label={`${row.active ? 'Archive' : 'Restore'} ${row.name}`}
                >
                  {row.active ? 'Archive' : 'Restore'}
                </button>
                <button
                  type="button"
                  disabled={isPending}
                  className="font-medium text-red-600 hover:text-red-800 disabled:opacity-50"
                  onClick={() => {
                    if (
                      window.confirm(
                        `Delete the ${noun} “${row.name}”? Only an unused ${noun} can be deleted.`,
                      )
                    )
                      run(() => remove(row.id))
                  }}
                  aria-label={`Delete ${row.name}`}
                >
                  Delete
                </button>
              </div>
            </li>
          ),
        )}
      </ul>
      {editing === 'new' ? (
        <SettingForm
          row={null}
          kinds={kinds}
          nextOrder={nextOrder}
          save={(fd) => save(null, fd)}
          onDone={() => setEditing(null)}
        />
      ) : (
        <div className="border-t border-gray-100 px-6 py-3">
          <button
            type="button"
            className="text-sm font-medium text-blue-600 hover:text-blue-800"
            onClick={() => setEditing('new')}
          >
            Add {noun}
          </button>
        </div>
      )}
    </div>
  )
}
