import { CurriculumExplorerPage } from '@/features/curriculum-explorer/CurriculumExplorer'
import { SpokenCurriculumPlan } from '@/features/lessons/spoken-v2/SpokenCurriculumPlan'
import { explorerRouteOptions } from '@/features/curriculum-explorer/route-options'

export default async function SchoolCurriculumMapPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  if ((await searchParams).curriculum === 'spoken-v2') return <SpokenCurriculumPlan />
  return (
    <CurriculumExplorerPage
      {...explorerRouteOptions(await searchParams)}
      visualStyle="premium"
    />
  )
}
