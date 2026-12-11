import { afterEach, describe, expect, it, vi } from 'vitest'

import {
  uuid,
  requiredString,
  optionalString,
  isoDate,
  isoDateTime,
  isoTime,
  ukPhone,
  optionalEmail,
  staffRole,
  incidentType,
  attendanceStatus,
  booleanFromString,
  checkbox,
  requiredCheckbox,
  submissionStatus,
  registrationStatusFilter,
  registrationsTab,
  createClassSchema,
  updateClassSchema,
  LEAVING_REASONS,
  leavingReason,
  LEAVING_REASON_LABELS,
  leaverSchema,
  migrationAction,
  migrateClassSchema,
  updateGuardianSchema,
  createIncidentSchema,
  updateIncidentSchema,
  createLessonPlanSchema,
  updateLessonPlanSchema,
  staffAttendanceSchema,
  staffSchema,
  createStaffSchema,
  staffEmploymentSchema,
  staffReturnSchema,
  createStudentSchema,
  updateStudentSchema,
  guardianSchema,
  guardianSchemaWithOccupation,
  registrationContactSchema,
  registrationParentContactSchema,
  registrationSubmissionSchema,
  approveRegistrationSchema,
  rejectReasonSchema,
  photoOptOutSchema,
  applyPhotoOptOutSchema,
  extractFormFields,
  extractGuardianFields,
  extractRegistrationContact,
  optionalSortCode,
  optionalAccountNumber,
  moneyAmount,
  optionalMoneyAmount,
  academicYearSchema,
  academicYearDatesSchema,
  staffPayrollSchema,
  feePlanSchema,
  studentFeeAccountSchema,
  studentPaymentSchema,
  SHORT_TEXT_MAX,
  ADDRESS_TEXT_MAX,
  LONG_TEXT_MAX,
  PHONE_MAX,
  EMAIL_MAX,
} from './schemas'

function makeEmailOfLength(length: number): string {
  const domain = '@example.com'
  return 'a'.repeat(length - domain.length) + domain
}

// ─── Field schemas ───────────────────────────────────────────────────────────

describe('uuid', () => {
  it('accepts valid UUIDs', () => {
    expect(uuid.parse('a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11')).toBe(
      'a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11',
    )
  })

  it('rejects invalid UUIDs', () => {
    expect(() => uuid.parse('not-a-uuid')).toThrow()
    expect(() => uuid.parse('')).toThrow()
  })
})

describe('requiredString', () => {
  it('accepts non-empty strings', () => {
    expect(requiredString.parse('hello')).toBe('hello')
  })

  it('trims whitespace', () => {
    expect(requiredString.parse('  hello  ')).toBe('hello')
  })

  it('rejects empty and whitespace-only strings', () => {
    expect(() => requiredString.parse('')).toThrow()
    expect(() => requiredString.parse('   ')).toThrow()
  })
})

describe('optionalString', () => {
  it('returns trimmed string for non-empty values', () => {
    expect(optionalString.parse('  hello  ')).toBe('hello')
  })

  it('returns null for empty strings', () => {
    expect(optionalString.parse('')).toBeNull()
    expect(optionalString.parse('  ')).toBeNull()
  })

  it('accepts null', () => {
    expect(optionalString.parse(null)).toBeNull()
  })
})

describe('isoDate', () => {
  it('accepts YYYY-MM-DD format', () => {
    expect(isoDate.parse('2024-03-08')).toBe('2024-03-08')
  })

  it('rejects invalid formats', () => {
    expect(() => isoDate.parse('08/03/2024')).toThrow()
    expect(() => isoDate.parse('2024-3-8')).toThrow()
    expect(() => isoDate.parse('')).toThrow()
  })
})

describe('isoDateTime', () => {
  it('accepts datetime-local format', () => {
    expect(isoDateTime.parse('2024-03-08T10:30')).toBe('2024-03-08T10:30')
    expect(isoDateTime.parse('2024-03-08T10:30:00')).toBe('2024-03-08T10:30:00')
  })

  it('rejects invalid formats', () => {
    expect(() => isoDateTime.parse('2024-03-08')).toThrow()
    expect(() => isoDateTime.parse('')).toThrow()
  })
})

describe('isoTime', () => {
  it('accepts HH:MM format', () => {
    expect(isoTime.parse('09:30')).toBe('09:30')
  })

  it('rejects invalid formats', () => {
    expect(() => isoTime.parse('9:30')).toThrow()
    expect(() => isoTime.parse('09:30:00')).toThrow()
  })
})

describe('ukPhone', () => {
  it('accepts valid phone formats', () => {
    expect(ukPhone.parse('07700 900000')).toBe('07700 900000')
    expect(ukPhone.parse('+44 7700 900000')).toBe('+44 7700 900000')
    expect(ukPhone.parse('020-7946-0958')).toBe('020-7946-0958')
  })

  it('rejects invalid phone numbers', () => {
    expect(() => ukPhone.parse('abc')).toThrow()
    expect(() => ukPhone.parse('')).toThrow()
    expect(() => ukPhone.parse('123')).toThrow()
  })
})

describe('optionalEmail', () => {
  it('accepts valid emails', () => {
    expect(optionalEmail.parse('test@example.com')).toBe('test@example.com')
  })

  it('returns null for empty strings', () => {
    expect(optionalEmail.parse('')).toBeNull()
  })

  it('rejects invalid emails', () => {
    expect(() => optionalEmail.parse('not-an-email')).toThrow()
  })
})

describe('staffRole', () => {
  it('accepts valid roles', () => {
    expect(staffRole.parse('teacher')).toBe('teacher')
    expect(staffRole.parse('admin')).toBe('admin')
    expect(staffRole.parse('headteacher')).toBe('headteacher')
    expect(staffRole.parse('secretary')).toBe('secretary')
  })

  it('rejects unknown roles', () => {
    expect(() => staffRole.parse('student')).toThrow()
  })
})

describe('incidentType', () => {
  it('accepts valid types', () => {
    expect(incidentType.parse('medical')).toBe('medical')
    expect(incidentType.parse('behaviour')).toBe('behaviour')
    expect(incidentType.parse('other')).toBe('other')
  })

  it('rejects invalid types', () => {
    expect(() => incidentType.parse('unknown')).toThrow()
  })
})

describe('attendanceStatus', () => {
  it('accepts valid statuses', () => {
    expect(attendanceStatus.parse('present')).toBe('present')
    expect(attendanceStatus.parse('absent')).toBe('absent')
    expect(attendanceStatus.parse('late')).toBe('late')
  })

  it('rejects invalid statuses', () => {
    expect(() => attendanceStatus.parse('excused')).toThrow()
  })
})

describe('booleanFromString', () => {
  it('transforms "true" to true', () => {
    expect(booleanFromString.parse('true')).toBe(true)
  })

  it('transforms "false" to false', () => {
    expect(booleanFromString.parse('false')).toBe(false)
  })

  it('rejects non-boolean strings', () => {
    expect(() => booleanFromString.parse('yes')).toThrow()
  })
})

describe('checkbox', () => {
  it('treats "on" as checked', () => {
    expect(checkbox.parse('on')).toBe(true)
  })

  it('treats "true" as checked', () => {
    expect(checkbox.parse('true')).toBe(true)
  })

  it('treats undefined (unticked, absent from FormData) as unchecked', () => {
    expect(checkbox.parse(undefined)).toBe(false)
  })

  it('treats any other value as unchecked', () => {
    expect(checkbox.parse('off')).toBe(false)
  })
})

describe('requiredCheckbox', () => {
  it('accepts a ticked box', () => {
    expect(requiredCheckbox('Required').parse('on')).toBe(true)
  })

  it('rejects an unticked box', () => {
    expect(() => requiredCheckbox('Required').parse(undefined)).toThrow(
      'Required',
    )
  })
})

describe('submissionStatus', () => {
  it('accepts valid statuses', () => {
    expect(submissionStatus.parse('pending')).toBe('pending')
    expect(submissionStatus.parse('actioned')).toBe('actioned')
    expect(submissionStatus.parse('rejected')).toBe('rejected')
  })

  it('rejects unknown statuses', () => {
    expect(() => submissionStatus.parse('archived')).toThrow()
  })
})

