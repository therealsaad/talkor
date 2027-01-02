import steps from './describing-people-practice-steps.json'
import type { DescribingPeopleLocale, DescribingPeopleSession } from './describing-people'

export const CLASS5_ASSESSMENT_STAGE = 2
export const CLASS5_TOTAL_STAGES = CLASS5_ASSESSMENT_STAGE + 1

export function class5PracticeStep(session: DescribingPeopleSession, stage: number) {
  if (!Number.isInteger(stage) || stage < 0 || stage >= CLASS5_ASSESSMENT_STAGE) return undefined
  return steps[String(session.order) as keyof typeof steps]?.[stage]
}

export function class5StageTopic(sessionId: string, stage: number) {
  return `${sessionId}:classroom-v2:${stage}`
}
export function class5StageTopics(sessionId: string) {
  return Array.from({ length: CLASS5_TOTAL_STAGES }, (_, stage) => class5StageTopic(sessionId, stage))
}

function normalize(value: string) {
  return value.normalize('NFKC').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()
}

/** Deliberately constrained practice checks; only the final open response uses
 * the existing semantic evaluator and completion receipt. Whole-word matching
 * prevents "unhelpful" or "another" from satisfying "helpful" or "than". */
export function class5CheckPractice(session: DescribingPeopleSession, stage: number, transcript: string) {
  const step = class5PracticeStep(session, stage)
  if (!step) return false
  const normalized = ' ' + normalize(transcript) + ' '
  // The second stage asks for connected language, except the two sound labs.
  // Do not pass a bare list of target words as a guided sentence.
  if (stage === 1 && ![9, 10].includes(session.order)) {
    if (normalized.trim().split(/\s+/).length < 3 ||
      !/\b(is|are|am|has|have|can|do|does|choose|read|reads|likes|loves|enjoys|write|draw|need|needs|make|makes)\b/.test(normalized)) return false
  }
  return step.allOf.every(group => group.some(term => {
    const target = normalize(term)
    return normalized.includes(' ' + target + ' ') && !normalized.includes(' not ' + target + ' ')
  }))
}

export function class5PracticeMessage(session: DescribingPeopleSession, stage: number, accepted: boolean, locale: DescribingPeopleLocale) {
  if (!accepted) {
    const retry = { en: 'Let’s listen and try that again. ', hi: 'एक बार फिर सुनो और कोशिश करो। ', mr: 'पुन्हा ऐक आणि प्रयत्न कर. ' }
    return retry[locale] + class5PracticeStep(session, stage)!.prompt[locale]
  }
  // Stage 2 uses the exact reviewed canonical prompt (including audio key).
  if (stage + 1 === CLASS5_ASSESSMENT_STAGE) return session.teacherPrompt[locale]
  const next = class5PracticeStep(session, stage + 1)!.prompt[locale]
  const praise = { en: 'Good practice. Now let’s build on that. ', hi: 'अच्छा अभ्यास! अब अगला विचार समझते हैं। ', mr: 'छान सराव! आता पुढचा विचार समजून घेऊया. ' }
  return praise[locale] + next
}
