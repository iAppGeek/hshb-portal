import 'server-only'

import { redirect, unstable_rethrow } from 'next/navigation'
import { z } from 'zod'

import type { Actor } from '@/auth/require'
import { getActor } from '@/auth/require'
import { logAuditEvent } from '@/db'
import type { AuditAction } from '@/db'
import type { StaffRole } from '@/types/next-auth'

import { redactChanges } from './audit-redaction'
import { getUserFriendlyDbError } from './db-error'
import { logError } from './log'
import { notifyAdmins, type Notification } from './notify'
import { extractFormFields } from './schemas'

/**
 * `{ data }` is what a stay-on-page action resolves with, so the client can
 * update its local state from the saved rows instead of re-fetching the page.
 * The default `never` (an action that redirects or returns nothing) drops the
 * branch, so callers can still read `result?.error` without narrowing.
 */
export type ActionResult<T = never> =
  | {
      error: string
      fieldErrors?: Record<string, string>
    }
  | ([T] extends [never] ? void : { data: T })
  | void

/** What `run` resolving to `void` passes through: nothing. */
type PassedThrough<T> = [T] extends [void] ? never : T

export type ActionContext<TActor extends Actor | null = Actor> = {
  actor: TActor
  formData: FormData
}

/**
 * Thrown from `run` to report a message straight back to the form. Unlike a
 * database error it is an expected outcome, so `runAction` neither logs it nor
 * puts it through `getUserFriendlyDbError`.
 */
export class ActionError extends Error {
  fieldErrors?: Record<string, string>

  constructor(message: string, fieldErrors?: Record<string, string>) {
    super(message)
    this.name = 'ActionError'
    this.fieldErrors = fieldErrors
  }
}

/** One audit row, as the `entries` form of `audit` returns it. */
export type AuditRow = {
  action: AuditAction
  entity: string
  entityId?: string
  details?: Record<string, unknown>
}

/**
 * A bulk save writes one audit row per row it changed (so each row's history
 * is a simple lookup), and none for rows left as they were.
 */
type AuditEntriesOptions<TInput, TResult> = {
  entries: (result: TResult, input: TInput) => AuditRow[]
}

type AuditOptions<TInput, TResult> =
  SingleAuditOptions<TInput, TResult> | AuditEntriesOptions<TInput, TResult>

type SingleAuditOptions<TInput, TResult> = {
  entries?: never
  entity: string
  /**
   * A function when the name depends on what happened — an upsert records
   * 'create' or 'update' according to whether a row already existed.
   */
  action: AuditAction | ((result: TResult, input: TInput) => AuditAction)
  entityId?: (result: TResult, input: TInput) => string | undefined
  details?: (result: TResult, input: TInput) => Record<string, unknown>
  /** Field names replaced with '[changed]'/'[unchanged]' via redactChanges. */
  redact?: string[]
}

type BaseRunActionOptions<TInput, TResult, TActor extends Actor | null> = {
  /** Used in logs, e.g. 'students.save'. */
  name: string
  /** Parsed from `formData` with extractFormFields(formData, arrayFields). */
  schema?: z.ZodType<TInput>
  arrayFields?: string[]
  formData: FormData
  /** Domain logic. Throw to report a DB/user error; return to succeed. */
  run: (input: TInput, ctx: ActionContext<TActor>) => Promise<TResult>
  /**
   * Written after `run` resolves. `details` defaults to `input` (redacted).
   * With `entries`, one row per element instead.
   */
  audit?: AuditOptions<TInput, TResult>
  /**
   * Evaluated after audit; the notification goes to admins other than the
   * actor once the response has been sent. Returning `undefined` sends nothing.
   */
  notify?: (
    result: TResult,
    input: TInput,
    ctx: ActionContext<TActor>,
  ) => Notification | undefined
  /** Static path or derived from the result. Executed outside try/catch. */
  redirectTo?: string | ((result: TResult) => string)
  /** Message when the thrown error has no friendly mapping. */
  fallbackError: string
}

export type RunActionOptions<TInput, TResult> =
  | (BaseRunActionOptions<TInput, TResult, Actor> & {
      public?: false
      /** Omit = any signed-in staff member. */
      permission?: (role: StaffRole) => boolean
    })
  | (BaseRunActionOptions<TInput, TResult, null> & {
      /** Skips the session and permission checks; `ctx.actor` is null. */
      public: true
      permission?: never
    })

/**
 * Preserved verbatim: E2E tests and dialogs match on these strings. Exported so
 * that an action whose permission check needs the parsed input (and so cannot
 * use `permission`) can throw the same message.
 */
export const NOT_AUTHENTICATED = 'Not authenticated'
export const NOT_AUTHORISED = 'Not authorised'

/**
 * The first message per field, which is all the forms render. Exported so an
 * action that parses a sub-schema by hand inside `run` (a guardian block, a
 * per-row migration schema) can build the same `fieldErrors` shape to throw
 * with `ActionError`, prefixing paths to match the form field names.
 */
export function firstFieldErrors(error: z.ZodError): Record<string, string> {
  const flattened = z.flattenError(error).fieldErrors as Record<
    string,
    string[] | undefined
  >
  const result: Record<string, string> = {}
  for (const [field, messages] of Object.entries(flattened)) {
    const first = messages?.[0]
    if (first !== undefined) result[field] = first
  }
  return result
}