describe('registrationStatusFilter', () => {
  it('defaults to pending for undefined, nonsense, or empty string', () => {
    expect(registrationStatusFilter.parse(undefined)).toBe('pending')
    expect(registrationStatusFilter.parse('nonsense')).toBe('pending')
    expect(registrationStatusFilter.parse('')).toBe('pending')
  })

  it('passes through the four valid values', () => {
    expect(registrationStatusFilter.parse('pending')).toBe('pending')
    expect(registrationStatusFilter.parse('actioned')).toBe('actioned')
    expect(registrationStatusFilter.parse('rejected')).toBe('rejected')
    expect(registrationStatusFilter.parse('all')).toBe('all')
  })
})

describe('registrationsTab', () => {
  it('defaults to registrations for anything but the opt-outs tab', () => {
    expect(registrationsTab.parse(undefined)).toBe('registrations')
    expect(registrationsTab.parse('nonsense')).toBe('registrations')
    expect(registrationsTab.parse('photo-opt-outs')).toBe('photo-opt-outs')
  })
})

// ─── Domain schemas ──────────────────────────────────────────────────────────

describe('createClassSchema', () => {
  const valid = {
    name: 'Year 3A',
    year_group: '3',
    room_number: 'R12',
    academic_year_id: 'a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11',
    teacher_id: 'a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11',
    student_ids: ['a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11'],
  }

  it('accepts valid class data', () => {
    const result = createClassSchema.parse(valid)
    expect(result.name).toBe('Year 3A')
  })

  it('allows room_number as an empty string (null transform)', () => {
    const result = createClassSchema.parse({ ...valid, room_number: '' })
    expect(result.room_number).toBeNull()
  })

  it('rejects missing required fields', () => {
    expect(() => createClassSchema.parse({ ...valid, name: '' })).toThrow()
    expect(() =>
      createClassSchema.parse({ ...valid, teacher_id: 'bad' }),
    ).toThrow()
    expect(() =>
      createClassSchema.parse({ ...valid, academic_year_id: 'bad' }),
    ).toThrow()
  })
})

describe('updateClassSchema', () => {
  it('accepts valid class data without an active field', () => {
    const result = updateClassSchema.parse({
      name: 'Year 1',
      year_group: '1',
      room_number: '',
      academic_year_id: 'a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11',
      teacher_id: 'a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11',
      student_ids: [],
    })
    expect(result).not.toHaveProperty('active')
  })

  it('drops the academic year, which cannot change after creation', () => {
    const result = updateClassSchema.parse({
      name: 'Year 1',
      year_group: '1',
      room_number: '',
      academic_year_id: 'a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11',
      teacher_id: 'a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11',
      student_ids: [],
    })
    expect(result).not.toHaveProperty('academic_year_id')
  })
})

describe('leavingReason / LEAVING_REASON_LABELS', () => {
  it('accepts the three known reasons', () => {
    for (const reason of LEAVING_REASONS) {
      expect(leavingReason.parse(reason)).toBe(reason)
    }
  })

  it('rejects an unknown reason', () => {
    expect(() => leavingReason.parse('expelled')).toThrow()
  })

  it('has a label for every reason', () => {
    for (const reason of LEAVING_REASONS) {
      expect(LEAVING_REASON_LABELS[reason]).toBeTruthy()
    }
  })
})

describe('leaverSchema', () => {
  it('accepts a valid reason', () => {
    expect(leaverSchema.parse({ reason: 'graduated' }).reason).toBe('graduated')
  })

  it('rejects a missing reason', () => {
    expect(() => leaverSchema.parse({ reason: '' })).toThrow()
  })
})

describe('migrationAction', () => {
  it('accepts move, none and the leaving reasons', () => {
    for (const action of ['move', 'none', ...LEAVING_REASONS]) {
      expect(migrationAction.parse(action)).toBe(action)
    }
  })

  it('rejects an unknown action', () => {
    expect(() => migrationAction.parse('stay')).toThrow()
  })
})

describe('migrateClassSchema', () => {
  const uuid1 = 'a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11'
  const uuid2 = 'b0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11'

  it('requires new-class details when create_new_class is true', () => {
    const result = migrateClassSchema.parse({
      create_new_class: 'true',
      source_class_id: uuid1,
      student_actions: { [uuid2]: 'move' },
      name: 'Year 2A',
      year_group: '2',
      room_number: '',
      academic_year_id: uuid1,
      teacher_id: uuid1,
    })
    expect(result.create_new_class).toBe('true')
  })

  it('rejects create_new_class true without the new-class fields', () => {
    expect(
      migrateClassSchema.safeParse({
        create_new_class: 'true',
        source_class_id: uuid1,
        student_actions: { [uuid2]: 'move' },
      }).success,
    ).toBe(false)
  })

  it('accepts create_new_class false without new-class fields', () => {
    const result = migrateClassSchema.parse({
      create_new_class: 'false',
      source_class_id: uuid1,
      student_actions: { [uuid2]: 'graduated' },
    })
    expect(result.create_new_class).toBe('false')
  })

  it('rejects a move action when create_new_class is false', () => {
    expect(
      migrateClassSchema.safeParse({
        create_new_class: 'false',
        source_class_id: uuid1,
        student_actions: { [uuid2]: 'move' },
      }).success,
    ).toBe(false)
  })
})

describe('updateGuardianSchema', () => {
  it('treats a blank occupation as null', () => {
    const result = updateGuardianSchema.parse({
      first_name: 'Maria',
      last_name: 'Smith',
      phone: '07700 900000',
      email: '',
      occupation: '',
      address_line_1: '',
      address_line_2: '',
      city: '',
      postcode: '',
      notes: '',
    })
    expect(result.occupation).toBeNull()
  })

  // The guardian edit page is the fourth way an occupation reaches the column,
  // and `guardians.occupation` is bare TEXT — so the bound has to hold here too
  // or this page becomes a hole in the 100-character contract.
  it('enforces the short-text limit on occupation', () => {
    const base = {
      first_name: 'Maria',
      last_name: 'Smith',
      phone: '07700 900000',
      email: '',
      address_line_1: '',
      address_line_2: '',
      city: '',
      postcode: '',
      notes: '',
    }
    expect(() =>
      updateGuardianSchema.parse({
        ...base,
        occupation: 'A'.repeat(SHORT_TEXT_MAX),
      }),
    ).not.toThrow()
    expect(() =>
      updateGuardianSchema.parse({
        ...base,
        occupation: 'A'.repeat(SHORT_TEXT_MAX + 1),
      }),
    ).toThrow('characters or fewer')
  })

  it('accepts valid guardian data', () => {
    const result = updateGuardianSchema.parse({
      first_name: 'Maria',
      last_name: 'Smith',
      phone: '07700 900000',
      email: 'maria@example.com',
      occupation: 'Teacher',
      address_line_1: '123 High Street',
      address_line_2: '',
      city: 'London',
      postcode: 'N1 1AA',
      notes: '',
    })
    expect(result.first_name).toBe('Maria')
    expect(result.address_line_2).toBeNull()
    expect(result.notes).toBeNull()
  })

  it('rejects invalid phone', () => {
    expect(() =>
      updateGuardianSchema.parse({
        first_name: 'A',
        last_name: 'B',
        phone: 'abc',
        email: '',
        address_line_1: '',
        address_line_2: '',
        city: '',
        postcode: '',
        notes: '',
      }),
    ).toThrow()
  })
})

describe('createIncidentSchema', () => {
  const valid = {
    type: 'medical',
    student_id: 'a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11',
    title: 'Fell in playground',
    description: 'Scraped knee',
    incident_date: '2024-03-08T10:30',
    parent_notified: 'true',
    parent_notified_at: '2024-03-08T11:00',
  }

  it('accepts valid incident data', () => {
    const result = createIncidentSchema.parse(valid)
    expect(result.type).toBe('medical')
    expect(result.parent_notified).toBe(true)
  })

  it('rejects invalid incident type', () => {
    expect(() =>
      createIncidentSchema.parse({ ...valid, type: 'unknown' }),
    ).toThrow()
  })

  it('asks for a student when none is selected', () => {
    const result = createIncidentSchema.safeParse({ ...valid, student_id: '' })
    expect(result.success).toBe(false)
    expect(result.error?.issues[0]).toMatchObject({
      path: ['student_id'],
      message: 'Please select a student.',
    })
  })
})

