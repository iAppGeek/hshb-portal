import { z } from 'zod'

import { addYears, DBS_RENEWAL_YEARS } from './compliance'
import { REQUIRED_CONSENT_MESSAGE } from './consents'
import { todayInSchoolTz } from './datetime'
import {
  ASSESSMENT_KINDS,
  BEHAVIOUR_KINDS,
  GRADING_SCALES,
  HOMEWORK_STATUSES,
  NOTE_KINDS,
  TARGET_STATUSES,
  POINT_NOTE_MAX,
  PROGRESS_TEXT_MAX,
  SKILL_KINDS,
} from './progress'

// ─── Reusable field schemas ──────────────────────────────────────────────────

export const uuid = z.string().uuid()

export const requiredString = z.string().trim().min(1, 'Required')

export const optionalString = z
  .string()
  .trim()
  .transform((v) => v || null)
  .nullable()

export const REGISTER_NOTES_MAX = 2000

/** A register's session note: trimmed, line breaks kept, empty becomes null. */
export const registerNotes = z
  .string()
  .trim()
  .max(
    REGISTER_NOTES_MAX,
    `Notes must be ${REGISTER_NOTES_MAX} characters or fewer`,
  )
  .transform((v) => v || null)
  .nullable()

export const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Invalid date')

export const isoDateTime = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/, 'Invalid datetime')

export const isoTime = z.string().regex(/^\d{2}:\d{2}$/, 'Invalid time')

export const ukPhone = z
  .string()
  .trim()
  .min(7, 'Phone number is too short')
  .regex(/^[\d\s\-+()]+$/, 'Invalid phone number')

export const optionalUkPhone = z
  .string()
  .trim()
  .transform((v) => v || null)
  .nullable()
  .pipe(
    z
      .string()
      .regex(/^[\d\s\-+()]+$/, 'Invalid phone number')
      .nullable(),
  )

export const emailField = z.string().trim().email('Invalid email')

export const optionalEmail = z
  .string()
  .trim()
  .transform((v) => v || null)
  .nullable()
  .pipe(z.string().email('Invalid email').nullable())

export const staffRole = z.enum([
  'teacher',
  'admin',
  'headteacher',
  'secretary',
])

export const incidentType = z.enum(['medical', 'behaviour', 'other'])

export const incidentTypeFilter = incidentType.catch('medical')

export const attendanceStatus = z.enum(['present', 'absent', 'late'])

export const booleanFromString = z
  .enum(['true', 'false'])
  .transform((v) => v === 'true')

// Unticked checkboxes are absent from FormData; ticked ones send "on".
export const checkbox = z
  .string()
  .optional()
  .transform((v) => v === 'on' || v === 'true')

export const requiredCheckbox = (message: string) =>
  checkbox.refine((v) => v, message)

export const submissionStatus = z.enum(['pending', 'actioned', 'rejected'])

export const registrationStatusFilter = z
  .enum(['pending', 'actioned', 'rejected', 'all'])
  .catch('pending')

/** Which list the /registrations page shows; opt-outs are its last tab. */
export const registrationsTab = z
  .enum(['registrations', 'photo-opt-outs'])
  .catch('registrations')

export const SHORT_TEXT_MAX = 100
export const ADDRESS_TEXT_MAX = 200
export const LONG_TEXT_MAX = 2000
export const PHONE_MAX = 20
export const EMAIL_MAX = 254

const tooLong = (max: number): string => `Must be ${max} characters or fewer`

export const shortText = requiredString.max(
  SHORT_TEXT_MAX,
  tooLong(SHORT_TEXT_MAX),
)
export const optionalShortText = z
  .string()
  .trim()
  .max(SHORT_TEXT_MAX, tooLong(SHORT_TEXT_MAX))
  .transform((v) => v || null)
  .nullable()
export const optionalAddressText = z
  .string()
  .trim()
  .max(ADDRESS_TEXT_MAX, tooLong(ADDRESS_TEXT_MAX))
  .transform((v) => v || null)
  .nullable()
