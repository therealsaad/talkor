import { GRADE_ROADMAP } from '../curriculum/roadmap'
import { projectSharedGroundedContext } from './shared-grounded-context'
import type { CurriculumAccessService } from './curriculum-access.service'

export const registeredVoiceLevels = new Set(GRADE_ROADMAP.map(level => level.id))
export type UniversalVoiceTransport = { version: 1; level: string; revision: string; realtime: true }

/** Only a server-authorized, published, explicitly reviewed support activity
 * can receive the shared transport. Dedicated pilot engines remain untouched.
 * No browser-supplied capability, wildcard or blanket publication. */
export function universalVoiceTransport(access: Awaited<ReturnType<typeof CurriculumAccessService.assertActivity>>,
  config: NodeJS.ProcessEnv = process.env): UniversalVoiceTransport | undefined {
  if (config.TALKORA_UNIVERSAL_VOICE_ENABLED !== 'true' || config.TALKORA_SHARED_BRAIN_ENABLED !== 'true' ||
      config.TALKORA_REALTIME_STT_ENABLED !== 'true' || config.SPEECH_PROVIDER !== 'sarvam' ||
      config.SARVAM_STT_MODEL !== 'saaras:v4' ||
      access.isKGPilot || access.isClass1Demo || access.isClass2DraftAcceptance) return
  const { activity, lesson, level, studentGrade, classGrade } = access
  const packet = projectSharedGroundedContext({
    grade: studentGrade, levelNumber: level.number, classMatches: studentGrade === classGrade,
    levelStatus: level.status, availability: level.availability, lessonStatus: lesson.status,
    activityStatus: activity.status, activityKey: activity.activityKey, revision: activity.curriculumVersion,
    aiEnabled: activity.aiEnabled, activityType: activity.type, stage: activity.stage,
    conversationMode: activity.metadata?.conversationMode, teacherQuestion: activity.teacherPrompt || activity.prompt,
    metadata: activity.metadata?.sharedTeachingContext,
  })
  if (!packet || !registeredVoiceLevels.has(packet.lessonKey) ||
      ['g00-l01','g01-l01','g02-l01'].includes(packet.lessonKey)) return
  const allow = (config.TALKORA_UNIVERSAL_VOICE_LEVELS || '').split(',').map(v=>v.trim()).filter(Boolean)
  const brain = (config.TALKORA_SHARED_BRAIN_LEVELS || '').split(',').map(v=>v.trim()).filter(Boolean)
  if (!allow.includes(packet.lessonKey) || !brain.includes(packet.lessonKey)) return
  return {version:1,level:packet.lessonKey,revision:packet.revision,realtime:true}
}

export function matchesVoiceTransport(saved: unknown, current: UniversalVoiceTransport | undefined): boolean {
  if (!saved || typeof saved !== 'object' || !current) return false
  const value = saved as Partial<UniversalVoiceTransport>
  return value.version === 1 && value.realtime === true && value.level === current.level && value.revision === current.revision
}