describe('updateIncidentSchema', () => {
  it('does not require student_id', () => {
    const result = updateIncidentSchema.parse({
      type: 'behaviour',
      title: 'Disruption',
      description: 'Disrupted class',
      incident_date: '2024-03-08T10:30',
      parent_notified: 'false',
      parent_notified_at: '',
    })
    expect(result.type).toBe('behaviour')
  })
})

describe('createLessonPlanSchema', () => {
  it('accepts valid lesson plan data', () => {
    const result = createLessonPlanSchema.parse({
      class_id: 'a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11',
      lesson_date: '2024-03-08',
      description: 'Taught Greek alphabet',
    })
    expect(result.description).toBe('Taught Greek alphabet')
  })

  it('rejects description over 300 chars', () => {
    expect(() =>
      createLessonPlanSchema.parse({
        class_id: 'a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11',
        lesson_date: '2024-03-08',
        description: 'x'.repeat(301),
      }),
    ).toThrow()
  })
})

describe('updateLessonPlanSchema', () => {
  it('accepts valid data without class_id', () => {
    const result = updateLessonPlanSchema.parse({
      lesson_date: '2024-03-08',
      description: 'Updated lesson',
    })
    expect(result.lesson_date).toBe('2024-03-08')
  })
})

describe('staffAttendanceSchema', () => {
  it('accepts valid staff attendance data', () => {
    const result = staffAttendanceSchema.parse({
      staffId: 'a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11',
      date: '2024-03-08',
      time: '09:30',
    })
    expect(result.staffId).toBe('a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11')
  })

  it('rejects invalid time format', () => {
    expect(() =>
      staffAttendanceSchema.parse({
        staffId: 'a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11',
        date: '2024-03-08',
        time: '9:30',
      }),
    ).toThrow()
  })
})

describe('staffSchema', () => {
  it('accepts valid staff data', () => {
    const result = staffSchema.parse({
      title: ' Mrs ',
      first_name: 'Jane',
      last_name: 'Smith',
      email: 'jane@school.com',
      role: 'teacher',
      display_name: '',
      contact_number: '',
      personal_email: '',
    })
    expect(result.title).toBe('Mrs')
    expect(result.display_name).toBeNull()
    expect(result.contact_number).toBeNull()
    expect(result.personal_email).toBeNull()
  })

  it('requires a start date for a new member only', () => {
    const fields = {
      title: 'Ms',
      first_name: 'Jane',
      last_name: 'Smith',
      email: 'jane@school.com',
      role: 'teacher',
      display_name: '',
      contact_number: '',
      personal_email: '',
    }
    expect(staffSchema.safeParse(fields).success).toBe(true)
    expect(
      createStaffSchema.parse({ ...fields, started_on: '2026-09-01' })
        .started_on,
    ).toBe('2026-09-01')
    expect(
      createStaffSchema.safeParse({
        title: 'Ms',
        first_name: 'Jane',
        last_name: 'Smith',
        email: 'jane@school.com',
        role: 'teacher',
        display_name: '',
        contact_number: '',
        personal_email: '',
        started_on: '',
      }).success,
    ).toBe(false)
  })

  it('requires a title', () => {
    expect(() =>
      staffSchema.parse({
        title: '',
        first_name: 'Jane',
        last_name: 'Smith',
        email: 'jane@school.com',
        role: 'teacher',
        display_name: '',
        contact_number: '',
        personal_email: '',
      }),
    ).toThrow()
  })

  it('rejects invalid role', () => {
    expect(() =>
      staffSchema.parse({
        title: 'Ms',
        first_name: 'Jane',
        last_name: 'Smith',
        email: 'jane@school.com',
        role: 'principal',
        display_name: '',
        contact_number: '',
        personal_email: '',
      }),
    ).toThrow()
  })
})

describe('staffEmploymentSchema', () => {
  it('takes a start date and an optional last working day', () => {
    expect(
      staffEmploymentSchema.parse({
        started_on: '2026-09-01',
        left_on: '2027-07-20',
      }),
    ).toEqual({ started_on: '2026-09-01', left_on: '2027-07-20' })
    expect(
      staffEmploymentSchema.parse({ started_on: '2026-09-01', left_on: '' })
        .left_on,
    ).toBeNull()
  })

  it('rejects a missing start date or a malformed leaving date', () => {
    expect(
      staffEmploymentSchema.safeParse({ started_on: '', left_on: '' }).success,
    ).toBe(false)
    expect(
      staffEmploymentSchema.safeParse({
        started_on: '2026-09-01',
        left_on: '20/07/2027',
      }).success,
    ).toBe(false)
  })
})

describe('staffReturnSchema', () => {
  it('requires the return date', () => {
    expect(staffReturnSchema.parse({ started_on: '2027-01-04' })).toEqual({
      started_on: '2027-01-04',
    })
    expect(staffReturnSchema.safeParse({ started_on: '' }).success).toBe(false)
  })
})

describe('guardianSchema', () => {
  it('accepts existing guardian mode', () => {
    const result = guardianSchema.parse({
      mode: 'existing',
      existing_id: 'a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11',
    })
    expect(result.mode).toBe('existing')
  })

  it('accepts new guardian mode', () => {
    const result = guardianSchema.parse({
      mode: 'new',
      first_name: 'Maria',
      last_name: 'P',
      phone: '07700 900000',
    })
    expect(result.mode).toBe('new')
  })

  it('rejects new mode with missing required fields', () => {
    expect(() =>
      guardianSchema.parse({
        mode: 'new',
        first_name: '',
        last_name: 'P',
        phone: '07700 900000',
      }),
    ).toThrow()
  })

  it('rejects existing mode with invalid UUID', () => {
    expect(() =>
      guardianSchema.parse({
        mode: 'existing',
        existing_id: 'bad-id',
      }),
    ).toThrow()
  })

  it('accepts new mode without an occupation', () => {
    const result = guardianSchema.parse({
      mode: 'new',
      first_name: 'Uncle',
      last_name: 'Bob',
      phone: '07700 900002',
    })
    expect(result.mode).toBe('new')
  })
})

describe('guardianSchemaWithOccupation', () => {
  const validNew = {
    mode: 'new' as const,
    first_name: 'Maria',
    last_name: 'P',
    phone: '07700 900000',
    occupation: 'Teacher',
  }

  it('accepts new mode with an occupation', () => {
    const result = guardianSchemaWithOccupation.parse(validNew)
    expect(result).toMatchObject({ mode: 'new', occupation: 'Teacher' })
  })

  it('rejects new mode without an occupation', () => {
    const { occupation: _omitted, ...withoutOccupation } = validNew
    expect(() =>
      guardianSchemaWithOccupation.parse(withoutOccupation),
    ).toThrow()
  })

  it('rejects new mode with a blank occupation', () => {
    expect(() =>
      guardianSchemaWithOccupation.parse({ ...validNew, occupation: '   ' }),
    ).toThrow()
  })

  it('enforces the occupation length limit', () => {
    expect(
      guardianSchemaWithOccupation.parse({
        ...validNew,
        occupation: 'A'.repeat(SHORT_TEXT_MAX),
      }),
    ).toBeTruthy()
    expect(() =>
      guardianSchemaWithOccupation.parse({
        ...validNew,
        occupation: 'A'.repeat(SHORT_TEXT_MAX + 1),
      }),
    ).toThrow()
  })

  // Reusing an existing guardian never re-collects their details, so the
  // requirement must not leak onto that branch.
  it('accepts existing mode without an occupation', () => {
    const result = guardianSchemaWithOccupation.parse({
      mode: 'existing',
      existing_id: 'a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11',
    })
    expect(result.mode).toBe('existing')
  })
})