export const addressText = requiredString.max(
  ADDRESS_TEXT_MAX,
  tooLong(ADDRESS_TEXT_MAX),
)
export const optionalLongText = z
  .string()
  .trim()
  .max(LONG_TEXT_MAX, tooLong(LONG_TEXT_MAX))
  .transform((v) => v || null)
  .nullable()
export const boundedUkPhone = ukPhone.max(PHONE_MAX, tooLong(PHONE_MAX))
export const boundedOptionalEmail = z
  .string()
  .trim()
  .max(EMAIL_MAX, tooLong(EMAIL_MAX))
  .transform((v) => v || null)
  .nullable()
  .pipe(z.string().email('Invalid email').nullable())

// ─── Domain schemas ──────────────────────────────────────────────────────────

export const saveAttendanceSchema = z.object({
  classId: uuid,
  date: isoDate,
  studentIds: z.array(uuid).min(1, 'At least one student is required'),
  records: z.array(
    z.object({
      studentId: uuid,
      status: attendanceStatus,
      notes: optionalString,
    }),
  ),
})

export const createClassSchema = z.object({
  name: requiredString,
  year_group: requiredString,
  room_number: optionalString,
  academic_year_id: uuid,
  teacher_id: uuid,
  student_ids: z.array(uuid).default([]),
  // Empty means "from the class name" (defaultGradingScale).
  grading_scale: z
    .union([z.literal(''), z.enum(GRADING_SCALES)])
    .optional()
    .transform((v) => v || undefined),
})

// A class's academic year is fixed once it is created. Deactivation only
// happens via migration, so there is no `active` field on this form.
export const updateClassSchema = createClassSchema.omit({
  academic_year_id: true,
})

export const LEAVING_REASONS = ['left', 'graduated', 'transferred'] as const
export const leavingReason = z.enum(LEAVING_REASONS)
export type LeavingReason = z.infer<typeof leavingReason>
export const LEAVING_REASON_LABELS: Record<
  (typeof LEAVING_REASONS)[number],
  string
> = {
  left: 'Left',
  graduated: 'Graduated',
  transferred: 'Transferred',
}

export const leaverSchema = z.object({ reason: leavingReason })

export const migrationAction = z.enum(['move', 'none', ...LEAVING_REASONS])

const migrateClassBase = {
  source_class_id: uuid,
  student_actions: z.record(uuid, migrationAction),
}

export const migrateClassSchema = z.discriminatedUnion('create_new_class', [
  z.object({
    create_new_class: z.literal('true'),
    ...migrateClassBase,
    name: requiredString,
    year_group: requiredString,
    room_number: optionalString,
    academic_year_id: uuid,
    teacher_id: uuid,
  }),
  z
    .object({
      create_new_class: z.literal('false'),
      ...migrateClassBase,
    })
    .refine((d) => !Object.values(d.student_actions).includes('move'), {
      message: 'Students can only move when a new class is created',
      path: ['student_actions'],
    }),
])

export const updateGuardianSchema = z.object({
  first_name: requiredString,
  last_name: requiredString,
  phone: ukPhone,
  email: optionalEmail,
  // Optional here: this page edits a guardian in isolation and cannot tell
  // whether they are a parent or an emergency contact — that role lives on the
  // student→guardian link, and one person can be both.
  occupation: optionalShortText,
  address_line_1: optionalString,
  address_line_2: optionalString,
  city: optionalString,
  postcode: optionalString,
  notes: optionalString,
})

export const createIncidentSchema = z.object({
  type: incidentType,
  student_id: z.string().uuid('Please select a student.'),
  title: requiredString,
  description: requiredString,
  incident_date: isoDateTime,
  parent_notified: booleanFromString,
  // The form only mounts this input while "parent notified" is ticked, so the
  // key is absent from FormData whenever it is not.
  parent_notified_at: optionalString.optional(),
})

export const updateIncidentSchema = createIncidentSchema.omit({
  student_id: true,
})

export const createLessonPlanSchema = z.object({
  class_id: uuid,
  lesson_date: isoDate,
  description: requiredString.pipe(
    z.string().max(300, 'Description must be 300 characters or less'),
  ),
})

export const updateLessonPlanSchema = z.object({
  lesson_date: isoDate,
  description: requiredString.pipe(
    z.string().max(300, 'Description must be 300 characters or less'),
  ),
})

