import { getHomeworkForClass, type ProgressClass } from '@/db'
import { canEditEntry, type ProgressActor } from '@/lib/progressAccess'

import HomeworkPanel from './HomeworkPanel'

/** The Homework tab: everything set for the class, with "x of y done". */
export default async function HomeworkTab({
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
  const homework = await getHomeworkForClass(cls.id)
  return (
    <HomeworkPanel
      classId={cls.id}
      canRecord={canRecord}
      range={range}
      yearEnd={cls.year.end_date}
      homework={homework.map((h) => ({
        ...h,
        can_delete: canEditEntry(
          actor,
          { ...h, date: h.set_on },
          cls,
          currentYearId,
          today,
        ),
      }))}
    />
  )
}
