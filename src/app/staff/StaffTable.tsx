import type { ReactElement } from 'react'

import SimpleGrid from '@/components/grid/SimpleGrid'
import PermissionedLink from '@/components/PermissionedLink'
import type { getAllStaffWithClasses } from '@/db'
import { sortClasses } from '@/lib/classes'
import type { GridColumn, StackedRowSpec } from '@/lib/grid/columns'
import { rowLink } from '@/lib/grid/styles'
import { formatCalendarDate } from '@/lib/datetime'
import { canSeeAllData } from '@/lib/permissions'
import { roleLabels } from '@/lib/roleLabels'
import { hasLeft } from '@/lib/staffLeavers'
import type { StaffRole } from '@/types/next-auth'

export type StaffMember = Awaited<
  ReturnType<typeof getAllStaffWithClasses>
>[number]

type StaffClass = { id: string; name: string; room_number: string | null }

type Props = {
  staff: StaffMember[]
  canEdit: boolean
  canSeeContact: boolean
  role: StaffRole
  /** Today in the school's timezone: tells a leaver from someone serving notice. */
  today: string
}

function classesOf(member: StaffMember): StaffClass[] {
  return sortClasses((member.classes as StaffClass[] | null) ?? [])
}

/** "Left …" for a leaver, "Leaving …" for someone serving notice. */
function leavingText(member: StaffMember, today: string): string | null {
  if (member.left_on === null) return null
  const verb = hasLeft(member.left_on, today) ? 'Left' : 'Leaving'
  return `${verb} ${formatCalendarDate(member.left_on)}`
}

function classesText(member: StaffMember): string {
  const classes = classesOf(member)
  return classes.length > 0 ? classes.map((c) => c.name).join(', ') : '—'
}

function roomText(member: StaffMember): string {
  const classes = classesOf(member)
  return classes.length > 0
    ? classes.map((c) => c.room_number ?? '—').join(', ')
    : '—'
}

export default function StaffTable({
  staff,
  canEdit,
  canSeeContact,
  role,
  today,
}: Props): ReactElement {
  const showDisabled = canEdit === false && canSeeAllData(role)
  const showActions = canEdit || canSeeAllData(role)
  const anyLeavers = staff.some((m) => m.left_on !== null)

  const editAction = (member: StaffMember): ReactElement => (
    <PermissionedLink
      href={`/staff/${member.id}/edit`}
      allowed={canEdit}
      showDisabled={showDisabled}
      disabledReason="You don't have permission to edit staff"
    >
      Edit
    </PermissionedLink>
  )

  const columns: GridColumn<StaffMember>[] = [
    { id: 'title', header: 'Title', cell: (m) => m.title },
    {
      id: 'first_name',
      header: 'First name',
      primary: true,
      cell: (m) => m.first_name,
    },
    {
      id: 'last_name',
      header: 'Last name',
      primary: true,
      cell: (m) => m.last_name,
    },
    {
      id: 'display_name',
      header: 'Display name',
      cell: (m) => m.display_name ?? '—',
    },
    {
      id: 'role',
      header: 'Role',
      cell: (m) => roleLabels[m.role as StaffRole] ?? m.role,
    },
    {
      id: 'email',
      header: 'Email',
      cell: (m) => (
        <a href={`mailto:${m.email}`} className={rowLink}>
          {m.email}
        </a>
      ),
    },
    ...(canSeeContact
      ? [
          {
            id: 'contact',
            header: 'Contact',
            cell: (m: StaffMember) =>
              m.contact_number ? (
                <a href={`tel:${m.contact_number}`} className={rowLink}>
                  {m.contact_number}
                </a>
              ) : (
                '—'
              ),
          },
          {
            id: 'personal_email',
            header: 'Personal Email',
            cell: (m: StaffMember) =>
              m.personal_email ? (
                <a href={`mailto:${m.personal_email}`} className={rowLink}>
                  {m.personal_email}
                </a>
              ) : (
                '—'
              ),
          },
        ]
      : []),
    { id: 'class', header: 'Class', cell: (m) => classesText(m) },
    { id: 'room', header: 'Room', cell: (m) => roomText(m) },
    ...(anyLeavers
      ? [
          {
            id: 'left',
            header: 'Leaving',
            className: 'whitespace-nowrap',
            cell: (m: StaffMember) => leavingText(m, today) ?? '—',
          },
        ]
      : []),
    ...(showActions
      ? [{ id: 'actions', header: 'Actions', cell: editAction }]
      : []),
  ]

  const stacked: StackedRowSpec<StaffMember> = {
    title: (m) => `${m.title} ${m.first_name} ${m.last_name}`,
    titleAside: showActions ? editAction : undefined,
    details: (m) => [
      m.display_name ?? '—',
      roleLabels[m.role as StaffRole] ?? m.role,
      <a key="email" href={`mailto:${m.email}`} className={rowLink}>
        {m.email}
      </a>,
      classesText(m),
      roomText(m),
      ...(m.left_on === null ? [] : [leavingText(m, today)]),
      ...(canSeeContact
        ? [
            m.contact_number ? (
              <a
                key="contact"
                href={`tel:${m.contact_number}`}
                className={rowLink}
              >
                {m.contact_number}
              </a>
            ) : (
              '—'
            ),
            m.personal_email ? (
              <a
                key="personal_email"
                href={`mailto:${m.personal_email}`}
                className={rowLink}
              >
                {m.personal_email}
              </a>
            ) : (
              '—'
            ),
          ]
        : []),
    ],
  }

  return (
    <SimpleGrid
      columns={columns}
      rows={staff}
      getRowKey={(m) => m.id}
      mobile="stacked"
      stacked={stacked}
    />
  )
}