export const staffAttendanceSchema = z.object({
  staffId: uuid,
  date: isoDate,
  time: isoTime,
})

export const staffSchema = z.object({
  title: shortText,
  first_name: requiredString,
  last_name: requiredString,
  email: emailField,
  role: staffRole,
  display_name: optionalString,
  contact_number: optionalUkPhone,
  personal_email: optionalEmail,
})

/** A new member also needs their first working day. */
export const createStaffSchema = staffSchema.extend({ started_on: isoDate })

const guardianNewBase = z.object({
  mode: z.literal('new'),
  first_name: requiredString,
  last_name: requiredString,
  phone: ukPhone,
  email: optionalEmail.optional(),
  address_line_1: optionalString.optional(),
  address_line_2: optionalString.optional(),
  city: optionalString.optional(),
  postcode: optionalString.optional(),
})

const guardianExistingSchema = z.object({
  mode: z.literal('existing'),
  existing_id: uuid,
})

// Occupation is required of parents/carers but not of emergency contacts, so
// the caller picks the variant matching the slot being filled. Only the 'new'
// branch carries it — reusing an existing guardian never re-collects details.
const guardianNewSchema = guardianNewBase.extend({
  occupation: optionalShortText.optional(),
})

const guardianNewWithOccupationSchema = guardianNewBase.extend({
  occupation: shortText,
})

/** Emergency contact slots — occupation optional. */
export const guardianSchema = z.discriminatedUnion('mode', [
  guardianNewSchema,
  guardianExistingSchema,
])

/** Primary and secondary parent/carer slots — occupation required. */
export const guardianSchemaWithOccupation = z.discriminatedUnion('mode', [
  guardianNewWithOccupationSchema,
  guardianExistingSchema,
])

/** Upper-cased, so `gk-1006` and `GK-1006` are saved as the same code. */
const studentCode = shortText.transform((code) => code.toUpperCase())

const studentBaseSchema = z
  .object({
    student_first_name: requiredString,
    student_last_name: requiredString,
    student_code: studentCode,
    student_date_of_birth: optionalString,
    // Optional for admin data entry: there is a backlog of existing students
    // whose English school is unknown. Required on the public form.
    student_english_school_name: optionalShortText,
    address_guardian_id: optionalString,
    student_address_line_1: optionalString.optional(),
    student_address_line_2: optionalString.optional(),
    student_city: optionalString.optional(),
    student_postcode: optionalString.optional(),
    student_allergies: optionalString,
    student_medical_details: optionalString,
    student_sen_details: optionalString,
    student_notes: optionalString,
    primary_relationship: optionalString,
    has_secondary: booleanFromString,
    secondary_relationship: optionalString.optional(),
    has_contact1: booleanFromString,
    contact1_relationship: optionalString.optional(),
    has_contact2: booleanFromString,
    contact2_relationship: optionalString.optional(),
  })
  .superRefine((data, ctx) => {
    const hasGuardianRef = data.address_guardian_id != null
    const hasOwnAddress = Boolean(
      data.student_address_line_1 && data.student_city && data.student_postcode,
    )
    if (!hasGuardianRef && !hasOwnAddress) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message:
          'Enter an address or select a guardian whose address the student shares',
        path: [],
      })
    }
  })

export const createStudentSchema = studentBaseSchema

export const updateStudentSchema = studentBaseSchema.extend({
  class_ids: z.array(uuid).default([]),
  privacy_notice_read: checkbox,
  first_aid_consent: checkbox,
  email_sms_contact_ack: checkbox,
  photo_video_consent: checkbox,
  home_school_agreement: checkbox,
  may_leave_unaccompanied: checkbox,
  // The student's updated_at when the form loaded; a save is refused once the
  // student has changed since.
  updated_at: optionalString,
})

const registrationContactBase = z.object({
  first_name: shortText,
  last_name: shortText,
  relationship: optionalShortText,
  phone: boundedUkPhone, // guardians.phone is NOT NULL
  email: boundedOptionalEmail,
  same_as_child_address: checkbox,
  address_line_1: optionalAddressText,
  address_line_2: optionalAddressText,
  city: optionalAddressText,
  postcode: optionalAddressText,
})

