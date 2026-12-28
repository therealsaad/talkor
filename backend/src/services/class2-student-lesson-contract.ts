import { parseApprovedClass2LessonContract, type Class2LessonContract } from '../schemas/class2-lesson.schema'
import { ApiError } from '../utils/ApiError'

type Class2StudentLessonInput = {
  grade: number
  levelNumber: number
  levelStatus: string
  levelAvailability: string
  lessonSettings?: Record<string, unknown>
  activityKeys: string[]
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value && typeof value === 'object' && !Array.isArray(value))
}

export function resolveClass2StudentContract(input: Class2StudentLessonInput): Class2LessonContract | undefined {
  const rawContract = input.lessonSettings?.class2LessonContract
  const contractLessonKey = isRecord(rawContract) ? rawContract.lessonKey : undefined
  const isClass2Lesson = input.lessonSettings?.experienceId === 'g02-l01' || contractLessonKey === 'g02-l01'
  if (!isClass2Lesson) return undefined

  const contract = parseApprovedClass2LessonContract(rawContract)
  if (
    input.grade !== 2 ||
    input.levelNumber !== 1 ||
    input.levelStatus !== 'active' ||
    input.levelAvailability !== 'PUBLISHED' ||
    !contract
  ) {
    throw ApiError.activityUnavailable('This Class 2 lesson is not approved for student access')
  }

  const expectedKeys = contract.activities.map(activity => activity.key).sort()
  const actualKeys = [...input.activityKeys].sort()
  if (actualKeys.length !== expectedKeys.length || actualKeys.some((key, index) => key !== expectedKeys[index])) {
    throw ApiError.activityUnavailable('This Class 2 lesson does not match its approved activity contract')
  }

  return contract
}

export function omitClass2LessonContract(settings?: Record<string, unknown>) {
  if (!settings) return undefined
  const studentSettings = { ...settings }
  delete studentSettings.class2LessonContract
  return studentSettings
}
