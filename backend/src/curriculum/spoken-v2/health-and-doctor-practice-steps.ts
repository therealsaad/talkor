import steps from './health-and-doctor-practice-steps.json'
import { HEALTH_DOCTOR_DATA, healthSafetyRedirect, normalizeHealthSpeech, type HealthDoctorLocale, type HealthDoctorSession } from './health-and-doctor'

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
/** A learner may ask for clarification without losing a correct stage.
 * Only reviewed, currently relevant English vocabulary can be explained.
 * No model text, medical advice, or assessment answer is generated. */
export function healthClarification(session: HealthDoctorSession, stage: number, transcript: string, locale: HealthDoctorLocale) {
  if (healthSafetyRedirect(transcript)) return null
  const raw=transcript.normalize('NFKC').toLowerCase()
  const normalized=normalizeHealthSpeech(raw)
  const language:HealthDoctorLocale=/\b(?:hindi)\b|हिंदी|हिन्दी/u.test(raw)?'hi':/\bmarathi\b|मराठी/u.test(raw)?'mr':/\benglish\b|इंग्रजी|अंग्रेज़ी/u.test(raw)?'en':locale
  const question=stage===HEALTH_ASSESSMENT_STAGE?session.teacherPrompt[language]:healthPracticeStep(session,stage)?.prompt[language]
  if(!question)return null
  if (/^(?:please )?(?:repeat|say (?:it|that|the question) again|explain (?:it |this |that |the question )?in (?:hindi|marathi|english))\b/.test(normalized)
      || /^(?:फिर से बोलो|दोबारा बोलो|हिंदी में समझाओ|मराठीत सांग|पुन्हा सांग)/u.test(raw)) {
    return {locale:language,message:question}
  }
  if(stage===HEALTH_ASSESSMENT_STAGE||session.acceptance.independent||session.sentenceMode==='assessment'||session.sentenceMode==='independent')return null
  const match=/^(?:miss julie )?(?:what does (.+) mean|what is the meaning of (.+)|meaning of (.+)|what is (.+))$/.exec(normalized)
  const term=match?.slice(1).find(Boolean)
  if(!term||![...session.coreWords,...session.extendedWords].some(word=>normalizeHealthSpeech(word)===term))return null
  const entry=[...HEALTH_DOCTOR_DATA.coreVocabulary,...HEALTH_DOCTOR_DATA.extendedVocabulary].find(word=>normalizeHealthSpeech(word.word)===term)
  if(!entry)return null
  const meaning=language==='hi'?entry.meaningHi:language==='mr'?entry.meaningMr:entry.meaningEn
  return {locale:language,message:entry.word+'. '+meaning+' '+question}
}
export function healthPracticeMessage(session: HealthDoctorSession, stage: number, accepted: boolean, locale: HealthDoctorLocale, transcript: string) {
  const step=healthPracticeStep(session,stage)!
  if (healthSafetyRedirect(transcript)) return (
    {en:'This is fictional English practice. Please tell a trusted adult if you have a real health concern. ',hi:'यह काल्पनिक अंग्रेज़ी अभ्यास है। असली स्वास्थ्य चिंता हो तो भरोसेमंद बड़े से बताओ। ',mr:'हा काल्पनिक इंग्रजी सराव आहे. खरी आरोग्याची चिंता असल्यास विश्वासू मोठ्या व्यक्तीला सांग. '}[locale]+step.prompt[locale]
  )
  if (!accepted) {
    const normalized=' '+normalizeHealthSpeech(transcript)+' '
    const recognized=step.allOf.map(group=>group.find(word=>normalized.includes(' '+normalizeHealthSpeech(word)+' '))).filter(Boolean).slice(0,2)
    const words=recognized.join(', ')
    const short=normalizeHealthSpeech(transcript).split(/\s+/).filter(Boolean).length<step.minWords
    const coach=words
      ? {en:`You used ${words}. `,hi:`तुमने ${words} बोला। `,mr:`तू ${words} वापरलेस. `}[locale]
      : ''
    const task=short&&step.minWords>=4
      ? {en:'Try a complete English sentence. ',hi:'पूरा अंग्रेज़ी वाक्य बोलने की कोशिश करो। ',mr:'पूर्ण इंग्रजी वाक्य बोलण्याचा प्रयत्न कर. '}[locale]
      : {en:'Listen to the question and try the missing part. ',hi:'सवाल सुनो और बाकी हिस्सा बताओ। ',mr:'प्रश्न ऐक आणि राहिलेला भाग सांग. '}[locale]
    return coach+task+step.prompt[locale]
  }
  // Feedback only quotes reviewed target vocabulary, never the child's raw speech.
  const normalized=' '+normalizeHealthSpeech(transcript)+' '
  const used=step.allOf.map(group=>group.find(word=>normalized.includes(' '+normalizeHealthSpeech(word)+' '))).filter(Boolean).slice(0,2).join(', ')
  const praise={en:`Good English practice: ${used}. `,hi:`अच्छा अंग्रेज़ी अभ्यास: ${used}। `,mr:`छान इंग्रजी सराव: ${used}. `}[locale]
  return praise+(stage+1===HEALTH_ASSESSMENT_STAGE?session.teacherPrompt[locale]:healthPracticeStep(session,stage+1)!.prompt[locale])
}