/** Prefixes every key of `fieldErrors`, e.g. for a guardian block parsed under `${prefix}_`. */
export function prefixFieldErrors(
  fieldErrors: Record<string, string>,
  prefix: string,
): Record<string, string> {
  const result: Record<string, string> = {}
  for (const [field, message] of Object.entries(fieldErrors)) {
    result[`${prefix}_${field}`] = message
  }
  return result
}

/**
 * Parses `fields` by hand inside `run`, throwing an `ActionError` with the same
 * `fieldErrors` shape `runAction` returns for its own `schema`. With `prefix`,
 * field names gain `${prefix}_` to match a prefixed block of the form.
 */
export function parseOrThrow<T>(
  schema: z.ZodType<T>,
  fields: unknown,
  prefix?: string,
): T {
  const parsed = schema.safeParse(fields)
  if (!parsed.success) {
    const fieldErrors = firstFieldErrors(parsed.error)
    throw new ActionError(
      parsed.error.issues[0].message,
      prefix ? prefixFieldErrors(fieldErrors, prefix) : fieldErrors,
    )
  }
  return parsed.data
}

/**
 * With `redirectTo` the result only builds the path; without it a non-void
 * result goes back to the client as `{ data }`.
 */
export async function runAction<TInput = undefined, TResult = void>(
  opts: RunActionOptions<TInput, TResult> & {
    redirectTo: NonNullable<RunActionOptions<TInput, TResult>['redirectTo']>
  },
): Promise<ActionResult>
export async function runAction<TInput = undefined, TResult = void>(
  opts: RunActionOptions<TInput, TResult>,
): Promise<ActionResult<PassedThrough<TResult>>>
export async function runAction<TInput = undefined, TResult = void>(
  opts: RunActionOptions<TInput, TResult>,
): Promise<ActionResult<PassedThrough<TResult>>> {
  let actor: Actor | null = null

  if (!opts.public) {
    actor = await getActor({ verifyStaff: true })
    if (!actor) return { error: NOT_AUTHENTICATED }
    if (opts.permission && !opts.permission(actor.role))
      return { error: NOT_AUTHORISED }
  }

  let input = undefined as TInput
  if (opts.schema) {
    const parsed = opts.schema.safeParse(
      extractFormFields(opts.formData, opts.arrayFields),
    )
    if (!parsed.success) {
      const fieldErrors = firstFieldErrors(parsed.error)
      const error = parsed.error.issues[0].message
      return Object.keys(fieldErrors).length > 0
        ? { error, fieldErrors }
        : { error }
    }
    input = parsed.data
  }

  // The two option variants differ only in whether `actor` can be null, which
  // `public` already decided above.
  const run = opts.run as (
    input: TInput,
    ctx: ActionContext<Actor | null>,
  ) => Promise<TResult>

  let result: TResult
  try {
    result = await run(input, { actor, formData: opts.formData })
  } catch (err) {
    // redirect()/notFound() and friends throw framework interrupts that must
    // reach Next, not be reported to the form as a failed save.
    unstable_rethrow(err)
    if (err instanceof ActionError)
      return err.fieldErrors && Object.keys(err.fieldErrors).length > 0
        ? { error: err.message, fieldErrors: err.fieldErrors }
        : { error: err.message }
    logError(opts.name, err)
    return { error: getUserFriendlyDbError(err, opts.fallbackError) }
  }

  if (opts.audit?.entries) {
    for (const row of opts.audit.entries(result, input)) {
      logAuditEvent({ staffId: actor?.staffId ?? null, ...row })
    }
  } else if (opts.audit) {
    const { entity, action, entityId, details, redact } = opts.audit
    const raw = details?.(result, input) ?? (input as unknown)
    const isRecord = typeof raw === 'object' && raw !== null
    const record = isRecord ? (raw as Record<string, unknown>) : undefined
    logAuditEvent({
      staffId: actor?.staffId ?? null,
      action: typeof action === 'function' ? action(result, input) : action,
      entity,
      entityId: entityId?.(result, input),
      details:
        record && redact && redact.length > 0
          ? redactChanges(record, null, redact)
          : record,
    })
  }

  if (opts.notify) {
    const notify = opts.notify as (
      result: TResult,
      input: TInput,
      ctx: ActionContext<Actor | null>,
    ) => Notification | undefined
    // The save has already committed, so a faulty callback is logged rather
    // than reported to the form as a failure.
    try {
      const notification = notify(result, input, {
        actor,
        formData: opts.formData,
      })
      if (notification) {
        notifyAdmins(notification, { excludeStaffId: actor?.staffId })
      }
    } catch (err) {
      logError(opts.name, err)
    }
  }

  // Only a call with nowhere to redirect to hands its result back.
  if (!opts.redirectTo) {
    if (result === undefined) return undefined
    return { data: result } as ActionResult<PassedThrough<TResult>>
  }

  redirect(
    typeof opts.redirectTo === 'function'
      ? opts.redirectTo(result)
      : opts.redirectTo,
  )
}