/** Emergency contact blocks — occupation optional. */
export const registrationContactSchema = registrationContactBase.extend({
  occupation: optionalShortText,
})

/** Primary and secondary parent/carer blocks — occupation required. */
export const registrationParentContactSchema = registrationContactBase.extend({
  occupation: shortText,
})

export const registrationSubmissionSchema = z.object({
  child_first_name: shortText,
  child_last_name: shortText,
  date_of_birth: isoDate,
  preferred_year_group: optionalShortText,
  english_school_name: shortText,
  address_line_1: addressText, // NOT NULL in the table; makes students_address_source_check satisfiable
  address_line_2: optionalAddressText,
  city: addressText,
  postcode: addressText,
  allergies: optionalLongText,
  medical_details: optionalLongText,
  sen_details: optionalLongText,
  // Only rendered on the form once an emergency contact is added.
  collect_authorised: optionalLongText.optional(),
  collect_password: optionalLongText.optional(),
  // Offered only to children aged 12 or over; the action stores false for a
  // younger child.
  may_leave_unaccompanied: checkbox,
  has_secondary: booleanFromString,
  has_contact1: booleanFromString,
  has_contact2: booleanFromString,
  privacy_notice_read: requiredCheckbox(REQUIRED_CONSENT_MESSAGE),
  first_aid_consent: requiredCheckbox(REQUIRED_CONSENT_MESSAGE),
  email_sms_contact_ack: requiredCheckbox(REQUIRED_CONSENT_MESSAGE),
  photo_video_consent: checkbox,
  home_school_agreement: checkbox,
  declaration_name: shortText,
  turnstile_token: requiredString.max(2048),
})

export const approveRegistrationSchema = z.object({
  student_code: studentCode,
  class_id: optionalString.pipe(uuid.nullable()),
  existing_student_id: optionalString.pipe(uuid.nullable()),
  reuse_guardians: checkbox,
})

/** Rejecting a registration or a photo opt-out request. */
export const rejectReasonSchema = z.object({ reason: requiredString })

// ─── Photo consent opt-out ────────────────────────────────────────────────────

export const photoOptOutSchema = z.object({
  child_first_name: shortText,
  child_last_name: shortText,
  date_of_birth: isoDate,
  declaration_name: shortText,
  notes: optionalLongText,
  turnstile_token: requiredString.max(2048),
})

export const applyPhotoOptOutSchema = z.object({
  student_id: uuid,
})

// ─── Finance ─────────────────────────────────────────────────────────────────
// Enum values mirror the CHECK constraints in the finance_payments migration.

export const paymentFunding = z.enum(['kea', 'school', 'volunteer'], {
  message: 'Select how this staff member is paid',
})
export const jobRole = z.enum(
  ['teacher', 'classroom_assistant', 'admin', 'admin_assistant', 'committee'],
  { message: 'Select the role' },
)
export const idType = z.enum([
  'passport',
  'driving_licence',
  'brp',
  'birth_certificate',
  'other',
])
export const dbsLevel = z.enum(['enhanced', 'basic'])
export const paymentPlan = z.enum(['monthly', 'termly', 'yearly', 'custom'])
export const paymentMethod = z.enum(['bank_transfer', 'cash', 'card', 'other'])

const optionalIsoDate = optionalString.pipe(isoDate.nullable())

// Sort codes and account numbers are often typed with dashes or spaces.
const digitsOrNull = z
  .string()
  .transform((v) => v.replace(/[\s-]/g, '') || null)
  .nullable()

export const optionalSortCode = digitsOrNull.pipe(
  z
    .string()
    .regex(/^\d{6}$/, 'Sort code must be 6 digits')
    .nullable(),
)

export const optionalAccountNumber = digitsOrNull.pipe(
  z
    .string()
    .regex(/^\d{8}$/, 'Account number must be 8 digits')
    .nullable(),
)

const MONEY_PATTERN = /^\d{1,8}(\.\d{1,2})?$/
const MONEY_MESSAGE = 'Enter an amount like 100 or 99.50'

