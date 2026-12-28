/**
 * Versioned, server-selected presentation contract for an authorized student
 * lesson. It describes a renderer; it never grants curriculum access.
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

export function activityEngineRuntime(experienceId?: string): StudentLessonRuntime {
  return {
    version: STUDENT_CLASSROOM_RUNTIME_VERSION,
    kind: 'activity-engine',
    presentation: experienceId === 'g01-l01' ? 'class1-first-day' : 'standard',
    ...(experienceId ? { experienceId } : {}),
  }
}

export function spokenStoryRuntime(): StudentLessonRuntime {
  return {
    version: STUDENT_CLASSROOM_RUNTIME_VERSION,
    kind: 'spoken-story',
    experienceId: 'spoken-v2-g01-l01',
  }
}

export function class1ColoursRuntime(): StudentLessonRuntime {
  return {
    version: STUDENT_CLASSROOM_RUNTIME_VERSION,
    kind: 'dedicated-page',
    page: 'class1-colours',
    experienceId: 'spoken-v2-g01-l02',
  }
}

export function likesRedirectRuntime(): StudentLessonRuntime {
  return {
    version: STUDENT_CLASSROOM_RUNTIME_VERSION,
    kind: 'redirect',
    path: '/student/likes-and-dislikes',
    experienceId: 'spoken-v2-g04-l01',
  }
}

export function lessonResumeRuntime(lessonId: string, activityId: string | null): StudentResumeRuntime {
  return {
    version: STUDENT_CLASSROOM_RUNTIME_VERSION,
    kind: 'lesson',
    lessonId,
    activityId,
  }
}

export type StudentResumeRoute = Exclude<StudentRuntimeRoute, '/student/likes-and-dislikes'>

export function routeResumeRuntime(path: StudentResumeRoute): StudentResumeRuntime {
  return { version: STUDENT_CLASSROOM_RUNTIME_VERSION, kind: 'route', path }
}

export function blockedResumeRuntime(): StudentResumeRuntime {
  return { version: STUDENT_CLASSROOM_RUNTIME_VERSION, kind: 'blocked', reason: 'awaiting-approved-content' }
}

export function completeResumeRuntime(): StudentResumeRuntime {
  return { version: STUDENT_CLASSROOM_RUNTIME_VERSION, kind: 'complete' }
}
