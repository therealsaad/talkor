import contract from '../../../../../../artifacts/class2-education-quality/g02-l01-contract-draft.json'
import { draftLessonFlow } from './activities'

export type Class2AudioProductionGroup =
  | 'introduction' | 'chapter-explanation' | 'vocabulary-modelling' | 'questions' | 'encouragement'
  | 'hindi-assistance' | 'marathi-assistance' | 'english-retries' | 'assessment' | 'homework' | 'conclusion'

export type Class2AudioLine = {
  audioId: string
  sceneId: string
  activityId?: string
  homeworkIndex?: number
  dialogue: string
  language: 'en-IN' | 'hi-IN' | 'mr-IN'
  purpose: 'narration' | 'prompt' | 'model' | 'scaffold' | 'recovery' | 'silence' | 'redirect'
  speakingStyle: string
  animation: string
  animationState: string
  groups: readonly Class2AudioProductionGroup[]
  expectedStudentResponses: readonly string[]
  acceptableVariations: readonly string[]
  responsePolicy: string
  filename: string
  reviewStatus: 'draft-unreviewed'
  educatorAndNativeSpeakerReviewRequired: true
  cacheEligible: false
  cachePolicy: 'eligible only after educator approval, immutable text/version key, and receipt-authorized activity binding'
}

const commonCachePolicy = 'eligible only after educator approval, immutable text/version key, and receipt-authorized activity binding' as const
/** Draft text only. No audio is present, generated, cached, or approved. */
export const class2AudioProductionManifest: readonly Class2AudioLine[] = [
  ...contract.activities.flatMap((activity, index): Class2AudioLine[] => {
    const beat = draftLessonFlow.find(item => item.id === activity.teachingBeatId)
    if (!beat) throw new Error(`Missing choreography beat for ${activity.key}`)
    const animationState = beat.animation === 'welcome' ? 'greeting'
      : beat.animation === 'listening' ? 'listening'
        : beat.animation === 'thinking' ? 'thinking'
          : beat.animation === 'celebrating' ? 'encouraging'
            : beat.animation === 'explaining' ? 'teaching' : 'pointing'
    const groups = new Set<Class2AudioProductionGroup>()
    if (activity.key === contract.activities[0].key) groups.add('introduction')
    if (activity.type === 'COMPREHENSION' && activity.key.includes('-vocab-')) groups.add('vocabulary-modelling')
    if (activity.type === 'LISTENING') groups.add('chapter-explanation')
    if (activity.key === 'class2-l01-v1-independent-feeling') groups.add('assessment')
    if (activity.type === 'SPEAKING') groups.add('encouragement')
    const responsePolicy = `Evidence: ${activity.evidence.join(', ')}. Educator review required; no score or progress is granted by this media line.`
    const slots = [
      { suffix: 'narration', text: index === 0 ? contract.chapterIntroduction : activity.teachingIntroduction || activity.listeningInput || activity.progressiveCorrection[0], language: 'en-IN' as const, purpose: 'narration' as const, style: activity.listeningInput ? 'clear, short spoken listening input before the question' : 'warm, playful, short teacher narration', group: undefined },
      { suffix: 'prompt', text: activity.prompt, language: 'en-IN' as const, purpose: 'prompt' as const, style: 'one clear, patient child-facing question', group: 'questions' as const },
      { suffix: 'model', text: activity.progressiveCorrection[2], language: 'en-IN' as const, purpose: 'model' as const, style: 'slow, clear English model with a natural pause', group: 'english-retries' as const },
      { suffix: 'hint-hi', text: activity.multilingualHints.hi, language: 'hi-IN' as const, purpose: 'scaffold' as const, style: 'brief supportive Hindi scaffold, then return to English', group: 'hindi-assistance' as const },
      { suffix: 'hint-mr', text: activity.multilingualHints.mr, language: 'mr-IN' as const, purpose: 'scaffold' as const, style: 'brief supportive Marathi scaffold, then return to English', group: 'marathi-assistance' as const },
      { suffix: 'recovery', text: activity.progressiveCorrection[0], language: 'en-IN' as const, purpose: 'recovery' as const, style: 'gentle, specific recovery cue', group: 'english-retries' as const },
      { suffix: 'silence', text: 'Take your time. I will wait quietly.', language: 'en-IN' as const, purpose: 'silence' as const, style: 'calm, unhurried wait invitation', group: 'encouragement' as const },
      { suffix: 'unexpected-question', text: 'I can answer one short question, then we can return to this activity.', language: 'en-IN' as const, purpose: 'redirect' as const, style: 'warm, brief redirect', group: 'questions' as const },
    ]
    return slots.map(slot => {
      const lineGroups = new Set(groups)
      if (slot.group) lineGroups.add(slot.group)
      const audioId = `${activity.key}-${slot.suffix}-v1`
      return {
        audioId,
        sceneId: activity.sceneKey,
        activityId: activity.key,
        dialogue: slot.text,
        language: slot.language,
        purpose: slot.purpose,
        speakingStyle: slot.style,
        animation: beat.animation,
        animationState,
        groups: [...lineGroups],
        expectedStudentResponses: activity.expectedAnswers,
        acceptableVariations: activity.acceptableVariations,
        responsePolicy,
        filename: `${slot.language}/${activity.key}/${audioId}.wav`,
        reviewStatus: 'draft-unreviewed',
        educatorAndNativeSpeakerReviewRequired: true,
        cacheEligible: false,
        cachePolicy: commonCachePolicy,
      }
    })
  }),
  ...contract.homework.map((text, index): Class2AudioLine => {
    const audioId = `class2-l01-v1-homework-${index + 1}-v1`
    return {
      audioId,
      sceneId: 'home-garden',
      homeworkIndex: index + 1,
      dialogue: text,
      language: 'en-IN',
      purpose: 'prompt',
      speakingStyle: 'warm, short family homework instruction',
      animation: 'celebrating',
      animationState: 'encouraging',
      groups: index === contract.homework.length - 1 ? ['homework', 'conclusion'] : ['homework'],
      expectedStudentResponses: [],
      acceptableVariations: [],
      responsePolicy: 'Homework proposal only; it is not a graded activity or evidence of completion.',
      filename: `en-IN/homework/${audioId}.wav`,
      reviewStatus: 'draft-unreviewed',
      educatorAndNativeSpeakerReviewRequired: true,
      cacheEligible: false,
      cachePolicy: commonCachePolicy,
    }
  }),
]