export const moneyAmount = requiredString
  .regex(MONEY_PATTERN, MONEY_MESSAGE)
  .transform(Number)

export const optionalMoneyAmount = optionalString.pipe(
  z.string().regex(MONEY_PATTERN, MONEY_MESSAGE).transform(Number).nullable(),
)

const academicYearCode = requiredString
  .transform((v) => v.replace('/', '-'))
  .pipe(
    z.string().regex(/^\d{4}-\d{2}$/, 'Academic year must look like 2025-26'),
  )
  .refine(
    (v) => (Number(v.slice(0, 4)) + 1) % 100 === Number(v.slice(5)),
    'Academic year must be two consecutive years, like 2025-26',
  )

export const academicYearDatesSchema = z
  .object({
    start_date: isoDate,
    end_date: isoDate,
  })
  .refine((d) => d.end_date > d.start_date, {
    message: 'End date must be after the start date',
    path: ['end_date'],
  })

export const academicYearSchema = z
  .object({
    code: academicYearCode,
    start_date: isoDate,
    end_date: isoDate,
  })
  .refine((d) => d.end_date > d.start_date, {
    message: 'End date must be after the start date',
    path: ['end_date'],
  })

type RequiredDetail = [value: unknown, path: string, message: string]

function requireDetails(
  ctx: z.RefinementCtx,
  when: boolean,
  details: RequiredDetail[],
): void {
  if (!when) return
  for (const [value, path, message] of details) {
    if (value === null || value === undefined) {
      ctx.addIssue({ code: 'custom', message, path: [path] })
    }
  }
}

