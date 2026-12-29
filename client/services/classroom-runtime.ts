/**
 * Versioned, server-selected presentation contract for an authorized student
 * lesson and resume destination. It describes a renderer; it is not an
 * authorization or publication mechanism.
 */
export const STUDENT_CLASSROOM_RUNTIME_VERSION = 1 as const

export type StudentRuntimeRoute =
  | '/student/likes-and-dislikes'
  | '/student/greetings'
  | '/student/my-home'
  | '/student/toys-and-play'

export type StudentLessonRuntime =
  | {
      version: typeof STUDENT_CLASSROOM_RUNTIME_VERSION
      kind: 'activity-engine'
      presentation: 'standard' | 'class1-first-day'
      experienceId?: string
    }
  | {
      version: typeof STUDENT_CLASSROOM_RUNTIME_VERSION
      kind: 'spoken-story'
      experienceId: 'spoken-v2-g01-l01'
    }
  | {
      version: typeof STUDENT_CLASSROOM_RUNTIME_VERSION
      kind: 'dedicated-page'
      page: 'class1-colours'
      experienceId: 'spoken-v2-g01-l02'
    }
  | {
      version: typeof STUDENT_CLASSROOM_RUNTIME_VERSION
      kind: 'redirect'
      path: '/student/likes-and-dislikes'
      experienceId: 'spoken-v2-g04-l01'
    }

export type StudentResumeRuntime =
  | {
      version: typeof STUDENT_CLASSROOM_RUNTIME_VERSION
      kind: 'lesson'
      lessonId: string
      activityId: string | null
    }
  | {
      version: typeof STUDENT_CLASSROOM_RUNTIME_VERSION
      kind: 'route'
      path: StudentRuntimeRoute
    }
  | {
      version: typeof STUDENT_CLASSROOM_RUNTIME_VERSION
      kind: 'blocked'
      reason: 'awaiting-approved-content'
    }
  | {
      version: typeof STUDENT_CLASSROOM_RUNTIME_VERSION
      kind: 'complete'
    }

const STUDENT_RUNTIME_ROUTES: readonly StudentRuntimeRoute[] = [
  '/student/likes-and-dislikes',
  '/student/greetings',
  '/student/my-home',
  '/student/toys-and-play',
]

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function isStudentRuntimeRoute(value: unknown): value is StudentRuntimeRoute {
  return typeof value === 'string' && STUDENT_RUNTIME_ROUTES.includes(value as StudentRuntimeRoute)
}

function isRuntimeId(value: unknown): value is string {
  return typeof value === 'string' && value.length > 0 && value.length <= 128 &&
    /^[a-zA-Z0-9_-]+$/.test(value)
}

/** API JSON is runtime data, not a TypeScript-trusted discriminated union.
 * Validate every dispatch field before it can influence client navigation. */
function isStudentLessonRuntime(value: unknown): value is StudentLessonRuntime {
  if (!isRecord(value) || value.version !== STUDENT_CLASSROOM_RUNTIME_VERSION) return false
  switch (value.kind) {
    case 'activity-engine':
      return (value.presentation === 'standard' || value.presentation === 'class1-first-day') &&
        (value.experienceId === undefined || isRuntimeId(value.experienceId)) &&
        (value.presentation !== 'class1-first-day' || value.experienceId === 'g01-l01')
    case 'spoken-story':
      return value.experienceId === 'spoken-v2-g01-l01'
    case 'dedicated-page':
      return value.page === 'class1-colours' && value.experienceId === 'spoken-v2-g01-l02'
    case 'redirect':
      return value.path === '/student/likes-and-dislikes' && value.experienceId === 'spoken-v2-g04-l01'
    default:
      return false
  }
}

function isStudentResumeRuntime(value: unknown): value is StudentResumeRuntime {
  if (!isRecord(value) || value.version !== STUDENT_CLASSROOM_RUNTIME_VERSION) return false
  switch (value.kind) {
    case 'lesson':
      return isRuntimeId(value.lessonId) &&
        (value.activityId === null || isRuntimeId(value.activityId))
    case 'route':
      return isStudentRuntimeRoute(value.path)
    case 'blocked':
      return value.reason === 'awaiting-approved-content'
    case 'complete':
      return true
    default:
      return false
  }
}

type LegacyLessonPackage = {
  experienceId?: string
  studentRoute?: '/student/likes-and-dislikes'
}

export function resolveStudentLessonRuntime(
  lesson: LegacyLessonPackage & { runtime?: StudentLessonRuntime },
): StudentLessonRuntime {
  const runtime: unknown = lesson.runtime
  if (isStudentLessonRuntime(runtime)) return runtime
  if (lesson.studentRoute === '/student/likes-and-dislikes') {
    return {
      version: STUDENT_CLASSROOM_RUNTIME_VERSION,
      kind: 'redirect',
      path: '/student/likes-and-dislikes',
      experienceId: 'spoken-v2-g04-l01',
    }
  }
  if (lesson.experienceId === 'spoken-v2-g01-l01') {
    return { version: STUDENT_CLASSROOM_RUNTIME_VERSION, kind: 'spoken-story', experienceId: 'spoken-v2-g01-l01' }
  }
  if (lesson.experienceId === 'spoken-v2-g01-l02') {
    return { version: STUDENT_CLASSROOM_RUNTIME_VERSION, kind: 'dedicated-page', page: 'class1-colours', experienceId: 'spoken-v2-g01-l02' }
  }
  return {
    version: STUDENT_CLASSROOM_RUNTIME_VERSION,
    kind: 'activity-engine',
    presentation: lesson.experienceId === 'g01-l01' ? 'class1-first-day' : 'standard',
    ...(lesson.experienceId ? { experienceId: lesson.experienceId } : {}),
  }
}

type LegacyNextLesson = {
  lessonId: string | null
  activityId: string | null
  studentRoute?: StudentRuntimeRoute
  blocked?: boolean
  complete: boolean
}

export function resolveStudentResumeRuntime(
  current: LegacyNextLesson & { runtime?: StudentResumeRuntime },
): StudentResumeRuntime {
  const runtime: unknown = current.runtime
  if (isStudentResumeRuntime(runtime)) return runtime
  if (isStudentRuntimeRoute(current.studentRoute)) {
    return { version: STUDENT_CLASSROOM_RUNTIME_VERSION, kind: 'route', path: current.studentRoute }
  }
  if (isRuntimeId(current.lessonId)) {
    return {
      version: STUDENT_CLASSROOM_RUNTIME_VERSION,
      kind: 'lesson',
      lessonId: current.lessonId,
      activityId: isRuntimeId(current.activityId) ? current.activityId : null,
    }
  }
  return current.blocked
    ? { version: STUDENT_CLASSROOM_RUNTIME_VERSION, kind: 'blocked', reason: 'awaiting-approved-content' }
    : { version: STUDENT_CLASSROOM_RUNTIME_VERSION, kind: 'complete' }
}
