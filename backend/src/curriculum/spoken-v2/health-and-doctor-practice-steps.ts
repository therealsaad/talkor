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
  const wantsRepeat=/\b(?:repeat|say (?:it|that|the question) again|say again|could not hear|did not hear|didn't hear|say it slowly|speak slowly)\b/.test(normalized)
    || /(?:फिर से बोलो|दोबारा बोलो|पुन्हा सांग|ऐकू आले नाही)/u.test(raw)
  const wantsLanguage=/\b(?:explain|say|translate|tell|speak)\b.*\b(?:hindi|marathi|english)\b/.test(normalized)
    || /(?:हिंदी में समझाओ|मराठीत सांग|इंग्रजीत सांग)/u.test(raw)
  const wantsMeaning=/\b(?:meaning|mean|define|definition|what is|what are|translate)\b/.test(normalized)
    || /(?:मतलब|अर्थ|म्हणजे काय)/u.test(raw)
  const wantsPronunciation=/\b(?:pronounce|pronunciation|say the word|how to say)\b/.test(normalized)
    || /(?:उच्चार|उच्चारण)/u.test(raw)
  const wantsGrammar=/\b(?:grammar|why do we say|why is it|how (?:do|can) i make a sentence|how to make a sentence|i do not understand|i don't understand)\b/.test(normalized)
    || /(?:समझ नहीं आया|समजले नाही|व्याकरण)/u.test(raw)
  const hidden=stage===HEALTH_ASSESSMENT_STAGE||session.acceptance.independent||session.sentenceMode==='assessment'||session.sentenceMode==='independent'
  if(wantsRepeat)return {locale:language,message:question}
  const allowed=[...session.coreWords,...session.extendedWords]
  const term=allowed.find(word=>(' '+normalized+' ').includes(' '+normalizeHealthSpeech(word)+' '))
  if(hidden){
    // A language request can replay the question but cannot reveal an assessed answer.
    return wantsLanguage?{locale:language,message:question}:null
  }
  if(wantsGrammar&&!term){
    const coaching={en:'We are practising '+session.grammarTarget+'. Try this question in your own English. ',hi:'आज का अंग्रेज़ी अभ्यास है: '+session.grammarTarget+'। अपने शब्दों में जवाब दो। ',mr:'आजचा इंग्रजी सराव: '+session.grammarTarget+'. स्वतःच्या शब्दांत उत्तर दे. '}[language]
    return {locale:language,message:coaching+question}
  }
  if(!term||(!wantsMeaning&&!wantsPronunciation&&!wantsLanguage)){
    return wantsLanguage?{locale:language,message:question}:null
  }
  const entry=[...HEALTH_DOCTOR_DATA.coreVocabulary,...HEALTH_DOCTOR_DATA.extendedVocabulary].find(word=>normalizeHealthSpeech(word.word)===normalizeHealthSpeech(term))
  if(!entry)return null
  const meaning=language==='hi'?entry.meaningHi:language==='mr'?entry.meaningMr:entry.meaningEn
  if(wantsPronunciation){
    const syllables=entry.syllables.join(' - ')
    const cue={en:'Listen to the word: ',hi:'यह अंग्रेज़ी शब्द सुनो: ',mr:'हा इंग्रजी शब्द ऐक: '}[language]
    return {locale:language,message:cue+entry.word+'. '+syllables+'. '+question}
  }
  return {locale:language,message:entry.word+'. '+meaning+' '+question}
}
/** Interruption-only turns cannot pass an exercise even if the speech sounds
 * like an answer. Re-present the reviewed question before normal capture resumes. */
export function healthInterruptionHelp(session: HealthDoctorSession,stage:number,transcript:string,locale:HealthDoctorLocale) {
  const recognized=healthClarification(session,stage,transcript,locale)
  if(recognized)return recognized
  const question=stage===HEALTH_ASSESSMENT_STAGE?session.teacherPrompt[locale]:healthPracticeStep(session,stage)!.prompt[locale]
  const intro=healthSafetyRedirect(transcript)
    ? {en:'This is fictional English practice. If you have a real health concern, tell a trusted adult. ',hi:'यह काल्पनिक अंग्रेज़ी अभ्यास है। असली स्वास्थ्य चिंता हो तो भरोसेमंद बड़े को बताओ। ',mr:'हा काल्पनिक इंग्रजी सराव आहे. खरी आरोग्याची चिंता असल्यास विश्वासू मोठ्या व्यक्तीला सांग. '}[locale]
    : {en:'I paused so you could ask a question. Listen to the whole question, then give your answer. ',hi:'मैं रुकी ताकि तुम सवाल पूछ सको। पूरा सवाल सुनो, फिर जवाब दो। ',mr:'तुला प्रश्न विचारता यावा म्हणून मी थांबले. पूर्ण प्रश्न ऐक, मग उत्तर दे. '}[locale]
  return {locale,message:intro+question}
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
