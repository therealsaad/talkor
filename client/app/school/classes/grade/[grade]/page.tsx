import { notFound, redirect } from 'next/navigation'
import { GradeDashboard } from './grade-dashboard'

type RouteProps = {
  params: Promise<{ grade: string }>
  searchParams: Promise<{ division?: string | string[] }>
}

export default async function GradeDashboardPage({ params, searchParams }: RouteProps) {
  const { grade: gradeParam } = await params
  const grade = Number(gradeParam)
  if (!Number.isInteger(grade) || grade < 0 || grade > 10) notFound()
  if (grade === 0) redirect('/school/kg-management')

  const divisionParam = (await searchParams).division
  const divisionValue = Array.isArray(divisionParam) ? divisionParam[0] : divisionParam
  const division = divisionValue === 'A' || divisionValue === 'B' || divisionValue === 'C' || divisionValue === 'D'
    ? divisionValue
    : undefined

  if (grade === 2) redirect(`/school/class-2-dashboard${division ? `?division=${division}` : ''}`)

  return <GradeDashboard grade={grade} initialDivision={division} />
}