describe('createStudentSchema', () => {
  const validWithOwnAddress = {
    student_first_name: 'Anna',
    student_last_name: 'Smith',
    student_code: 'S001',
    student_date_of_birth: '2015-06-01',
    student_english_school_name: 'St Marys Primary',
    address_guardian_id: '',
    student_address_line_1: '123 High Street',
    student_address_line_2: '',
    student_city: 'London',
    student_postcode: 'N1 1AA',
    student_allergies: '',
    student_medical_details: '',
    student_sen_details: '',
    student_notes: '',
    primary_relationship: 'Mother',
    has_secondary: 'false',
    has_contact1: 'false',
    has_contact2: 'false',
  }

  const validWithGuardianRef = {
    student_first_name: 'Anna',
    student_last_name: 'Smith',
    student_code: 'GK-1001',
    student_date_of_birth: '',
    student_english_school_name: '',
    address_guardian_id: 'primary',
    student_address_line_1: '',
    student_address_line_2: '',
    student_city: '',
    student_postcode: '',
    student_allergies: '',
    student_medical_details: '',
    student_sen_details: '',
    student_notes: '',
    primary_relationship: 'Mother',
    has_secondary: 'false',
    has_contact1: 'false',
    has_contact2: 'false',
  }

  it('accepts student with own address', () => {
    const result = createStudentSchema.parse(validWithOwnAddress)
    expect(result.student_first_name).toBe('Anna')
    expect(result.address_guardian_id).toBeNull()
    expect(result.student_address_line_1).toBe('123 High Street')
  })

  it('accepts a blank english school name and stores it as null', () => {
    const result = createStudentSchema.parse({
      ...validWithOwnAddress,
      student_english_school_name: '',
    })
    expect(result.student_english_school_name).toBeNull()
  })

  it('accepts student with guardian address reference', () => {
    const result = createStudentSchema.parse(validWithGuardianRef)
    expect(result.address_guardian_id).toBe('primary')
    expect(result.student_address_line_1).toBeNull()
  })

  it('rejects when both address_guardian_id and own address are absent', () => {
    expect(() =>
      createStudentSchema.parse({
        ...validWithOwnAddress,
        address_guardian_id: '',
        student_address_line_1: '',
        student_city: '',
        student_postcode: '',
      }),
    ).toThrow('Enter an address or select a guardian')
  })

  it('rejects missing required name fields', () => {
    expect(() =>
      createStudentSchema.parse({
        ...validWithOwnAddress,
        student_first_name: '',
      }),
    ).toThrow()
  })

  it('requires a student code, trimmed', () => {
    expect(
      createStudentSchema.safeParse({
        ...validWithOwnAddress,
        student_code: '  ',
      }).success,
    ).toBe(false)
    expect(
      createStudentSchema.parse({
        ...validWithOwnAddress,
        student_code: ' GK-1001 ',
      }).student_code,
    ).toBe('GK-1001')
  })
})

describe('updateStudentSchema', () => {
  it('requires class_ids array', () => {
    const result = updateStudentSchema.parse({
      updated_at: '2026-10-01 09:30:00.123456+00',
      student_first_name: 'Anna',
      student_last_name: 'Smith',
      student_code: 'GK-1001',
      student_date_of_birth: '',
      student_english_school_name: '',
      address_guardian_id: 'primary',
      student_address_line_1: '',
      student_address_line_2: '',
      student_city: '',
      student_postcode: '',
      student_allergies: '',
      student_medical_details: '',
      student_sen_details: '',
      student_notes: '',
      primary_relationship: 'Mother',
      has_secondary: 'false',
      has_contact1: 'false',
      has_contact2: 'false',
      class_ids: ['a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11'],
    })
    expect(result.class_ids).toHaveLength(1)
  })

  it('parses consent checkboxes, defaulting unticked ones to false', () => {
    const result = updateStudentSchema.parse({
      updated_at: '2026-10-01 09:30:00.123456+00',
      student_first_name: 'Anna',
      student_last_name: 'Smith',
      student_code: 'GK-1001',
      student_date_of_birth: '',
      student_english_school_name: '',
      address_guardian_id: 'primary',
      student_address_line_1: '',
      student_address_line_2: '',
      student_city: '',
      student_postcode: '',
      student_allergies: '',
      student_medical_details: '',
      student_sen_details: '',
      student_notes: '',
      primary_relationship: 'Mother',
      has_secondary: 'false',
      has_contact1: 'false',
      has_contact2: 'false',
      class_ids: [],
      privacy_notice_read: 'on',
    })
    expect(result.privacy_notice_read).toBe(true)
    expect(result.first_aid_consent).toBe(false)
    expect(result.photo_video_consent).toBe(false)
    expect(result.may_leave_unaccompanied).toBe(false)
  })

  it.each([
    ['on', true],
    [undefined, false],
  ] as const)('parses may_leave_unaccompanied %j as %s', (value, expected) => {
    const result = updateStudentSchema.parse({
      updated_at: '2026-10-01 09:30:00.123456+00',
      student_first_name: 'Anna',
      student_last_name: 'Smith',
      student_code: 'GK-1001',
      student_date_of_birth: '',
      student_english_school_name: '',
      address_guardian_id: 'primary',
      student_allergies: '',
      student_medical_details: '',
      student_sen_details: '',
      student_notes: '',
      primary_relationship: 'Mother',
      has_secondary: 'false',
      has_contact1: 'false',
      has_contact2: 'false',
      class_ids: [],
      may_leave_unaccompanied: value,
    })
    expect(result.may_leave_unaccompanied).toBe(expected)
  })

  it('keeps when the form loaded, and requires it', () => {
    const fields = {
      student_first_name: 'Anna',
      student_last_name: 'Smith',
      student_code: 'GK-1001',
      student_date_of_birth: '',
      student_english_school_name: '',
      address_guardian_id: 'primary',
      student_allergies: '',
      student_medical_details: '',
      student_sen_details: '',
      student_notes: '',
      primary_relationship: 'Mother',
      has_secondary: 'false',
      has_contact1: 'false',
      has_contact2: 'false',
      class_ids: [],
    }
    expect(
      updateStudentSchema.parse({
        ...fields,
        updated_at: '2026-10-01 09:30:00.123456+00',
      }).updated_at,
    ).toBe('2026-10-01 09:30:00.123456+00')
    expect(updateStudentSchema.safeParse(fields).success).toBe(false)
  })
})

describe('registrationContactSchema', () => {
  const valid = {
    first_name: 'Petra',
    last_name: 'Pending',
    relationship: 'Mother',
    phone: '07700 900000',
    email: 'petra@example.com',
    occupation: 'Nurse',
    same_as_child_address: 'on',
    address_line_1: '',
    address_line_2: '',
    city: '',
    postcode: '',
  }

  it('accepts valid contact data', () => {
    const result = registrationContactSchema.parse(valid)
    expect(result.first_name).toBe('Petra')
    expect(result.same_as_child_address).toBe(true)
  })

  it('accepts an empty email', () => {
    const result = registrationContactSchema.parse({ ...valid, email: '' })
    expect(result.email).toBeNull()
  })

  // Emergency contacts are not asked for an occupation.
  it('accepts an empty occupation and stores it as null', () => {
    const result = registrationContactSchema.parse({ ...valid, occupation: '' })
    expect(result.occupation).toBeNull()
  })

  it('enforces the occupation length limit', () => {
    expect(() =>
      registrationContactSchema.parse({
        ...valid,
        occupation: 'A'.repeat(SHORT_TEXT_MAX + 1),
      }),
    ).toThrow()
  })

  it('rejects a malformed email', () => {
    expect(() =>
      registrationContactSchema.parse({ ...valid, email: 'not-an-email' }),
    ).toThrow()
  })

  it('rejects missing required fields', () => {
    expect(() =>
      registrationContactSchema.parse({ ...valid, first_name: '' }),
    ).toThrow()
    expect(() =>
      registrationContactSchema.parse({ ...valid, last_name: '' }),
    ).toThrow()
    expect(() =>
      registrationContactSchema.parse({ ...valid, phone: '' }),
    ).toThrow()
  })

  it('enforces length limits on short text and address fields', () => {
    const okName = 'A'.repeat(SHORT_TEXT_MAX)
    const tooLongName = 'A'.repeat(SHORT_TEXT_MAX + 1)
    expect(() =>
      registrationContactSchema.parse({ ...valid, first_name: okName }),
    ).not.toThrow()
    expect(() =>
      registrationContactSchema.parse({ ...valid, first_name: tooLongName }),
    ).toThrow('characters or fewer')

    const okRelationship = 'A'.repeat(SHORT_TEXT_MAX)
    const tooLongRelationship = 'A'.repeat(SHORT_TEXT_MAX + 1)
    expect(() =>
      registrationContactSchema.parse({
        ...valid,
        relationship: okRelationship,
      }),
    ).not.toThrow()
    expect(() =>
      registrationContactSchema.parse({
        ...valid,
        relationship: tooLongRelationship,
      }),
    ).toThrow('characters or fewer')

    const okAddress = 'A'.repeat(ADDRESS_TEXT_MAX)
    const tooLongAddress = 'A'.repeat(ADDRESS_TEXT_MAX + 1)
    expect(() =>
      registrationContactSchema.parse({
        ...valid,
        address_line_1: okAddress,
      }),
    ).not.toThrow()
    expect(() =>
      registrationContactSchema.parse({
        ...valid,
        address_line_1: tooLongAddress,
      }),
    ).toThrow('characters or fewer')
  })

  it('enforces the phone length limit', () => {
    const okPhone = '0'.repeat(PHONE_MAX)
    const tooLongPhone = '0'.repeat(PHONE_MAX + 1)
    expect(() =>
      registrationContactSchema.parse({ ...valid, phone: okPhone }),
    ).not.toThrow()
    expect(() =>
      registrationContactSchema.parse({ ...valid, phone: tooLongPhone }),
    ).toThrow('characters or fewer')
  })

  it('enforces the email length limit', () => {
    const okEmail = makeEmailOfLength(EMAIL_MAX)
    const tooLongEmail = makeEmailOfLength(EMAIL_MAX + 1)
    expect(() =>
      registrationContactSchema.parse({ ...valid, email: okEmail }),
    ).not.toThrow()
    expect(() =>
      registrationContactSchema.parse({ ...valid, email: tooLongEmail }),
    ).toThrow('characters or fewer')
  })
})

