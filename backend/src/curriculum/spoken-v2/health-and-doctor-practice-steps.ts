import steps from './health-and-doctor-practice-steps.json'
import { healthSafetyRedirect, normalizeHealthSpeech, type HealthDoctorLocale, type HealthDoctorSession } from './health-and-doctor'

export const HEALTH_ASSESSMENT_STAGE = 3
export const HEALTH_TOTAL_STAGES = HEALTH_ASSESSMENT_STAGE + 1
export function healthPracticeStep(session: HealthDoctorSession, stage: number) {
  if (!Number.isInteger(stage) || stage < 0 || stage >= HEALTH_ASSESSMENT_STAGE) return undefined
  return steps[String(session.order) as keyof typeof steps]?.[stage]
}
export const healthStageTopics = (sessionId: string) => Array.from({length: HEALTH_TOTAL_STAGES}, (_,stage)=>`${sessionId}:clinic-v2:${stage}`)
export function healthCheckPractice(session: HealthDoctorSession, stage: number, transcript: string) {
  const step = healthPracticeStep(session,stage)
  if (!step || healthSafetyRedirect(transcript)) return false
  const normalized=normalizeHealthSpeech(transcript)
  const padded=' '+normalized+' '
  if (normalized.split(/\s+/).filter(Boolean).length < step.minWords) return false
  // Never accept a list/parroted off-topic message just because a substring appears.
  if (step.minWords >= 4 && !/\b(is|are|am|has|have|feel|feels|do|does|you|wash|washes|washing|started|began|since|had|works|told|tell|asks|asked|can|should|help|thank|thanks)\b/.test(normalized)) return false
  return step.allOf.every(group=>group.some(term=>{
    const target=normalizeHealthSpeech(term)
    return padded.includes(' '+target+' ') && !padded.includes(' not '+target+' ')
  }))
}
export function healthPracticeMessage(session: HealthDoctorSession, stage: number, accepted: boolean, locale: HealthDoctorLocale, transcript: string) {
  const step=healthPracticeStep(session,stage)!
  if (healthSafetyRedirect(transcript)) return (
    {en:'This is fictional English practice. Please tell a trusted adult if you have a real health concern. ',hi:'यह काल्पनिक अंग्रेज़ी अभ्यास है। असली स्वास्थ्य चिंता हो तो भरोसेमंद बड़े से बताओ। ',mr:'हा काल्पनिक इंग्रजी सराव आहे. खरी आरोग्याची चिंता असल्यास विश्वासू मोठ्या व्यक्तीला सांग. '}[locale]+step.prompt[locale]
  )
  if (!accepted) return {en:'Listen once more and try in English. ',hi:'फिर से सुनो और अंग्रेज़ी में कोशिश करो। ',mr:'पुन्हा ऐक आणि इंग्रजीत प्रयत्न कर. '}[locale]+step.prompt[locale]
  // Feedback only quotes reviewed target vocabulary, never the child's raw speech.
  const normalized=' '+normalizeHealthSpeech(transcript)+' '
  const used=step.allOf.map(group=>group.find(word=>normalized.includes(' '+normalizeHealthSpeech(word)+' '))).filter(Boolean).slice(0,2).join(', ')
  const praise={en:`Good English practice: ${used}. `,hi:`अच्छा अंग्रेज़ी अभ्यास: ${used}। `,mr:`छान इंग्रजी सराव: ${used}. `}[locale]
  return praise+(stage+1===HEALTH_ASSESSMENT_STAGE?session.teacherPrompt[locale]:healthPracticeStep(session,stage+1)!.prompt[locale])
}