export const staffPayrollSchema = z
  .object({
    payment_funding: paymentFunding,
    job_role: jobRole,
    date_of_birth: optionalIsoDate,
    bank_account_name: optionalShortText,
    bank_sort_code: optionalSortCode,
    bank_account_number: optionalAccountNumber,
    payroll_ref: optionalShortText,
    address_line_1: optionalAddressText,
    address_line_2: optionalAddressText,
    city: optionalAddressText,
    postcode: optionalAddressText,
    national_insurance_number: optionalString,
    id_verified: checkbox,
    id_type: optionalString.pipe(idType.nullable()),
    id_verified_at: optionalIsoDate,
    right_to_work_checked: checkbox,
    right_to_work_checked_at: optionalIsoDate,
    dbs_verified: checkbox,
    dbs_level: optionalString.pipe(dbsLevel.nullable()),
    dbs_update_service: checkbox,
    // Only rendered while the Update Service box is ticked.
    dbs_update_service_number: optionalShortText.optional(),
    dbs_reference: optionalShortText,
    dbs_issue_date: optionalIsoDate,
    dbs_verified_at: optionalIsoDate,
    dbs_renewal_due: optionalIsoDate,
    first_aid_certified: checkbox,
    first_aid_reference: optionalShortText,
    first_aid_issue_date: optionalIsoDate,
    first_aid_verified_at: optionalIsoDate,
    first_aid_expiry_date: optionalIsoDate,
    fire_warden_certified: checkbox,
    fire_warden_reference: optionalShortText,
    fire_warden_issue_date: optionalIsoDate,
    fire_warden_verified_at: optionalIsoDate,
    fire_warden_expiry_date: optionalIsoDate,
  })
  .superRefine((d, ctx) => {
    // Optional in the DB so records made before it was asked for still load.
    requireDetails(ctx, true, [
      [d.date_of_birth, 'date_of_birth', 'Enter the date of birth'],
    ])
    if (d.date_of_birth && d.date_of_birth > todayInSchoolTz()) {
      ctx.addIssue({
        code: 'custom',
        path: ['date_of_birth'],
        message: 'Date of birth cannot be in the future',
      })
    }
    requireDetails(ctx, d.payment_funding !== 'volunteer', [
      [d.payroll_ref, 'payroll_ref', 'Enter the payroll reference'],
    ])
    requireDetails(ctx, d.dbs_update_service, [
      [
        d.dbs_update_service_number,
        'dbs_update_service_number',
        'Enter the Update Service subscription number',
      ],
    ])
    const hasAnyBank = Boolean(
      d.bank_account_name || d.bank_sort_code || d.bank_account_number,
    )
    requireDetails(ctx, hasAnyBank, [
      [
        d.bank_account_name,
        'bank_account_name',
        'Enter the account holder name',
      ],
      [d.bank_sort_code, 'bank_sort_code', 'Enter the sort code'],
      [
        d.bank_account_number,
        'bank_account_number',
        'Enter the account number',
      ],
    ])
    const hasAnyAddress = Boolean(
      d.address_line_1 || d.address_line_2 || d.city || d.postcode,
    )
    requireDetails(ctx, hasAnyAddress, [
      [
        d.address_line_1,
        'address_line_1',
        'Enter the first line of the address',
      ],
      [d.city, 'city', 'Enter the city'],
      [d.postcode, 'postcode', 'Enter the postcode'],
    ])
    requireDetails(ctx, d.id_verified, [
      [d.id_type, 'id_type', 'Select the ID type that was verified'],
      [d.id_verified_at, 'id_verified_at', 'Enter the ID verification date'],
    ])
    requireDetails(ctx, d.right_to_work_checked, [
      [
        d.right_to_work_checked_at,
        'right_to_work_checked_at',
        'Enter the right to work check date',
      ],
    ])
    requireDetails(ctx, d.dbs_verified, [
      [d.dbs_level, 'dbs_level', 'Select the DBS level'],
      [d.dbs_reference, 'dbs_reference', 'Enter the DBS certificate reference'],
      [d.dbs_issue_date, 'dbs_issue_date', 'Enter the DBS issue date'],
      [d.dbs_verified_at, 'dbs_verified_at', 'Enter the DBS verification date'],
    ])
    requireDetails(ctx, d.first_aid_certified, [
      [
        d.first_aid_reference,
        'first_aid_reference',
        'Enter the first aid certificate reference',
      ],
      [
        d.first_aid_issue_date,
        'first_aid_issue_date',
        'Enter the first aid issue date',
      ],
      [
        d.first_aid_verified_at,
        'first_aid_verified_at',
        'Enter the first aid verification date',
      ],
    ])
    requireDetails(ctx, d.fire_warden_certified, [
      [
        d.fire_warden_reference,
        'fire_warden_reference',
        'Enter the fire warden certificate reference',
      ],
      [
        d.fire_warden_issue_date,
        'fire_warden_issue_date',
        'Enter the fire warden issue date',
      ],
      [
        d.fire_warden_verified_at,
        'fire_warden_verified_at',
        'Enter the fire warden verification date',
      ],
    ])
  })
  .transform((d) => ({
    ...d,
    // Only a certificate's renewal is defaulted; a subscription's is entered.
    dbs_renewal_due:
      d.dbs_renewal_due ??
      (d.dbs_issue_date && !d.dbs_update_service
        ? addYears(d.dbs_issue_date, DBS_RENEWAL_YEARS)
        : null),
    dbs_update_service_number: d.dbs_update_service
      ? (d.dbs_update_service_number ?? null)
      : null,
  }))

export const feePlanSchema = z.object({
  name: shortText,
  academic_year_id: uuid,
  full_year_amount: moneyAmount,
  monthly_instalment_amount: moneyAmount,
  termly_instalment_amount: moneyAmount,
  notes: optionalLongText,
  active: checkbox,
  class_ids: z.array(uuid).default([]),
})

export const studentFeeAccountSchema = z
  .object({
    academic_year_id: uuid,
    payment_plan: optionalString.pipe(paymentPlan.nullable()),
    payment_plan_notes: optionalLongText,
    fee_plan_override_id: optionalString.pipe(uuid.nullable()),
    custom_total_amount: optionalMoneyAmount,
    custom_up_to_date: checkbox,
    settled: checkbox,
    settled_note: optionalLongText,
  })
  .superRefine((d, ctx) => {
    requireDetails(ctx, d.payment_plan === 'custom', [
      [
        d.custom_total_amount,
        'custom_total_amount',
        'Enter the agreed total for a custom plan',
      ],
      [
        d.payment_plan_notes,
        'payment_plan_notes',
        'Explain the custom arrangement in the notes',
      ],
    ])
  })
  .transform((d) =>
    d.payment_plan === 'custom'
      ? d
      : { ...d, custom_total_amount: null, custom_up_to_date: false },
  )

