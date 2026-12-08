export type ClassroomSelectionIdentity = {
  classId: string
  division: string | null
  sectionName: string | null
}

export function classroomSelectionKey(classroom: ClassroomSelectionIdentity) {
  return JSON.stringify([classroom.classId, classroom.division, classroom.sectionName])
}

export function parseClassroomSelectionKey(value: string): ClassroomSelectionIdentity | null {
  let parsed: unknown
  try {
    parsed = JSON.parse(value)
  } catch {
    return null
  }
  if (!isClassroomSelectionTuple(parsed)) {
    return null
  }
  const [classId, division, sectionName] = parsed
  return { classId, division, sectionName }
}

function isClassroomSelectionTuple(value: unknown): value is [string, string | null, string | null] {
  if (!Array.isArray(value) || value.length !== 3) return false
  const tuple = value as unknown[]
  return typeof tuple[0] === 'string' &&
    (tuple[1] === null || typeof tuple[1] === 'string') &&
    (tuple[2] === null || typeof tuple[2] === 'string')
}
