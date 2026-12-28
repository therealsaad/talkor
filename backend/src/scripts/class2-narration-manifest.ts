import { class2LessonContractSchema } from '../schemas/class2-lesson.schema'

export const CLASS2_NARRATION_VERSION = 'v1'
export const CLASS2_NARRATION_VOICE = {
  id: 'miss-julie-priya-v7',
  label: 'Priya · Indic Parler-TTS · canonical Talkora v7',
  voiceId: 'talkora-priya-v7-female-teacher',
  version: 'talkora-priya-v7-female-teacher',
  language: 'en-IN',
} as const

/** Exact complete authored teacher turns; no student data, provider feedback or invented approval. */
export function buildClass2NarrationManifest(raw: unknown) {
  const contract = class2LessonContractSchema.parse(raw)
  if (contract.activities.length !== 12) throw new Error('Class 2 Level 1 requires exactly twelve narration turns')
  return contract.activities.map((activity, index) => {
    const text = [index === 0 ? contract.chapterIntroduction : undefined,
      activity.teachingIntroduction, activity.listeningInput, activity.prompt].filter(Boolean).join(' ')
    const id = activity.key + '-narration'
    return { id, text, kind: 'curriculum_static' as const, activityIds: [activity.key],
      scope: 'activity' as const, output: id + '.mp3',
      s3Key: 'class-02/level-01/' + CLASS2_NARRATION_VERSION + '/' + id + '.mp3',
      voicePreset: CLASS2_NARRATION_VOICE.id }
  })
}
