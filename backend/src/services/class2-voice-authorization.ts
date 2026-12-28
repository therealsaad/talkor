import { ApiError } from '../utils/ApiError'
import { class2ActivityKeyAllowed, parseApprovedClass2LessonContract, type Class2LessonContract } from '../schemas/class2-lesson.schema'

export const CLASS2_L01_ACTIVITY_PREFIX = 'class2-l01-v1-'

/** Extra lesson-specific gate layered on the existing authenticated curriculum access check. */
export function assertApprovedClass2VoiceActivity(input: {
  studentGrade: number
  classGrade: number
  levelNumber: number
  activityKey?: string
  lessonSettings?: Record<string, unknown> | null
  activityType?: string
  aiEnabled?: boolean
  conversationMode?: unknown
}): Class2LessonContract {
  if (!input.activityKey?.startsWith(CLASS2_L01_ACTIVITY_PREFIX)) throw ApiError.forbidden()
  if (input.studentGrade !== 2 || input.classGrade !== 2 || input.levelNumber !== 1) throw ApiError.forbidden()
  const rawContract = input.lessonSettings?.class2LessonContract
  const contract = parseApprovedClass2LessonContract(rawContract)
  if (!contract || !class2ActivityKeyAllowed(contract, input.activityKey)) {
    throw ApiError.activityUnavailable('This Class 2 lesson has not passed content review and publication gates')
  }
  const conversation = input.conversationMode === 'OPEN' || input.activityType === 'CONVERSATION'
  if (!conversation || input.aiEnabled !== true) {
    throw ApiError.activityUnavailable('This Class 2 activity is not authorized for teaching conversations')
  }
  return contract
}
