import { getAssessmentsForClass, type ProgressClass } from '@/db'
import { canEditEntry, type ProgressActor } from '@/lib/progressAccess'

import AssessmentsPanel from './AssessmentsPanel'

/** The Tests tab: every test the class sat, with its average. */
export default async function AssessmentsTab({
  cls,
  actor,
  currentYearId,
  today,
  range,
  canRecord,
}: {
  cls: ProgressClass
  actor: ProgressActor
  currentYearId: string
  today: string
  range: { min: string; max: string } | null
  canRecord: boolean
}): Promise<React.ReactElement> {
  const assessments = await getAssessmentsForClass(cls.id)
  return (
    <AssessmentsPanel
      classId={cls.id}
      canRecord={canRecord}
      range={range}
      assessments={assessments.map((a) => ({
        ...a,
        can_delete: canEditEntry(
          actor,
          { ...a, date: a.held_on },
          cls,
          currentYearId,
          today,
        ),
      }))}
    />
  )
}
