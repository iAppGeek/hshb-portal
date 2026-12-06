import { type Metadata } from 'next'

import { requireRouteAccess } from '@/auth/require'
import { getBehaviourCategories, getProgressSkills } from '@/db'

import PageHeader from '../../_components/PageHeader'
import SectionCard from '../../_components/SectionCard'

import {
  deleteSettingAction,
  saveSettingAction,
  setSettingActiveAction,
} from './actions'
import SettingsList from './SettingsList'

export const metadata: Metadata = { title: 'Progress settings' }

const CATEGORY_KINDS = [
  { value: 'positive', label: 'Positive' },
  { value: 'negative', label: 'Needs work' },
]

const SKILL_KINDS = [
  { value: 'attainment', label: 'Attainment' },
  { value: 'effort', label: 'Effort' },
]

export default async function ProgressSettingsPage(): Promise<React.ReactElement> {
  await requireRouteAccess('/progress/settings')
  const [categories, skills] = await Promise.all([
    getBehaviourCategories(),
    getProgressSkills(),
  ])

  return (
    <div className="max-w-4xl">
      <PageHeader
        title="Progress settings"
        subtitle="Anything already used is archived rather than deleted, so past entries keep their names."
        backHref="/progress"
        backLabel="Progress"
      />
      <div className="space-y-6">
        <SectionCard title="Behaviour categories">
          <SettingsList
            noun="category"
            rows={categories}
            kinds={CATEGORY_KINDS}
            save={saveSettingAction.bind(null, 'category')}
            setActive={setSettingActiveAction.bind(null, 'category')}
            remove={deleteSettingAction.bind(null, 'category')}
          />
        </SectionCard>
        <SectionCard title="Skills">
          <p className="px-6 pt-4 text-sm text-gray-500">
            Attainment skills are graded on each class&apos;s grading scale;
            effort is always graded Requires improvement, Meets expectations or
            Exceeds expectations.
          </p>
          <SettingsList
            noun="skill"
            rows={skills}
            kinds={SKILL_KINDS}
            save={saveSettingAction.bind(null, 'skill')}
            setActive={setSettingActiveAction.bind(null, 'skill')}
            remove={deleteSettingAction.bind(null, 'skill')}
          />
        </SectionCard>
      </div>
    </div>
  )
}