describe('registrationParentContactSchema', () => {
  const valid = {
    first_name: 'Petra',
    last_name: 'Pending',
    relationship: 'Mother',
    phone: '07700 900000',
    email: 'petra@example.com',
    occupation: 'Nurse',
    same_as_child_address: 'on',
    address_line_1: '',
    address_line_2: '',
    city: '',
    postcode: '',
  }

  it('accepts a parent contact with an occupation', () => {
    const result = registrationParentContactSchema.parse(valid)
    expect(result.occupation).toBe('Nurse')
  })

  it('rejects a blank occupation', () => {
    expect(() =>
      registrationParentContactSchema.parse({ ...valid, occupation: '' }),
    ).toThrow()
  })

  it('rejects a missing occupation', () => {
    const { occupation: _omitted, ...withoutOccupation } = valid
    expect(() =>
      registrationParentContactSchema.parse(withoutOccupation),
    ).toThrow()
  })

  it('enforces the occupation length limit', () => {
    expect(() =>
      registrationParentContactSchema.parse({
        ...valid,
        occupation: 'A'.repeat(SHORT_TEXT_MAX + 1),
      }),
    ).toThrow()
  })
})

describe('registrationSubmissionSchema', () => {
  const valid = {
    child_first_name: 'Seed',
    child_last_name: 'Pending',
    date_of_birth: '2020-01-15',
    preferred_year_group: 'Year 1',
    english_school_name: 'St Marys Primary',
    address_line_1: '1 Seed St',
    address_line_2: '',
    city: 'London',
    postcode: 'N1 2AA',
    allergies: '',
    medical_details: '',
    sen_details: '',
    collect_authorised: '',
    collect_password: '',
    has_secondary: 'false',
    has_contact1: 'false',
    has_contact2: 'false',
    privacy_notice_read: 'on',
    first_aid_consent: 'on',
    email_sms_contact_ack: 'on',
    photo_video_consent: 'on',
    home_school_agreement: 'on',
    declaration_name: 'Petra Pending',
    turnstile_token: 'token123',
  }

  it('accepts a valid submission', () => {
    const result = registrationSubmissionSchema.parse(valid)
    expect(result.child_first_name).toBe('Seed')
    expect(result.privacy_notice_read).toBe(true)
  })

  it('rejects missing child, address or declaration fields', () => {
    expect(() =>
      registrationSubmissionSchema.parse({ ...valid, child_first_name: '' }),
    ).toThrow()
    expect(() =>
      registrationSubmissionSchema.parse({ ...valid, address_line_1: '' }),
    ).toThrow()
    expect(() =>
      registrationSubmissionSchema.parse({ ...valid, city: '' }),
    ).toThrow()
    expect(() =>
      registrationSubmissionSchema.parse({ ...valid, postcode: '' }),
    ).toThrow()
    expect(() =>
      registrationSubmissionSchema.parse({ ...valid, declaration_name: '' }),
    ).toThrow()
  })

  it.each([
    'privacy_notice_read',
    'first_aid_consent',
    'email_sms_contact_ack',
  ])('rejects an unticked %s with the required-box message', (field) => {
    const result = registrationSubmissionSchema.safeParse({
      ...valid,
      [field]: undefined,
    })
    expect(result.success).toBe(false)
    expect(result.error?.issues).toEqual([
      expect.objectContaining({
        path: [field],
        message:
          'Please tick this box to continue — it is required to register.',
      }),
    ])
  })

  // Required on the public form; the admin schemas keep it optional because
  // there is a backlog of students whose English school is unknown.
  it('rejects a missing english_school_name', () => {
    const { english_school_name: _omitted, ...withoutSchool } = valid
    expect(() => registrationSubmissionSchema.parse(withoutSchool)).toThrow()
  })

  it('rejects a blank english_school_name', () => {
    expect(() =>
      registrationSubmissionSchema.parse({ ...valid, english_school_name: '' }),
    ).toThrow()
  })

  it('enforces the english_school_name length limit', () => {
    expect(() =>
      registrationSubmissionSchema.parse({
        ...valid,
        english_school_name: 'A'.repeat(SHORT_TEXT_MAX + 1),
      }),
    ).toThrow()
  })

  it('allows optional consents to be unticked', () => {
    const result = registrationSubmissionSchema.parse({
      ...valid,
      photo_video_consent: undefined,
      home_school_agreement: undefined,
    })
    expect(result.photo_video_consent).toBe(false)
    expect(result.home_school_agreement).toBe(false)
    expect(result.may_leave_unaccompanied).toBe(false)
  })

  it('parses may_leave_unaccompanied and sen_details', () => {
    const result = registrationSubmissionSchema.parse({
      ...valid,
      may_leave_unaccompanied: 'on',
      sen_details: 'Dyslexia',
    })
    expect(result.may_leave_unaccompanied).toBe(true)
    expect(result.sen_details).toBe('Dyslexia')
  })

  it('stores a blank sen_details as null', () => {
    const result = registrationSubmissionSchema.parse({
      ...valid,
      sen_details: '',
    })
    expect(result.sen_details).toBeNull()
  })

  it('allows collection arrangement fields to be absent from the form', () => {
    const { collect_authorised: _a, collect_password: _p, ...rest } = valid
    const result = registrationSubmissionSchema.parse(rest)
    expect(result.collect_authorised).toBeUndefined()
  })

  it('enforces length limits on short text and address fields', () => {
    const okShort = 'A'.repeat(SHORT_TEXT_MAX)
    const tooLongShort = 'A'.repeat(SHORT_TEXT_MAX + 1)
    expect(() =>
      registrationSubmissionSchema.parse({
        ...valid,
        child_first_name: okShort,
      }),
    ).not.toThrow()
    expect(() =>
      registrationSubmissionSchema.parse({
        ...valid,
        child_first_name: tooLongShort,
      }),
    ).toThrow('characters or fewer')

    const okAddress = 'A'.repeat(ADDRESS_TEXT_MAX)
    const tooLongAddress = 'A'.repeat(ADDRESS_TEXT_MAX + 1)
    expect(() =>
      registrationSubmissionSchema.parse({
        ...valid,
        address_line_1: okAddress,
      }),
    ).not.toThrow()
    expect(() =>
      registrationSubmissionSchema.parse({
        ...valid,
        address_line_1: tooLongAddress,
      }),
    ).toThrow('characters or fewer')
  })

  it('enforces length limits on long text fields', () => {
    const okLong = 'A'.repeat(LONG_TEXT_MAX)
    const tooLongLong = 'A'.repeat(LONG_TEXT_MAX + 1)
    expect(() =>
      registrationSubmissionSchema.parse({ ...valid, allergies: okLong }),
    ).not.toThrow()
    expect(() =>
      registrationSubmissionSchema.parse({ ...valid, allergies: tooLongLong }),
    ).toThrow('characters or fewer')
  })

  it('enforces a 2048-character limit on the turnstile token', () => {
    const okToken = 'a'.repeat(2048)
    const tooLongToken = 'a'.repeat(2049)
    expect(() =>
      registrationSubmissionSchema.parse({
        ...valid,
        turnstile_token: okToken,
      }),
    ).not.toThrow()
    expect(() =>
      registrationSubmissionSchema.parse({
        ...valid,
        turnstile_token: tooLongToken,
      }),
    ).toThrow()
  })
})

