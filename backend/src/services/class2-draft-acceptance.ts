import { class2LessonContractSchema, type Class2LessonContract } from '../schemas/class2-lesson.schema'
import { CLASS2_DRAFT_CURRICULUM_VERSION } from './class2-draft-curriculum'

export const CLASS2_DRAFT_IMPORT_MARKER = 'class2-draft-import-v1'
export const CLASS2_DRAFT_ACCEPTANCE_DATABASE = 'talkora_class2_draft'

type StudentIdentity = {
  id: string
  grade: number
  status: string
  databaseHost: string
  databaseName: string
}

type DraftLevel = {
  number?: number
  curriculumVersion?: string
  status?: string
  availability?: string
}

type DraftLesson = {
  status?: string
  settings?: Record<string, unknown> | null
}

type DraftActivity = {
  activityKey?: string
  curriculumVersion?: string
  status?: string
}

function isLoopbackHost(host: string): boolean {
  return host.toLowerCase().replace(/^\[|\]$/g, '') === '127.0.0.1'
}

export function isAuthorizedClass2DraftAcceptanceStudent(
  student: StudentIdentity,
  options: {
    nodeEnv?: string
    enabled?: string
    studentIds?: string
  } = {},
): boolean {
  const configuredIds = (options.studentIds ?? process.env.CLASS2_DRAFT_ACCEPTANCE_STUDENT_IDS ?? '')
    .split(',')
    .map(value => value.trim().toLowerCase())
    .filter(value => /^[a-f0-9]{24}$/.test(value))

  return (options.nodeEnv ?? process.env.NODE_ENV) === 'development' &&
    (options.enabled ?? process.env.CLASS2_DRAFT_ACCEPTANCE_ENABLED) === 'true' &&
    student.grade === 2 &&
    student.status === 'active' &&
    isLoopbackHost(student.databaseHost) &&
    student.databaseName === CLASS2_DRAFT_ACCEPTANCE_DATABASE &&
    /^[a-f0-9]{24}$/.test(student.id.toLowerCase()) &&
    configuredIds.includes(student.id.toLowerCase())
}

export function isClass2DraftAcceptanceLevel(level: DraftLevel): boolean {
  return level.number === 1 &&
    level.curriculumVersion === CLASS2_DRAFT_CURRICULUM_VERSION &&
    level.status === 'draft' &&
    level.availability === 'UPCOMING'
}

export function isClass2DraftAcceptanceLesson(
  lesson: DraftLesson,
  contract?: Class2LessonContract,
): boolean {
  const settings = lesson.settings
  const parsed = class2LessonContractSchema.safeParse(settings?.class2LessonContract)
  if (!contract || !parsed.success) return false
  const expectedKeys = contract.activities.map(activity => activity.key).sort()
  const actualKeys = parsed.data.activities.map(activity => activity.key).sort()
  return lesson.status === 'draft' &&
    settings?.class2DraftImport === CLASS2_DRAFT_IMPORT_MARKER &&
    settings?.experienceId === 'g02-l01' &&
    settings?.studentPlayable === false &&
    parsed.data.reviewStatus === 'draft' &&
    parsed.data.source.status === 'unverified' &&
    actualKeys.length === expectedKeys.length &&
    actualKeys.every((key, index) => key === expectedKeys[index])
}

export function parseClass2DraftAcceptanceContract(input: {
  level: DraftLevel
  lesson: DraftLesson
  activities: DraftActivity[]
}): Class2LessonContract | undefined {
  const settings = input.lesson.settings
  if (
    !isClass2DraftAcceptanceLevel(input.level) ||
    input.lesson.status !== 'draft' ||
    settings?.class2DraftImport !== CLASS2_DRAFT_IMPORT_MARKER ||
    settings?.experienceId !== 'g02-l01' ||
    settings?.studentPlayable !== false
  ) return undefined

  const parsed = class2LessonContractSchema.safeParse(settings.class2LessonContract)
  if (
    !parsed.success ||
    parsed.data.reviewStatus !== 'draft' ||
    parsed.data.source.status !== 'unverified' ||
    parsed.data.activities.length !== 12
  ) return undefined

  const expectedKeys = parsed.data.activities.map(activity => activity.key).sort()
  const actualKeys = input.activities
    .filter(activity =>
      activity.status === 'draft' &&
      activity.curriculumVersion === CLASS2_DRAFT_CURRICULUM_VERSION,
    )
    .map(activity => activity.activityKey || '')
    .sort()

  if (
    actualKeys.length !== expectedKeys.length ||
    actualKeys.some((key, index) => key !== expectedKeys[index])
  ) return undefined

  return parsed.data
}
