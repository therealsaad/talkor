import type { ClassDivision } from '@/lib/classes-dashboard'

type TeacherAssignment = {
  grade?: number
  division?: ClassDivision
}

type TeacherAssignmentView = {
  assignedClasses?: TeacherAssignment[]
  assignedGrade?: number
}

export function teacherMatchesStudentClass(
  teacher: TeacherAssignmentView,
  grade: number,
  division?: ClassDivision,
) {
  const assignments = teacher.assignedClasses?.length
    ? teacher.assignedClasses
    : teacher.assignedGrade === undefined
      ? []
      : [{ grade: teacher.assignedGrade }]

  return assignments.some((assignment) =>
    assignment.grade === grade &&
    (division
      ? !assignment.division || assignment.division === division
      : !assignment.division),
  )
}