describe('approveRegistrationSchema', () => {
  it('turns empty strings into nulls', () => {
    const result = approveRegistrationSchema.parse({
      student_code: 'GK-1001',
      class_id: '',
      existing_student_id: '',
    })
    expect(result.class_id).toBeNull()
    expect(result.existing_student_id).toBeNull()
  })

  it('requires a student code', () => {
    expect(
      approveRegistrationSchema.safeParse({
        student_code: '  ',
        class_id: '',
        existing_student_id: '',
      }).success,
    ).toBe(false)
  })

  it('accepts valid values', () => {
    const result = approveRegistrationSchema.parse({
      student_code: 'S001',
      class_id: 'a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11',
      existing_student_id: 'a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11',
    })
    expect(result.student_code).toBe('S001')
  })

  it('rejects an invalid uuid', () => {
    expect(() =>
      approveRegistrationSchema.parse({
        student_code: 'GK-1001',
        class_id: 'not-a-uuid',
        existing_student_id: '',
      }),
    ).toThrow()
  })

  it('defaults reuse_guardians to false when absent', () => {
    const result = approveRegistrationSchema.parse({
      student_code: 'GK-1001',
      class_id: '',
      existing_student_id: '',
    })
    expect(result.reuse_guardians).toBe(false)
  })

  it('parses "on" as true for reuse_guardians', () => {
    const result = approveRegistrationSchema.parse({
      student_code: 'GK-1001',
      class_id: '',
      existing_student_id: '',
      reuse_guardians: 'on',
    })
    expect(result.reuse_guardians).toBe(true)
  })
})

describe('rejectReasonSchema', () => {
  it('requires a non-blank reason and trims it', () => {
    expect(() => rejectReasonSchema.parse({ reason: '' })).toThrow()
    expect(() => rejectReasonSchema.parse({ reason: '   ' })).toThrow()
    expect(rejectReasonSchema.parse({ reason: ' Duplicate ' }).reason).toBe(
      'Duplicate',
    )
  })
})

describe('photoOptOutSchema', () => {
  const valid = {
    child_first_name: 'Alice',
    child_last_name: 'Student',
    date_of_birth: '2015-06-01',
    declaration_name: 'Gary AliceGuardian',
    notes: '',
    turnstile_token: 'token123',
  }

  it('accepts a valid opt-out request', () => {
    const result = photoOptOutSchema.parse(valid)
    expect(result.child_first_name).toBe('Alice')
    expect(result.notes).toBeNull()
  })

  it('rejects missing required fields', () => {
    expect(() =>
      photoOptOutSchema.parse({ ...valid, child_first_name: '' }),
    ).toThrow()
    expect(() =>
      photoOptOutSchema.parse({ ...valid, declaration_name: '' }),
    ).toThrow()
    expect(() =>
      photoOptOutSchema.parse({ ...valid, date_of_birth: '' }),
    ).toThrow()
  })

  it('enforces length limits on short text fields', () => {
    const okShort = 'A'.repeat(SHORT_TEXT_MAX)
    const tooLongShort = 'A'.repeat(SHORT_TEXT_MAX + 1)
    expect(() =>
      photoOptOutSchema.parse({ ...valid, child_first_name: okShort }),
    ).not.toThrow()
    expect(() =>
      photoOptOutSchema.parse({ ...valid, child_first_name: tooLongShort }),
    ).toThrow('characters or fewer')
  })

  it('enforces the length limit on notes', () => {
    const okLong = 'A'.repeat(LONG_TEXT_MAX)
    const tooLongLong = 'A'.repeat(LONG_TEXT_MAX + 1)
    expect(() =>
      photoOptOutSchema.parse({ ...valid, notes: okLong }),
    ).not.toThrow()
    expect(() =>
      photoOptOutSchema.parse({ ...valid, notes: tooLongLong }),
    ).toThrow('characters or fewer')
  })

  it('enforces a 2048-character limit on the turnstile token', () => {
    const okToken = 'a'.repeat(2048)
    const tooLongToken = 'a'.repeat(2049)
    expect(() =>
      photoOptOutSchema.parse({ ...valid, turnstile_token: okToken }),
    ).not.toThrow()
    expect(() =>
      photoOptOutSchema.parse({ ...valid, turnstile_token: tooLongToken }),
    ).toThrow()
  })
})

describe('applyPhotoOptOutSchema', () => {
  it('requires a valid student uuid', () => {
    expect(
      applyPhotoOptOutSchema.parse({
        student_id: 'a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11',
      }).student_id,
    ).toBe('a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11')
    expect(() =>
      applyPhotoOptOutSchema.parse({ student_id: 'not-a-uuid' }),
    ).toThrow()
    expect(() => applyPhotoOptOutSchema.parse({ student_id: '' })).toThrow()
  })
})

// ─── Helpers ─────────────────────────────────────────────────────────────────

describe('extractFormFields', () => {
  it('extracts single-value fields', () => {
    const fd = new FormData()
    fd.append('name', 'Test')
    fd.append('value', '123')

    const result = extractFormFields(fd)
    expect(result).toEqual({ name: 'Test', value: '123' })
  })

  it('collects array fields into arrays', () => {
    const fd = new FormData()
    fd.append('ids', 'a')
    fd.append('ids', 'b')
    fd.append('ids', 'c')

    const result = extractFormFields(fd, ['ids'])
    expect(result).toEqual({ ids: ['a', 'b', 'c'] })
  })

  it('handles mixed single and array fields', () => {
    const fd = new FormData()
    fd.append('name', 'Test')
    fd.append('tags', 'one')
    fd.append('tags', 'two')

    const result = extractFormFields(fd, ['tags'])
    expect(result).toEqual({ name: 'Test', tags: ['one', 'two'] })
  })
})

describe('extractGuardianFields', () => {
  it('extracts existing guardian fields', () => {
    const fd = new FormData()
    fd.append('primary_mode', 'existing')
    fd.append('primary_existing_id', 'a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11')

    const result = extractGuardianFields(fd, 'primary')
    expect(result).toEqual({
      mode: 'existing',
      existing_id: 'a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11',
    })
  })

  it('extracts new guardian fields', () => {
    const fd = new FormData()
    fd.append('primary_mode', 'new')
    fd.append('primary_first_name', 'Maria')
    fd.append('primary_last_name', 'P')
    fd.append('primary_phone', '07700 900000')
    fd.append('primary_email', 'maria@test.com')
    fd.append('primary_occupation', 'Teacher')

    const result = extractGuardianFields(fd, 'primary')
    expect(result.mode).toBe('new')
    if (result.mode === 'new') {
      expect(result.first_name).toBe('Maria')
      expect(result.email).toBe('maria@test.com')
      expect(result.occupation).toBe('Teacher')
    }
  })

  it('leaves occupation undefined when the field is absent', () => {
    const fd = new FormData()
    fd.append('contact1_mode', 'new')
    fd.append('contact1_first_name', 'Uncle')
    fd.append('contact1_last_name', 'Bob')
    fd.append('contact1_phone', '07700 900002')

    const result = extractGuardianFields(fd, 'contact1')
    if (result.mode === 'new') {
      expect(result.occupation).toBeUndefined()
    }
  })
})

