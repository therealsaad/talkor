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
      path: Exclude<StudentRuntimeRoute, '/student/likes-and-dislikes'>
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

type LegacyLessonPackage = {
  experienceId?: string
  studentRoute?: '/student/likes-and-dislikes'
}

export function resolveStudentLessonRuntime(
  lesson: LegacyLessonPackage & { runtime?: StudentLessonRuntime },
): StudentLessonRuntime {
  const runtime = lesson.runtime
  if (runtime && runtime.version === STUDENT_CLASSROOM_RUNTIME_VERSION) return runtime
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
  const runtime = current.runtime
  if (runtime && runtime.version === STUDENT_CLASSROOM_RUNTIME_VERSION) return runtime
  if (current.studentRoute && current.studentRoute !== '/student/likes-and-dislikes') {
    return { version: STUDENT_CLASSROOM_RUNTIME_VERSION, kind: 'route', path: current.studentRoute }
  }
  if (current.lessonId) {
    return {
      version: STUDENT_CLASSROOM_RUNTIME_VERSION,
      kind: 'lesson',
      lessonId: current.lessonId,
      activityId: current.activityId,
    }
  }
  return current.blocked
    ? { version: STUDENT_CLASSROOM_RUNTIME_VERSION, kind: 'blocked', reason: 'awaiting-approved-content' }
    : { version: STUDENT_CLASSROOM_RUNTIME_VERSION, kind: 'complete' }
}
