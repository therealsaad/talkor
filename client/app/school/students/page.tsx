import { StudentManagementPage } from './student-management-page'

export default async function Page({ searchParams }: { searchParams: Promise<{ grade?: string | string[]; division?: string | string[] }> }) {
  const params = await searchParams
  const gradeParam = Array.isArray(params.grade) ? params.grade[0] : params.grade
  const divisionParam = Array.isArray(params.division) ? params.division[0] : params.division
  const grade = Number(gradeParam)
  const division = divisionParam === 'A' || divisionParam === 'B' || divisionParam === 'C' || divisionParam === 'D'
    ? divisionParam
    : undefined
  return (
    <StudentManagementPage
      initialGradeFilter={Number.isInteger(grade) && grade >= 0 && grade <= 10 ? grade : undefined}
      initialDivisionFilter={grade >= 1 && grade <= 10 ? division : undefined}
    />
  )
}
