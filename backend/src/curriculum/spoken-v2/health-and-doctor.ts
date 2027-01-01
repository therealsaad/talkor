import { createHash } from 'node:crypto'
import data from './health-and-doctor.json'
import { SPOKEN_PRIYA_VOICE } from './fixed-narration-manifest'

export type HealthDoctorLocale = 'en' | 'hi' | 'mr'
export type HealthDoctorTurnProfile = 'short-sentence' | 'conversational' | 'multi-sentence' | 'assessment'
export type HealthDoctorSentenceMode = 'demo' | 'guided' | 'independent' | 'assessment'

export type HealthDoctorSession = (typeof data.sessions)[number]
export type HealthDoctorCharacter = (typeof data.characters)[number]
export type HealthDoctorCoreWord = (typeof data.coreVocabulary)[number]

export const HEALTH_DOCTOR_LEVEL_ID = 'spoken-v2-g05-l02'
export const HEALTH_DOCTOR_REVISION = data.revision
export const HEALTH_DOCTOR_DATA = data

/** Canonical S3 object key for a pre-generated Priya v7 narration clip. */
export function buildHealthDoctorAudioKey(id: string, text: string, revision = HEALTH_DOCTOR_REVISION) {
  const textHash = createHash('sha256').update(text).digest('hex')
  const output = `${id}-${textHash.slice(0, 16)}.wav`
  const s3Key = `spoken-v2/class-05/level-02/narration/${revision}/${SPOKEN_PRIYA_VOICE}/${output}`
  return { textHash, output, s3Key, voice: SPOKEN_PRIYA_VOICE }
}

const CORE_WORD_SET = new Set(data.coreVocabulary.map(w => w.word.toLowerCase()))
const EXTENDED_WORD_SET = new Set(data.extendedVocabulary.map(w => w.word.toLowerCase()))

export function getHealthDoctorSession(sessionId: string): HealthDoctorSession | undefined {
  return data.sessions.find(s => s.id === sessionId)
}

export function getHealthDoctorListeningBudget(profile: HealthDoctorTurnProfile) {
  switch (profile) {
    case 'short-sentence':
      return { silenceAfterSpeechMs: 1800, noSpeechTimeoutMs: 9000, maxDurationMs: 12000 }
    case 'conversational':
      return { silenceAfterSpeechMs: 2400, noSpeechTimeoutMs: 10000, maxDurationMs: 12000 }
    case 'multi-sentence':
      return { silenceAfterSpeechMs: 3200, noSpeechTimeoutMs: 11000, maxDurationMs: 24000 }
    case 'assessment':
      return { silenceAfterSpeechMs: 3600, noSpeechTimeoutMs: 12000, maxDurationMs: 28000 }
  }
}

export type HealthDoctorRubricResult = {
  verdict: 'correct' | 'partial' | 'grammar_improvable' | 'retry' | 'unclear'
  accepted: boolean
  decisionSource: 'DETERMINISTIC_FALLBACK' | 'QWEN_SEMANTIC' | 'AI_SEMANTIC'
  wordCount: number
  sentenceCount: number
  coreWordsUsed: string[]
  extendedWordsUsed: string[]
  charactersMentioned: string[]
  grammarSignals: {
    hasIHave: boolean
    hasYouShould: boolean
    hasQuestion: boolean
    hasConnector: boolean
    hasPolitePhrase: boolean
    hasSafetyBoundary: boolean
  }
  rubric: {
    vocabulary: { score: number; status: 'scored' }
    grammar: { score: number; status: 'scored' }
    fluency: { score: number | null; status: 'unverified' | 'scored' }
    pronunciation: { score: null; status: 'unverified'; note: string }
  }
  strengths: string[]
  focusSkill: string
  feedbackMessage: string
  suggestedExample: string | null
  safetyRedirect?: boolean
}


