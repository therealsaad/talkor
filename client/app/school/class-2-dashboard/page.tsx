import { redirect } from 'next/navigation'

type Class2RouteProps = {
  searchParams: Promise<{ division?: string | string[] }>
}

export default async function Class2DashboardPage({ searchParams }: Class2RouteProps) {
  const divisionParam = (await searchParams).division
  const divisionValue = Array.isArray(divisionParam) ? divisionParam[0] : divisionParam
  const division = divisionValue === 'A' || divisionValue === 'B' || divisionValue === 'C' || divisionValue === 'D'
    ? divisionValue
    : undefined

  redirect(`/school/classes/grade/2${division ? `?division=${division}` : ''}`)
}