export const studentPaymentSchema = z.object({
  amount: moneyAmount.refine((n) => n > 0, 'Amount must be more than £0'),
  payment_date: isoDate,
  academic_year_id: uuid,
  reference: shortText,
  method: paymentMethod,
  notes: optionalLongText,
})

// ─── Helpers ─────────────────────────────────────────────────────────────────

export function extractFormFields(
  formData: FormData,
  arrayFields: string[] = [],
): Record<string, unknown> {
  const obj: Record<string, unknown> = {}
  for (const [key, value] of formData.entries()) {
    if (arrayFields.includes(key)) {
      const arr = obj[key]
      if (Array.isArray(arr)) {
        arr.push(value)
      } else {
        obj[key] = [value]
      }
    } else {
      obj[key] = value
    }
  }
  return obj
}

export function extractGuardianFields(
  formData: FormData,
  prefix: string,
): z.infer<typeof guardianSchema> {
  const mode = formData.get(`${prefix}_mode`) as string
  if (mode === 'existing') {
    return {
      mode: 'existing',
      existing_id: formData.get(`${prefix}_existing_id`) as string,
    }
  }
  return {
    mode: 'new',
    first_name: (formData.get(`${prefix}_first_name`) as string) ?? '',
    last_name: (formData.get(`${prefix}_last_name`) as string) ?? '',
    phone: (formData.get(`${prefix}_phone`) as string) ?? '',
    email: (formData.get(`${prefix}_email`) as string) ?? undefined,
    occupation: (formData.get(`${prefix}_occupation`) as string) ?? undefined,
    address_line_1:
      (formData.get(`${prefix}_address_line_1`) as string) ?? undefined,
    address_line_2:
      (formData.get(`${prefix}_address_line_2`) as string) ?? undefined,
    city: (formData.get(`${prefix}_city`) as string) ?? undefined,
    postcode: (formData.get(`${prefix}_postcode`) as string) ?? undefined,
  }
}

// Mirrors extractGuardianFields: reads `${prefix}_first_name` … `${prefix}_postcode`
export function extractRegistrationContact(
  formData: FormData,
  prefix: string,
): Record<string, unknown> {
  return {
    first_name: (formData.get(`${prefix}_first_name`) as string) ?? '',
    last_name: (formData.get(`${prefix}_last_name`) as string) ?? '',
    relationship: (formData.get(`${prefix}_relationship`) as string) ?? '',
    phone: (formData.get(`${prefix}_phone`) as string) ?? '',
    email: (formData.get(`${prefix}_email`) as string) ?? '',
    occupation: (formData.get(`${prefix}_occupation`) as string) ?? '',
    same_as_child_address:
      (formData.get(`${prefix}_same_as_child_address`) as string | null) ??
      undefined,
    address_line_1: (formData.get(`${prefix}_address_line_1`) as string) ?? '',
    address_line_2: (formData.get(`${prefix}_address_line_2`) as string) ?? '',
    city: (formData.get(`${prefix}_city`) as string) ?? '',
    postcode: (formData.get(`${prefix}_postcode`) as string) ?? '',
  }
}

/** An employment period's dates; an empty last working day leaves it open. */
export const staffEmploymentSchema = z.object({
  started_on: isoDate,
  left_on: optionalIsoDate,
})

/** A leaver coming back: the first working day of their new period. */
export const staffReturnSchema = z.object({ started_on: isoDate })

// ─── Student progress ─────────────────────────────────────────────────────────

/**
 * Any 8-4-4-4-12 hex id, as `isUuid` checks: `uuid` (RFC version bits) would
 * refuse the deterministic seed ids the local and test data use.
 */
const id = z.guid()

const sortOrder = z.coerce
  .number()
  .int('Order must be a whole number')
  .min(0, 'Order must be 0 or more')
  .max(999, 'Order must be 999 or less')

const settingName = requiredString.max(40, 'Must be 40 characters or fewer')

export const behaviourCategorySchema = z.object({
  name: settingName,
  kind: z.enum(BEHAVIOUR_KINDS),
  sort_order: sortOrder,
})

