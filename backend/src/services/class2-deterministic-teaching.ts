import type { AIStructuredResponse } from '../types'
import type { Class2LessonContract } from '../schemas/class2-lesson.schema'

export type Class2EvidenceKind = Class2LessonContract['activities'][number]['evidence'][number]

function normalizeMeaning(value: string): string {
  return value.normalize('NFKC').toLocaleLowerCase().replace(/[^\p{L}\p{M}\p{N}\s]/gu, ' ').replace(/\s+/g, ' ').trim()
}

/** Exact authored phrase match only. No speech score, fuzzy semantic inference or skill grant. */
export function class2ExpectedAnswerMatch(contract: Class2LessonContract, activityKey: string, transcript: string) {
  const activity = contract.activities.find(item => item.key === activityKey)
  const answer = normalizeMeaning(transcript.slice(0, 500))
  if (!activity || !answer) return undefined
  const accepted = [...activity.expectedAnswers, ...activity.acceptableVariations]
    .find(variation => normalizeMeaning(variation) === answer)
  return accepted ? { activity, accepted } : undefined
}

export function class2EvidenceKindForTranscript(
  contract: Class2LessonContract,
  activityKey: string,
  transcript: string,
  inputMode: 'OPTION' | 'MIC' | 'TEXT',
): Class2EvidenceKind | undefined {
  const activity = contract.activities.find(item => item.key === activityKey)
  const answer = transcript.normalize('NFKC').trim().slice(0, 500)
  if (!activity || !answer) return undefined

  if (activity.evidence.includes('INDEPENDENT_ENGLISH_RESPONSE')) {
    const hasEnglishAttempt = inputMode === 'MIC' &&
      /\b(?:I (?:feel|am)|school (?:is|feels))\b/i.test(answer) &&
      /\b(?:happy|glad|excited|nervous|sad|fun|good|lovely|great|fine|calm)\b/i.test(answer) &&
      !class2ExpectedAnswerMatch(contract, activityKey, answer) &&
      !/[\u0900-\u097f]/.test(answer)
    return hasEnglishAttempt ? 'INDEPENDENT_ENGLISH_RESPONSE' : undefined
  }

  return activity.evidence.includes('TRANSCRIPT_MATCH') &&
    class2ExpectedAnswerMatch(contract, activityKey, answer)
    ? 'TRANSCRIPT_MATCH'
    : undefined
}

export function buildClass2DeterministicResponse(input: {
  contract: Class2LessonContract
  activityKey: string
  transcript: string
  language: 'English' | 'Hindi' | 'Marathi'
  attempt?: number
  verifiedEvidence?: Class2EvidenceKind
  practiceOnly?: boolean
}): AIStructuredResponse | undefined {
  const match = class2ExpectedAnswerMatch(input.contract, input.activityKey, input.transcript)
  const activity = match?.activity || input.contract.activities.find(item => item.key === input.activityKey)
  if (!activity) return undefined
  const hint = input.language === 'Hindi' ? activity.multilingualHints.hi
    : input.language === 'Marathi' ? activity.multilingualHints.mr
      : activity.multilingualHints.en
  const conceptWords: Record<string, string[]> = {
    holiday: ['छुट्टी', 'सुट्टी'], glad: ['खुश', 'आनंदी'], uniform: ['वर्दी', 'गणवेश'],
    'class-teacher': ['कक्षा शिक्षक', 'वर्गशिक्षक'], everything: ['सभी चीजें', 'सभी चीज़ें', 'सर्व गोष्टी'],
  }
  const word = activity.key.split('-vocab-')[1]
  const understood = Boolean(word && conceptWords[word]?.some(value => normalizeMeaning(value) === normalizeMeaning(input.transcript)))
  const hintIndex = Math.min(activity.progressiveCorrection.length - 1, Math.max(0, Math.floor(input.attempt || 0)))
  const independent = activity.evidence.includes('INDEPENDENT_ENGLISH_RESPONSE')
  // A match to a model is not independent evidence. The voice service alone
  // supplies recognized independent evidence; do not contradict that decision.
  const accepted = independent
    ? input.verifiedEvidence === 'INDEPENDENT_ENGLISH_RESPONSE' || input.practiceOnly === true
    : Boolean(match)
  const encouraging = input.language === 'Hindi' ? 'बहुत अच्छे!' : input.language === 'Marathi' ? 'छान!' : 'Well done!'
  const wait = input.language === 'Hindi' ? 'कोई बात नहीं, आराम से बोलो।'
    : input.language === 'Marathi' ? 'हरकत नाही, सावकाश बोल.' : 'Take your time.'
  const correction = activity.progressiveCorrection[hintIndex]
  const message = (accepted
    ? independent || activity.type === 'SPEAKING'
      ? `${encouraging} Thank you for sharing your answer.`
      : `${encouraging} ${activity.teachingIntroduction || `You remembered ${activity.expectedAnswers[0].replace(/[.!?]+$/, '')}.`}`
    : understood
      ? [hint, `Yes, I understand your meaning. In English, say ${activity.expectedAnswers[0]}.`].filter(Boolean).join(' ')
      : [wait, input.language !== 'English' && hintIndex === 0 ? hint : null, correction].filter(Boolean).join(' ')
  ).slice(0, 240)
  return {
    message,
    emotion: accepted ? 'encouraging' : 'hinting',
    responseQuality: accepted ? 'STRONG' : 'ADEQUATE',
    corrections: [],
    followUpQuestion: accepted ? activity.followUpQuestion || null : null,
    memoryUpdates: [],
    xpAwarded: 0,
    teachingAction: accepted ? 'ACKNOWLEDGE' : 'GIVE_HINT',
    modelSentence: activity.expectedAnswers[0],
    activityComplete: false,
    shouldRetry: !accepted,
    hintLevel: accepted ? 0 : hintIndex + 1,
    detectedSkills: [],
    remainingSkills: [],
    teachingSource: 'DETERMINISTIC',
  }
}