describe('extractRegistrationContact', () => {
  it('maps prefixed fields for a given prefix', () => {
    const fd = new FormData()
    fd.append('secondary_first_name', 'Gary')
    fd.append('secondary_last_name', 'Guardian')
    fd.append('secondary_relationship', 'Father')
    fd.append('secondary_phone', '07700 900001')
    fd.append('secondary_email', 'gary@example.com')
    fd.append('secondary_occupation', 'Chef')
    fd.append('secondary_same_as_child_address', 'on')

    const result = extractRegistrationContact(fd, 'secondary')
    expect(result).toEqual({
      first_name: 'Gary',
      last_name: 'Guardian',
      relationship: 'Father',
      phone: '07700 900001',
      email: 'gary@example.com',
      occupation: 'Chef',
      same_as_child_address: 'on',
      address_line_1: '',
      address_line_2: '',
      city: '',
      postcode: '',
    })
  })

  it('defaults missing fields to empty strings', () => {
    const fd = new FormData()
    const result = extractRegistrationContact(fd, 'contact1')
    expect(result.first_name).toBe('')
    expect(result.same_as_child_address).toBeUndefined()
  })
})

// ─── Finance ─────────────────────────────────────────────────────────────────

describe('optionalSortCode', () => {
  it('strips dashes and spaces', () => {
    expect(optionalSortCode.parse('12-34 56')).toBe('123456')
  })

  it('treats blank as null', () => {
    expect(optionalSortCode.parse('')).toBeNull()
  })

  it('rejects anything other than 6 digits', () => {
    expect(optionalSortCode.safeParse('12345').success).toBe(false)
    expect(optionalSortCode.safeParse('12a456').success).toBe(false)
  })
})

describe('optionalAccountNumber', () => {
  it('accepts 8 digits typed with spaces', () => {
    expect(optionalAccountNumber.parse('1234 5678')).toBe('12345678')
  })

  it('rejects 7 digits', () => {
    expect(optionalAccountNumber.safeParse('1234567').success).toBe(false)
  })
})

describe('moneyAmount', () => {
  it('parses whole and 2dp amounts', () => {
    expect(moneyAmount.parse('100')).toBe(100)
    expect(moneyAmount.parse(' 99.50 ')).toBe(99.5)
  })

  it('rejects more than 2 decimal places, negatives and blanks', () => {
    expect(moneyAmount.safeParse('1.005').success).toBe(false)
    expect(moneyAmount.safeParse('-5').success).toBe(false)
    expect(moneyAmount.safeParse('').success).toBe(false)
  })
})

describe('optionalMoneyAmount', () => {
  it('treats blank as null and parses numbers', () => {
    expect(optionalMoneyAmount.parse('')).toBeNull()
    expect(optionalMoneyAmount.parse('12.5')).toBe(12.5)
  })
})

describe('academicYearSchema', () => {
  const valid = {
    code: '2025/26',
    start_date: '2025-09-01',
    end_date: '2026-08-31',
  }

  it('normalises a slash to a dash in the code', () => {
    expect(academicYearSchema.parse(valid).code).toBe('2025-26')
  })

  it('accepts the century rollover', () => {
    expect(academicYearSchema.parse({ ...valid, code: '2099-00' }).code).toBe(
      '2099-00',
    )
  })

  it('rejects non-consecutive or malformed years', () => {
    expect(
      academicYearSchema.safeParse({ ...valid, code: '2025-27' }).success,
    ).toBe(false)
    expect(
      academicYearSchema.safeParse({ ...valid, code: '2025' }).success,
    ).toBe(false)
  })

  it('rejects an end date that is not after the start date', () => {
    expect(
      academicYearSchema.safeParse({
        ...valid,
        end_date: '2025-09-01',
      }).success,
    ).toBe(false)
  })
})

describe('academicYearDatesSchema', () => {
  it('rejects an end date on or before the start date', () => {
    expect(
      academicYearDatesSchema.safeParse({
        start_date: '2025-09-01',
        end_date: '2025-09-01',
      }).success,
    ).toBe(false)
  })

  it('accepts a valid range', () => {
    const result = academicYearDatesSchema.parse({
      start_date: '2025-09-01',
      end_date: '2026-08-31',
    })
    expect(result.end_date).toBe('2026-08-31')
  })
})

describe('staffPayrollSchema', () => {
  const blank = {
    payment_funding: 'school',
    job_role: 'teacher',
    date_of_birth: '1985-04-12',
    bank_account_name: '',
    bank_sort_code: '',
    bank_account_number: '',
    payroll_ref: 'PR-001',
    address_line_1: '',
    address_line_2: '',
    city: '',
    postcode: '',
    national_insurance_number: '',
    id_type: '',
    id_verified_at: '',
    right_to_work_checked_at: '',
    dbs_level: '',
    dbs_reference: '',
    dbs_issue_date: '',
    dbs_verified_at: '',
    dbs_renewal_due: '',
    dbs_update_service_number: '',
    first_aid_reference: '',
    first_aid_issue_date: '',
    first_aid_verified_at: '',
    first_aid_expiry_date: '',
    fire_warden_reference: '',
    fire_warden_issue_date: '',
    fire_warden_verified_at: '',
    fire_warden_expiry_date: '',
  }

  function messages(input: Record<string, unknown>): string[] {
    const result = staffPayrollSchema.safeParse(input)
    return result.success ? [] : result.error.issues.map((i) => i.message)
  }

  it('accepts a minimal record with funding, payroll reference, role and date of birth', () => {
    const result = staffPayrollSchema.parse(blank)
    expect(result.payment_funding).toBe('school')
    expect(result.job_role).toBe('teacher')
    expect(result.date_of_birth).toBe('1985-04-12')
    expect(result.id_verified).toBe(false)
    expect(result.bank_sort_code).toBeNull()
    expect(result.dbs_update_service_number).toBeNull()
    expect(result.dbs_renewal_due).toBeNull()
  })

  it('requires payment funding', () => {
    expect(messages({ ...blank, payment_funding: '' })).toEqual([
      'Select how this staff member is paid',
    ])
  })

  it('requires the role and rejects an unknown one', () => {
    expect(messages({ ...blank, job_role: '' })).toEqual(['Select the role'])
    expect(messages({ ...blank, job_role: 'headteacher' })).toEqual([
      'Select the role',
    ])
  })

  it('requires the date of birth', () => {
    expect(messages({ ...blank, date_of_birth: '' })).toEqual([
      'Enter the date of birth',
    ])
  })

  describe('date of birth in the future', () => {
    afterEach(() => {
      vi.useRealTimers()
    })

    it('rejects a date after today in the school timezone', () => {
      vi.useFakeTimers({ toFake: ['Date'] })
      vi.setSystemTime(new Date('2026-11-27T12:00:00Z'))
      expect(messages({ ...blank, date_of_birth: '2026-11-28' })).toEqual([
        'Date of birth cannot be in the future',
      ])
      expect(messages({ ...blank, date_of_birth: '2062-04-12' })).toEqual([
        'Date of birth cannot be in the future',
      ])
    })

    it('accepts today', () => {
      vi.useFakeTimers({ toFake: ['Date'] })
      vi.setSystemTime(new Date('2026-11-27T12:00:00Z'))
      expect(messages({ ...blank, date_of_birth: '2026-11-27' })).toEqual([])
    })
  })

  it.each(['kea', 'school'])(
    'requires the payroll reference when funded by %s',
    (payment_funding) => {
      expect(messages({ ...blank, payment_funding, payroll_ref: '' })).toEqual([
        'Enter the payroll reference',
      ])
    },
  )

  it('does not require the payroll reference for a volunteer', () => {
    const result = staffPayrollSchema.parse({
      ...blank,
      payment_funding: 'volunteer',
      payroll_ref: '',
    })
    expect(result.payment_funding).toBe('volunteer')
    expect(result.payroll_ref).toBeNull()
  })

  it('treats the subscription number as optional on the Update Service', () => {
    const withoutNumber = staffPayrollSchema.parse({
      ...blank,
      dbs_update_service: 'on',
    })
    expect(withoutNumber.dbs_update_service).toBe(true)
    expect(withoutNumber.dbs_update_service_number).toBeNull()

    const result = staffPayrollSchema.parse({
      ...blank,
      dbs_update_service: 'on',
      dbs_update_service_number: ' C001234567 ',
      dbs_renewal_due: '2027-03-01',
    })
    expect(result.dbs_update_service_number).toBe('C001234567')
    expect(result.dbs_renewal_due).toBe('2027-03-01')
  })

  it('does not default the renewal date on the Update Service', () => {
    const result = staffPayrollSchema.parse({
      ...blank,
      dbs_update_service: 'on',
      dbs_update_service_number: 'C0001',
      dbs_issue_date: '2025-09-01',
    })
    expect(result.dbs_renewal_due).toBeNull()
  })

  it('accepts a form with no subscription number field', () => {
    const { dbs_update_service_number: _omitted, ...withoutField } = blank
    expect(
      staffPayrollSchema.parse(withoutField).dbs_update_service_number,
    ).toBeNull()
    const enrolled = staffPayrollSchema.parse({
      ...withoutField,
      dbs_update_service: 'on',
      dbs_renewal_due: '2027-03-01',
    })
    expect(enrolled.dbs_update_service).toBe(true)
    expect(enrolled.dbs_update_service_number).toBeNull()
  })

  it('drops the subscription number when not on the Update Service', () => {
    const result = staffPayrollSchema.parse({
      ...blank,
      dbs_update_service_number: 'C001234567',
    })
    expect(result.dbs_update_service_number).toBeNull()
  })

  it('accepts enhanced and basic DBS levels only', () => {
    expect(
      staffPayrollSchema.parse({ ...blank, dbs_level: 'basic' }).dbs_level,
    ).toBe('basic')
    expect(
      staffPayrollSchema.safeParse({ ...blank, dbs_level: 'standard' }).success,
    ).toBe(false)
  })

  it('requires all bank fields once one is entered', () => {
    expect(messages({ ...blank, bank_sort_code: '123456' })).toEqual([
      'Enter the account holder name',
      'Enter the account number',
    ])
  })

  it('requires line 1, city and postcode once any address field is entered', () => {
    expect(messages({ ...blank, address_line_2: 'Flat 2' })).toEqual([
      'Enter the first line of the address',
      'Enter the city',
      'Enter the postcode',
    ])
  })

  it('accepts a complete address and trims it', () => {
    const result = staffPayrollSchema.parse({
      ...blank,
      address_line_1: ' 1 High Street ',
      city: 'London',
      postcode: 'N1 1AA',
    })
    expect(result).toMatchObject({
      address_line_1: '1 High Street',
      address_line_2: null,
      city: 'London',
      postcode: 'N1 1AA',
    })
  })

  it('stores the National Insurance number as entered, trimmed', () => {
    const result = staffPayrollSchema.parse({
      ...blank,
      national_insurance_number: ' ab 12 34 56 c ',
    })
    expect(result.national_insurance_number).toBe('ab 12 34 56 c')
    expect(staffPayrollSchema.parse(blank).national_insurance_number).toBeNull()
  })

  it('requires ID details when ID is verified', () => {
    expect(messages({ ...blank, id_verified: 'on' })).toEqual([
      'Select the ID type that was verified',
      'Enter the ID verification date',
    ])
  })

  it('requires a date when right to work is checked', () => {
    expect(messages({ ...blank, right_to_work_checked: 'on' })).toEqual([
      'Enter the right to work check date',
    ])
  })

  it('requires DBS details when DBS is verified', () => {
    expect(messages({ ...blank, dbs_verified: 'on' })).toHaveLength(4)
  })

  it('requires first aid and fire warden details when certified', () => {
    expect(
      messages({
        ...blank,
        first_aid_certified: 'on',
        fire_warden_certified: 'on',
      }),
    ).toHaveLength(6)
  })

  it('defaults DBS renewal to 3 years after issue', () => {
    const result = staffPayrollSchema.parse({
      ...blank,
      dbs_verified: 'on',
      dbs_level: 'enhanced',
      dbs_reference: '001234567890',
      dbs_issue_date: '2025-09-01',
      dbs_verified_at: '2025-09-10',
    })
    expect(result.dbs_renewal_due).toBe('2028-09-01')
  })

  it('keeps an explicit DBS renewal date', () => {
    const result = staffPayrollSchema.parse({
      ...blank,
      dbs_issue_date: '2025-09-01',
      dbs_renewal_due: '2026-09-01',
    })
    expect(result.dbs_renewal_due).toBe('2026-09-01')
  })

  it('rejects an unknown ID type', () => {
    expect(
      staffPayrollSchema.safeParse({ ...blank, id_type: 'library_card' })
        .success,
    ).toBe(false)
  })
})

