import DirectionsPreview from '@/features/lessons/grades/class-06/level-02/LevelExperience'
import StoryPreview from '@/features/lessons/grades/class-06/level-01/LevelExperience'
import MarketPreview from '@/features/lessons/grades/class-04/level-02/LevelExperience'
import LikesPreview from '@/features/lessons/grades/class-04/level-01/LevelExperience'
import DescribingPeoplePreview from '@/features/lessons/grades/class-05/level-01/LevelExperience'
import HealthDoctorPreview from '@/features/lessons/grades/class-05/level-02/LevelExperience'
import ShoppingBargainingPreview from '@/features/lessons/grades/class-05/level-03/LevelExperience'
import { ToysPreview } from '@/features/lessons/grades/class-02/level-03/ToysPreview'
import { HomePreview } from '@/features/lessons/grades/class-02/level-02/HomePreview'
import { GreetingsPreview } from '@/features/lessons/grades/class-02/level-01/GreetingsPreview'
import { Class2StaffPreviewGuard } from '@/features/lessons/grades/class-02/Class2StaffPreviewGuard'
import { StaffCurriculumPreviewGuard } from '@/features/lessons/StaffCurriculumPreviewGuard'
import { getStaffPreviewByStoryId } from '@/features/lessons/grade-preview-registry'
import { notFound } from 'next/navigation'
import { HelloAndMePreview } from '@/features/lessons/grades/class-01/level-01/HelloAndMePreview'
import { ColoursPreview } from '@/features/lessons/grades/class-01/level-02/ColoursPreview'

type Division = 'A' | 'B' | 'C' | 'D'
function isDivision(value: string): value is Division {
  return value === 'A' || value === 'B' || value === 'C' || value === 'D'
}

type RouteProps = {
  params: Promise<{ id: string }>
  searchParams: Promise<{ division?: string | string[] }>
}

export default async function SpokenStoryPage({ params, searchParams }: RouteProps) {
  const { id } = await params
  const preview = getStaffPreviewByStoryId(id)
  if (!preview) notFound()

  const divisionParam = (await searchParams).division
  if (Array.isArray(divisionParam) && divisionParam.length !== 1) notFound()
  const divisionValue = Array.isArray(divisionParam) ? divisionParam[0] : divisionParam
  if (divisionValue !== undefined && !isDivision(divisionValue)) notFound()
  const division = divisionValue && isDivision(divisionValue) ? divisionValue : undefined

  if (id === 'spoken-v2-g06-l02') return <DirectionsPreview division={division} />
  if (id === 'spoken-v2-g06-l01') return <StoryPreview division={division} />
  if (id === 'spoken-v2-g04-l02') return <MarketPreview division={division} />
  if (id === 'spoken-v2-g05-l03') return <ShoppingBargainingPreview division={division} />
  if (id === 'spoken-v2-g05-l02') return <HealthDoctorPreview division={division} />
  if (id === 'spoken-v2-g05-l01') return <DescribingPeoplePreview division={division} />
  const lesson = id === 'spoken-v2-g04-l01'
    ? <LikesPreview division={division} />
    : id === 'spoken-v2-g02-l03'
      ? <ToysPreview />
      : id === 'spoken-v2-g02-l02'
        ? <HomePreview />
        : id === 'spoken-v2-g02-l01'
          ? <GreetingsPreview />
          : id === 'spoken-v2-g01-l02'
            ? <ColoursPreview />
            : <HelloAndMePreview />

  if (preview.grade === 4 || preview.grade === 5) return lesson
  if (preview.grade === 2) return <Class2StaffPreviewGuard division={division}>{lesson}</Class2StaffPreviewGuard>
  return <StaffCurriculumPreviewGuard grade={preview.grade} division={division}>{lesson}</StaffCurriculumPreviewGuard>
}
