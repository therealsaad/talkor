import type { ClassroomAllocationView } from '@/services/school-service'

export type ClassDivision = 'A' | 'B' | 'C' | 'D'
export const CLASS_DIVISIONS: ClassDivision[] = ['A', 'B', 'C', 'D']

export function classDirectorySummaryForGrade(
  allocation: ClassroomAllocationView,
  grade: number,
) {
  const sections = allocation.sections.filter((section) => section.grade === grade)
  const teachers = allocation.teachers.filter((teacher) =>
    teacher.assignedClasses.some((assignment) => assignment.grade === grade),
  )

  return {
    activeStudentCount: sections.reduce((total, section) => total + section.activeStudentCount, 0),
    configuredDivisions: configuredDivisionsForGrade(allocation, grade),
    teachers,
  }
}

export function divisionSummaryForGrade(
  allocation: ClassroomAllocationView,
  grade: number,
  division: ClassDivision,
) {
  const sections = allocation.sections.filter(
    (section) => section.grade === grade && section.division === division,
  )
  const teachers = allocation.teachers.filter((teacher) =>
    teacher.assignedClasses.some((assignment) =>
      assignment.grade === grade && (!assignment.division || assignment.division === division),
    ),
  )

  return {
    activeStudentCount: sections.reduce((total, section) => total + section.activeStudentCount, 0),
    teachers,
    isConfigured: configuredDivisionsForGrade(allocation, grade).includes(division),
  }
}

export function configuredDivisionsForGrade(
  allocation: ClassroomAllocationView,
  grade: number,
): ClassDivision[] {
  if (Array.isArray(allocation.classDivisions)) {
    return Array.from(new Set(
      allocation.classDivisions
        .filter((record) => record.grade === grade && CLASS_DIVISIONS.includes(record.division))
        .map((record) => record.division),
    )).sort()
  }

  const divisions = new Set<ClassDivision>()

  for (const section of allocation.sections) {
    if (section.grade === grade && section.division) divisions.add(section.division)
  }
  for (const teacher of allocation.teachers) {
    for (const assignment of teacher.assignedClasses) {
      if (assignment.grade === grade && assignment.division) divisions.add(assignment.division)
    }
  }

  return Array.from(divisions).sort()
}

export function resolveConfiguredDivision(
  selected: ClassDivision | '',
  configured: ClassDivision[],
): ClassDivision | '' {
  return selected && configured.includes(selected) ? selected : ''
}

export function unassignedStudentCountForGrade(
  allocation: ClassroomAllocationView,
  grade: number,
): number {
  return allocation.sections
    .filter((section) => section.grade === grade && section.division === null)
    .reduce((total, section) => total + section.activeStudentCount, 0)
}