export const progressSkillSchema = z.object({
  name: settingName,
  kind: z.enum(SKILL_KINDS),
  sort_order: sortOrder,
})

/** A point's optional note: trimmed, empty becomes null. */
const pointNote = z
  .string()
  .trim()
  .max(POINT_NOTE_MAX, `Must be ${POINT_NOTE_MAX} characters or fewer`)
  .transform((v) => v || null)
  .nullable()
  .default(null)

/** A grade's optional comment: trimmed, empty becomes null. */
const gradeComment = z
  .string()
  .trim()
  .max(PROGRESS_TEXT_MAX, `Must be ${PROGRESS_TEXT_MAX} characters or fewer`)
  .transform((v) => v || null)
  .nullable()
  .default(null)

export const awardPointsSchema = z.object({
  class_id: id,
  student_ids: z.array(id).min(1, 'Choose at least one student'),
  occurred_on: isoDate,
  category_id: id,
  note: pointNote,
})

export const updatePointSchema = z.object({
  occurred_on: isoDate,
  category_id: id,
  note: pointNote,
})

const gradeValue = z.coerce
  .number({ message: 'Choose a grade' })
  .int('Choose a grade')

export const recordGradeSchema = z.object({
  class_id: id,
  student_id: id,
  skill_id: id,
  assessed_on: isoDate,
  grade: gradeValue,
  comment: gradeComment,
})

export const updateGradeSchema = z.object({
  assessed_on: isoDate,
  grade: gradeValue,
  comment: gradeComment,
})

const noteBody = requiredString.max(
  PROGRESS_TEXT_MAX,
  `Must be ${PROGRESS_TEXT_MAX} characters or fewer`,
)

export const addNoteSchema = z.object({
  class_id: id,
  student_id: id,
  noted_on: isoDate,
  kind: z.enum(NOTE_KINDS),
  body: noteBody,
})

export const updateNoteSchema = z.object({
  noted_on: isoDate,
  kind: z.enum(NOTE_KINDS),
  body: noteBody,
})

export const addTargetSchema = z.object({
  class_id: id,
  student_id: id,
  set_on: isoDate,
  body: noteBody,
})

export const updateTargetSchema = z.object({
  set_on: isoDate,
  body: noteBody,
})

export const targetStatus = z.enum(TARGET_STATUSES)

const shortTitle = requiredString.max(120, 'Must be 120 characters or fewer')

const homeworkDescription = z
  .string()
  .trim()
  .max(PROGRESS_TEXT_MAX, `Must be ${PROGRESS_TEXT_MAX} characters or fewer`)
  .transform((v) => v || null)
  .nullable()
  .default(null)

export const homeworkSchema = z.object({
  title: shortTitle,
  description: homeworkDescription,
  set_on: isoDate,
  due_on: isoDate,
})

export const assessmentSchema = z.object({
  title: shortTitle,
  held_on: isoDate,
  kind: z.enum(ASSESSMENT_KINDS),
  max_mark: z.coerce
    .number({ message: 'Enter the maximum mark' })
    .positive('The maximum mark must be more than 0')
    .max(9999, 'The maximum mark must be 9999 or less'),
})

/** One row of the homework marking sheet; an empty status clears the mark. */
export const homeworkMarksSchema = z
  .array(
    z.object({
      student_id: id,
      status: z.enum(HOMEWORK_STATUSES).nullable(),
      note: z
        .string()
        .trim()
        .max(POINT_NOTE_MAX)
        .nullable()
        .transform((v) => v || null),
    }),
  )
  .max(500)

/** One row of the test marks sheet; no mark, not absent and no comment clears it. */
export const assessmentResultsSchema = z
  .array(
    z.object({
      student_id: id,
      mark: z.number().min(0).max(9999).nullable(),
      absent: z.boolean(),
      comment: z
        .string()
        .trim()
        .max(PROGRESS_TEXT_MAX)
        .nullable()
        .transform((v) => v || null),
    }),
  )
  .max(500)

export const reviewPeriodSchema = z.object({
  name: settingName,
  start_date: isoDate,
  end_date: isoDate,
})