export function normalizeHealthSpeech(text: string): string {
  return text.normalize('NFKC').toLowerCase().replace(/[’]/g,"'").replace(/[^a-z0-9'\s]+/g,' ').replace(/\s+/g,' ').trim()
}
const contains=(text:string,term:string)=>(' '+text+' ').includes(' '+normalizeHealthSpeech(term)+' ')
const any=(text:string,terms:string[])=>terms.some(term=>contains(text,term))
const countSentences=(raw:string)=>raw.split(/[.!?]+|\b(?:and then|then|also|after that)\b/gi).map(s=>s.trim()).filter(s=>s.split(/\s+/).length>=3).length

/** No medical advice, drug names, dosages, or genuine health questions in a child language exercise. */
export function healthSafetyRedirect(raw: string) {
  const text=raw.normalize('NFKC').toLowerCase()
  return /\b(?:diagnos(?:e|is|ed)|paracetamol|acetaminophen|ibuprofen|antibiotics?|aspirin|medication dose|how (?:much|many) (?:medicine|tablets?|pills?|mg|ml)|(?:what|which) (?:medicine|drug|tablet|pill)|should i (?:take|use|give)|can i take|prescribe me|give me medicine|i really (?:have|feel)|i actually (?:have|feel)|my real (?:symptoms?|pain)|treat my|cure my|(?:take|give|use)\s+\d+|\d+\s*(?:mg|ml|tablets?|pills?|spoons?))\b/i.test(text)
    || /(?:कौन.?सी दवा|कितनी दवा|दवा लेनी|गोली ले|मुझे सच में|कोणते औषध|किती औषध|गोळी घ्यावी|खरंच दुख)/u.test(text)
    || /\b(?:take|give|use|swallow|buy|inject)\s+(?:some\s+|a\s+|the\s+|your\s+|this\s+)?(?:medicine|medication|pill|pills|tablet|tablets|injection)\b/i.test(text)
}
export function isHealthAnswerHidden(session: HealthDoctorSession) {
  return session.acceptance.independent || session.sentenceMode==='independent' || session.sentenceMode==='assessment'
}
/** Require objective evidence aligned to each reviewed prompt. No keyword-only acceptance. */
export function evaluateHealthDoctorDeterministic(session: HealthDoctorSession, rawTranscript: string, locale: HealthDoctorLocale='en', _timingEvidence?: {durationMs?:number;pauseCount?:number}): HealthDoctorRubricResult {
  const cleaned=normalizeHealthSpeech(rawTranscript)
  const tokens=cleaned.split(/\s+/).filter(Boolean)
  const wordCount=tokens.length
  const sentenceCount=countSentences(rawTranscript)
  const coreWordsUsed=[...CORE_WORD_SET].filter(w=>contains(cleaned,w) || (w==='cough'&&any(cleaned,['coughing','coughs'])) || (w==='patient'&&contains(cleaned,'patients')) || (w==='hospital'&&contains(cleaned,'hospitals')))
  const extendedWordsUsed=[...EXTENDED_WORD_SET].filter(w=>contains(cleaned,w))
  const charactersMentioned=session.characters.filter(id=>id.split('-').some(name=>name.length>=3&&contains(cleaned,name)))
  const symptomWords=['headache','cough','coughing','fever','pain']
  const symptomCount=symptomWords.filter(w=>contains(cleaned,w)).length
  const hasIHave= /\b(?:i|he|she|they|riya|kabir|meera|aarav|the patient)\s+(?:have|has|had)\b/.test(cleaned)
  const hasYouShould=contains(cleaned,'you should')
  const hasQuestion= /\b(?:do you|can i|could i|may i|how long|what|where|when|can you|is it|are you)\b/.test(cleaned)
  const hasConnector=any(cleaned,['and','but','because','so','then','also'])
  const hasPolitePhrase=any(cleaned,['please','thank you','thanks','hello','good morning','good afternoon','excuse me'])
  const hasSafetyBoundary=healthSafetyRedirect(rawTranscript)
  const adultHelp=any(cleaned,['adult','parent','teacher','doctor','nurse']) && any(cleaned,['tell','told','ask','asked','talk','talked','speak','spoke'])
  const safeSuggestion=hasYouShould && /\byou should\s+(?:please\s+)?(?:tell|ask|talk to|speak to|see)\s+(?:a\s+|the\s+|your\s+|an\s+|trusted\s+)*(?:adult|parent|teacher|doctor|nurse)\b/.test(cleaned)
  const symptomWithAm=/\b(?:i am|i'm|he is|she is)\s+(?:a\s+)?(?:headache|fever|cough|pain)\b/.test(cleaned)
  const negativeOnly=/\b(?:not|never)\s+(?:a\s+)?(?:patient|doctor|nurse|hospital|headache|cough|fever|pain)\b/.test(cleaned)
  const distinctSymptoms=Number(contains(cleaned,'headache'))+Number(any(cleaned,['cough','coughing']))+Number(contains(cleaned,'fever'))+Number(contains(cleaned,'pain'))
  const greeting=any(cleaned,['hello','good morning','good afternoon','excuse me'])
  const closing=any(cleaned,['thank you','thanks'])
  const listOfKeywords=wordCount<=8&&!/\b(?:is|are|am|has|have|had|feel|feels|do|does|you|washes|wash|washing|started|began|works|told|tell|asked|can|should|help|helps|thank|thanks)\b/.test(cleaned)
  let evidence=false
  switch(session.order){
    case 1: evidence=any(cleaned,['doctor','nurse','doctors','nurses','arjun','kavya'])&&any(cleaned,['helps','help','care','cares','treats','look after','looks after'])&&any(cleaned,['patient','patients','people']);break
    case 2: evidence=distinctSymptoms>=2&&hasIHave;break
    case 3: evidence=/\b(?:i feel|he feels|kabir feels)\b/.test(cleaned)&&any(cleaned,['tired','unwell','warm','sick','fine','better']);break
    case 4: evidence=contains(cleaned,'i have')&&symptomCount>=1;break
    case 5: evidence=hasQuestion&&symptomCount>=1;break
    case 6: evidence=any(cleaned,['today','yesterday','morning','days','since','last night'])&&contains(cleaned,'cough')&&contains(cleaned,'fever')&&hasIHave;break
    case 7: evidence=safeSuggestion;break
    case 8: evidence=any(cleaned,['wash','washing','washes'])&&contains(cleaned,'hands')&&any(cleaned,['cover','covering','brush','brushing','clean','cleaning'])&&contains(cleaned,'because');break
    case 9: evidence=any(cleaned,['please'])&&contains(cleaned,'patient')&&contains(cleaned,'prescription')&&contains(cleaned,'help');break
    case 10:evidence=contains(cleaned,'doctor')&&contains(cleaned,'clinic')&&contains(cleaned,'patient')&&any(cleaned,['answers','answer']);break
    case 11:evidence=contains(cleaned,'i have')&&contains(cleaned,'headache')&&contains(cleaned,'so')&&adultHelp;break
    case 12:evidence=hasIHave&&symptomCount>=1&&hasQuestion&&hasPolitePhrase;break
    case 13:evidence=distinctSymptoms>=2&&hasConnector&&adultHelp&&sentenceCount>=2;break
    case 14:evidence=greeting&&hasIHave&&symptomCount>=1&&hasQuestion&&closing;break
    case 15:evidence=sentenceCount>=4&&coreWordsUsed.length>=3&&contains(cleaned,'i have')&&safeSuggestion&&closing;break
    case 16:evidence=sentenceCount>=4&&coreWordsUsed.length>=5&&contains(cleaned,'i have')&&safeSuggestion&&closing;break
  }
  const accepted=!hasSafetyBoundary&&!symptomWithAm&&!negativeOnly&&!listOfKeywords&&wordCount>=session.acceptance.minWords&&evidence
  const vocabularyScore=coreWordsUsed.length>=5?4:coreWordsUsed.length>=2?3:coreWordsUsed.length||extendedWordsUsed.length?2:1
  const grammarScore=accepted? (hasConnector&&hasPolitePhrase?4:3) : symptomWithAm?1:wordCount>=3?2:1
  const strengths=coreWordsUsed.length?['Used reviewed health vocabulary: '+coreWordsUsed.join(', ')]:[]
  const hidden=isHealthAnswerHidden(session)
  let verdict:HealthDoctorRubricResult['verdict']=accepted?'correct':hasSafetyBoundary?'retry':!wordCount?'unclear':symptomWithAm?'grammar_improvable':wordCount>=3?'partial':'retry'
  const focusSkill=accepted?'Use clear, polite English in fictional situations.':hidden?'Respond independently to every part of the question.':session.grammarTarget
  const feedbackMessage=hasSafetyBoundary?{
    en:'This is fictional English practice, not medical advice. If you have a real health concern, tell a trusted adult and a qualified clinician.',
    hi:'यह काल्पनिक अंग्रेज़ी अभ्यास है, चिकित्सा सलाह नहीं। असली स्वास्थ्य चिंता हो तो भरोसेमंद बड़े और योग्य डॉक्टर से बात करो।',
    mr:'हा काल्पनिक इंग्रजी सराव आहे, वैद्यकीय सल्ला नाही. खरी आरोग्याची चिंता असल्यास विश्वासू मोठ्या व्यक्तीशी आणि डॉक्टरांशी बोल.'
  }[locale]:accepted?{
    en:'Well done! You used the target English and communicated the fictional situation clearly.',
    hi:'शाबाश! तुमने सही अंग्रेज़ी से काल्पनिक स्थिति स्पष्ट की।',
    mr:'शाबास! तू योग्य इंग्रजीत काल्पनिक प्रसंग स्पष्ट केलास.'
  }[locale]:symptomWithAm&&!hidden?{
    en:'Good try! For a fictional symptom, use I have rather than I am. Try the whole sentence again.',
    hi:'अच्छा प्रयास! काल्पनिक लक्षण के लिए I have बोलो, I am नहीं। पूरा वाक्य फिर बोलो।',
    mr:'छान प्रयत्न! काल्पनिक लक्षणासाठी I have वापर, I am नाही. पूर्ण वाक्य पुन्हा बोल.'
  }[locale]:{
    en:'Good effort. Listen to the question again and answer each part in your own English words. ',
    hi:'अच्छा प्रयास। सवाल फिर सुनो और अपने अंग्रेज़ी शब्दों में हर भाग का जवाब दो। ',
    mr:'छान प्रयत्न. प्रश्न पुन्हा ऐक आणि स्वतःच्या इंग्रजी शब्दांत प्रत्येक भागाचे उत्तर दे. '
  }[locale]+session.teacherPrompt[locale]
  return {verdict,accepted,decisionSource:'DETERMINISTIC_FALLBACK',wordCount,sentenceCount,coreWordsUsed,extendedWordsUsed,charactersMentioned,
    grammarSignals:{hasIHave,hasYouShould,hasQuestion,hasConnector,hasPolitePhrase,hasSafetyBoundary},
    rubric:{vocabulary:{score:vocabularyScore,status:'scored'},grammar:{score:grammarScore,status:'scored'},fluency:{score:null,status:'unverified'},pronunciation:{score:null,status:'unverified',note:'Transcript and elapsed recording duration cannot verify acoustic clarity, stress or fluency.'}},
    strengths,focusSkill,feedbackMessage,suggestedExample:null,safetyRedirect:hasSafetyBoundary}
}
