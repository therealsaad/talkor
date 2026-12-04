import type { Class2LessonContract } from '../schemas/class2-lesson.schema'

export const CLASS2_DRAFT_CURRICULUM_VERSION = 'class2-g02-l01-draft-v1'

type Class2DraftActivity = Class2LessonContract['activities'][number]

export function buildClass2DraftActivity(activity: Class2DraftActivity, lessonId: string, order: number) {
  return {
    lessonId,
    curriculumVersion: CLASS2_DRAFT_CURRICULUM_VERSION,
    activityKey: activity.key,
    grade: 2,
    term: 1,
    unitNumber: 1,
    type: 'CONVERSATION' as const,
    stage: 'INTERACT' as const,
    core: true,
    required: true,
    title: activity.key.replace(/^class2-l01-v1-/, '').replace(/-/g, ' '),
    prompt: activity.prompt,
    teacherPrompt: activity.prompt,
    order,
    expectedPatterns: [],
    keywords: [],
    difficulty: 'easy' as const,
    xp: 0,
    estimatedSeconds: 30,
    voiceEnabled: true,
    aiEnabled: true,
    allowMic: true,
    allowOptions: false,
    repeatRequired: false,
    maxConversationTurns: 4,
    content: {
      ...(activity.teachingIntroduction ? { teachingIntroduction: activity.teachingIntroduction } : {}),
      ...(activity.listeningInput ? { listeningInput: activity.listeningInput } : {}),
    },
    metadata: {
      conversationMode: 'OPEN',
      experienceId: 'g02-l01',
      class2ActivityType: activity.type,
      sceneKey: activity.sceneKey,
      teachingBeatId: activity.teachingBeatId,
    },
    status: 'draft' as const,
  }
}