describe('feePlanSchema', () => {
  const valid = {
    name: 'Standard',
    academic_year_id: 'a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11',
    full_year_amount: '800',
    monthly_instalment_amount: '100',
    termly_instalment_amount: '266.67',
    notes: '',
    active: 'on',
    class_ids: ['a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11'],
  }

  it('parses amounts and keeps the year id and class ids', () => {
    expect(feePlanSchema.parse(valid)).toEqual({
      name: 'Standard',
      academic_year_id: 'a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11',
      full_year_amount: 800,
      monthly_instalment_amount: 100,
      termly_instalment_amount: 266.67,
      notes: null,
      active: true,
      class_ids: ['a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11'],
    })
  })

  it('defaults class ids to empty and active to false when unticked', () => {
    const { class_ids: _ids, active: _active, ...rest } = valid
    const result = feePlanSchema.parse(rest)
    expect(result.class_ids).toEqual([])
    expect(result.active).toBe(false)
  })

  it('rejects an invalid class id', () => {
    expect(
      feePlanSchema.safeParse({ ...valid, class_ids: ['nope'] }).success,
    ).toBe(false)
  })

  it('rejects an invalid academic year id', () => {
    expect(
      feePlanSchema.safeParse({ ...valid, academic_year_id: 'nope' }).success,
    ).toBe(false)
  })
})

describe('studentFeeAccountSchema', () => {
  const base = {
    academic_year_id: 'a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11',
    payment_plan: 'monthly',
    payment_plan_notes: '',
    fee_plan_override_id: '',
    custom_total_amount: '250',
    custom_up_to_date: 'on',
    settled: '',
    settled_note: '',
  }

  it('clears custom fields for a non-custom plan', () => {
    expect(studentFeeAccountSchema.parse(base)).toEqual({
      academic_year_id: 'a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11',
      payment_plan: 'monthly',
      payment_plan_notes: null,
      fee_plan_override_id: null,
      custom_total_amount: null,
      custom_up_to_date: false,
      settled: false,
      settled_note: null,
    })
  })

  it('accepts the settled flag and note', () => {
    const result = studentFeeAccountSchema.parse({
      ...base,
      settled: 'on',
      settled_note: 'Written off',
    })
    expect(result.settled).toBe(true)
    expect(result.settled_note).toBe('Written off')
  })

  it('allows no plan at all', () => {
    const result = studentFeeAccountSchema.parse({ ...base, payment_plan: '' })
    expect(result.payment_plan).toBeNull()
  })

  it('keeps custom fields for a custom plan', () => {
    const result = studentFeeAccountSchema.parse({
      ...base,
      payment_plan: 'custom',
      payment_plan_notes: 'Two payments agreed with head',
    })
    expect(result.custom_total_amount).toBe(250)
    expect(result.custom_up_to_date).toBe(true)
  })

  it('requires a total and notes for a custom plan', () => {
    const result = studentFeeAccountSchema.safeParse({
      ...base,
      payment_plan: 'custom',
      custom_total_amount: '',
    })
    expect(result.success).toBe(false)
    expect(result.error?.issues.map((i) => i.message)).toEqual([
      'Enter the agreed total for a custom plan',
      'Explain the custom arrangement in the notes',
    ])
  })
})

describe('studentPaymentSchema', () => {
  const valid = {
    amount: '100',
    payment_date: '2025-09-01',
    academic_year_id: 'a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11',
    reference: 'HSHB-ALICE',
    method: 'bank_transfer',
    notes: '',
  }

  it('accepts a valid payment', () => {
    expect(studentPaymentSchema.parse(valid)).toEqual({
      amount: 100,
      payment_date: '2025-09-01',
      academic_year_id: 'a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11',
      reference: 'HSHB-ALICE',
      method: 'bank_transfer',
      notes: null,
    })
  })

  it('rejects a zero amount', () => {
    expect(
      studentPaymentSchema.safeParse({ ...valid, amount: '0' }).error?.issues[0]
        .message,
    ).toBe('Amount must be more than £0')
  })

  it('requires a reference and a known method', () => {
    expect(
      studentPaymentSchema.safeParse({ ...valid, reference: '' }).success,
    ).toBe(false)
    expect(
      studentPaymentSchema.safeParse({ ...valid, method: 'cheque' }).success,
    ).toBe(false)
  })
})
