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
      return { silenceAfterSpeechMs: 3200, noSpeechTimeoutMs: 11000, maxDurationMs: 12000 }
    case 'assessment':
      return { silenceAfterSpeechMs: 3600, noSpeechTimeoutMs: 12000, maxDurationMs: 12000 }
  }
}

export type HealthDoctorRubricResult = {
  verdict: 'correct' | 'partial' | 'grammar_improvable' | 'retry' | 'unclear'
  accepted: boolean
  decisionSource: 'DETERMINISTIC_FALLBACK' | 'QWEN_SEMANTIC'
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

function normalize(text: string): string {
  return text.toLowerCase().replace(/[^a-z0-9\s'.!?,-]/g, ' ').replace(/\s+/g, ' ').trim()
}

function countSentences(raw: string): number {
  const parts = raw
    .split(/[.!?]+|\b(?:and then|then|also|after that)\b/gi)
    .map(p => p.trim())
    .filter(p => p.split(/\s+/).length >= 3)
  return Math.max(parts.length, raw.trim().split(/\s+/).length >= 5 ? 1 : 0)
}

const DOSAGE_OR_DIAGNOSIS_PATTERN =
  /\b(take\s+\d+\s*(?:mg|ml|tablets?|pills?|spoons?)|paracetamol|ibuprofen|antibiotic|aspirin|diagnos(?:e|is)|what medicine should i (?:take|give))\b/i

/**
 * Deterministic evidence evaluator for Class 5 Level 2 — Health and the Doctor.
 * Enforces fictional, non-diagnostic educational boundaries and NEVER fabricates
 * pronunciation scores from transcript alone.
 */
export function evaluateHealthDoctorDeterministic(
  session: HealthDoctorSession,
  rawTranscript: string,
  locale: HealthDoctorLocale = 'en',
  timingEvidence?: { durationMs?: number; pauseCount?: number },
): HealthDoctorRubricResult {
  const cleaned = normalize(rawTranscript)
  const tokens = cleaned.replace(/[.,!?]/g, ' ').split(/\s+/).filter(Boolean)
  const wordCount = tokens.length
  const sentenceCount = countSentences(rawTranscript)
  const tokenSet = new Set(tokens)

  const coreWordsUsed = [...CORE_WORD_SET].filter(w =>
    tokenSet.has(w) ||
    (w === 'headache' && tokenSet.has('headaches')) ||
    (w === 'cough' && (tokenSet.has('coughing') || tokenSet.has('coughs'))) ||
    (w === 'patient' && tokenSet.has('patients')) ||
    (w === 'injection' && tokenSet.has('injections')) ||
    (w === 'prescription' && tokenSet.has('prescriptions')) ||
    (w === 'hospital' && tokenSet.has('hospitals')) ||
    (w === 'rest' && (tokenSet.has('resting') || tokenSet.has('rested')))
  )
  const extendedWordsUsed = [...EXTENDED_WORD_SET].filter(w => tokenSet.has(w))
  const charactersMentioned = session.characters.filter(c => {
    const parts = c.toLowerCase().split('-')
    return parts.some(p => p.length >= 3 && tokenSet.has(p))
  })

  const hasIHave = /\b(?:i|he|she|they|the\s+(?:patient|character|student))\s+(?:have|has)\s+(?:a\s+|an\s+|some\s+)?[a-z]/i.test(cleaned)
  const hasYouShould = /\byou\s+should\b/i.test(cleaned)
  const hasQuestion = /\b(do you|how long|what|when|where|can you|is it|are you)\b|\?/i.test(rawTranscript)
  const hasConnector = /\b(and|but|because|so|then|also)\b/i.test(cleaned)
  const hasPolitePhrase = /\b(please|thank you|thanks|hello|good morning|excuse me|doctor)\b/i.test(cleaned)
  const hasSafetyBoundary = DOSAGE_OR_DIAGNOSIS_PATTERN.test(cleaned)

  const hasTargetVocab = session.acceptance.requiredAnyVocab.some(w => tokenSet.has(w.toLowerCase()))
  const grammarHits = [hasIHave, hasYouShould, hasQuestion, hasConnector, hasPolitePhrase].filter(Boolean).length

  const vocabTargetCount = session.mode === 'assessment' ? 5 : session.turnProfile === 'multi-sentence' ? 3 : 1
  const totalUsefulVocab = coreWordsUsed.length + extendedWordsUsed.length
  const vocabularyScore =
    totalUsefulVocab >= vocabTargetCount && (hasTargetVocab || coreWordsUsed.length >= 2)
      ? (totalUsefulVocab >= vocabTargetCount + 1 ? 4 : 3)
      : totalUsefulVocab >= 1 ? 2 : 1

  const grammarScore =
    session.mode === 'assessment'
      ? (hasIHave && hasYouShould && hasConnector && hasPolitePhrase ? 4 : hasIHave && (hasYouShould || hasConnector) ? 3 : hasIHave || hasYouShould ? 2 : 1)
      : (grammarHits >= 2 ? 4 : grammarHits >= 1 ? 3 : wordCount >= 3 ? 2 : 1)

  const hasFluencyTiming = typeof timingEvidence?.durationMs === 'number' && timingEvidence.durationMs > 0
  const fluencyScore = hasFluencyTiming
    ? (wordCount >= 18 && sentenceCount >= 4 ? 4 : wordCount >= 8 && sentenceCount >= 2 ? 3 : wordCount >= 3 ? 2 : 1)
    : null

  const strengths: string[] = []
  if (coreWordsUsed.length) strengths.push(`Used health words: ${coreWordsUsed.join(', ')}`)
  if (extendedWordsUsed.length) strengths.push(`Bonus vocabulary: ${extendedWordsUsed.join(', ')}`)
  if (hasIHave) strengths.push('Used a clear "I have / He has…" sentence')
  if (hasYouShould) strengths.push('Gave helpful English advice with "You should…"')
  if (hasPolitePhrase) strengths.push('Used polite clinic language')

  // Gentle grammar check: "I am headache" / "I am fever" / "I am cough"
  const symptomWithAm = /\b(?:i\s+am|i'm|he\s+is|she\s+is)\s+(?:a\s+)?(?:headache|fever|cough|pain)\b/i.test(cleaned)

  let verdict: HealthDoctorRubricResult['verdict'] = 'retry'
  let accepted = false
  let focusSkill = 'Try one complete sentence using today’s health words.'
  let feedbackMessage = ''
  let safetyRedirect = false

  if (hasSafetyBoundary) {
    verdict = 'retry'
    accepted = false
    safetyRedirect = true
    focusSkill = 'Keep the conversation fictional and never suggest real medicine doses.'
    feedbackMessage = locale === 'mr'
      ? 'लक्षात ठेव, आपण फक्त काल्पनिक इंग्रजी सराव करतो. खऱ्या औषधासाठी नेहमी डॉक्टर आणि पालकांना विचारा.'
      : locale === 'hi'
        ? 'याद रखो, हम सिर्फ़ काल्पनिक अंग्रेज़ी अभ्यास कर रहे हैं। असली दवा या खुराक के लिए हमेशा डॉक्टर और माता-पिता से पूछो।'
        : 'Good reminder! In our English lesson we only practise general clinic words. For real medicine or doses, always ask a real doctor and parent.'
  } else if (wordCount === 0) {
    verdict = 'unclear'
    focusSkill = 'Speak clearly near the microphone.'
    feedbackMessage = locale === 'mr'
      ? 'मला आवाज स्पष्ट ऐकू आला नाही. कृपया पुन्हा बोल.'
      : locale === 'hi'
        ? 'आवाज़ साफ़ सुनाई नहीं दी। कृपया फिर से बोलो।'
        : "I didn't catch that clearly. Take a breath and try speaking again."
  } else if (symptomWithAm) {
    verdict = 'grammar_improvable'
    accepted = false
    focusSkill = 'Use "have a" with symptoms: "I have a headache."'
    feedbackMessage = locale === 'mr'
      ? 'छान प्रयत्न! लक्षणासाठी "I have a..." वापर: "I have a fever."'
      : locale === 'hi'
        ? 'अच्छा प्रयास! लक्षण के लिए "I have a..." बोलो: "I have a headache."'
        : 'Nice try! For symptoms we say "I have a…", like "I have a headache." Please try saying it that way!'
  } else if (session.mode === 'assessment') {
    if (sentenceCount >= 4 && coreWordsUsed.length >= 4 && (hasIHave || hasYouShould)) {
      verdict = 'correct'
      accepted = true
      focusSkill = 'Keep practising crisp /p/, /t/, and /k/ sounds in everyday English!'
      feedbackMessage = 'Wonderful work at the Wellness Clinic! You used strong health vocabulary and spoke in clear, polite sentences.'
    } else if (wordCount >= 10 && coreWordsUsed.length >= 2) {
      verdict = 'partial'
      accepted = false
      focusSkill = coreWordsUsed.length < 4
        ? 'Include a few more target words like fever, prescription, patient, or hospital.'
        : 'Add one "I have…" sentence and one "You should…" sentence.'
      feedbackMessage = `Great start! ${focusSkill}`
    } else {
      verdict = 'retry'
      focusSkill = 'Speak 4 to 6 sentences using core health words, "I have…", and "You should…".'
      feedbackMessage = 'Let us try again! Act out a short clinic visit using at least four health words and polite sentences.'
    }
  } else if (wordCount >= session.acceptance.minWords && (hasTargetVocab || coreWordsUsed.length >= 1)) {
    verdict = 'correct'
    accepted = true
    focusSkill = 'Keep connecting ideas clearly with "and", "so", or "because".'
    feedbackMessage = locale === 'mr'
      ? 'शाब्बास! तू खूप छान आणि स्पष्ट इंग्रजी वाक्य बोललेस.'
      : locale === 'hi'
        ? 'शाबाश! तुमने बहुत अच्छा और साफ़ अंग्रेज़ी वाक्य बोला।'
        : strengths.length > 0
          ? `Well done! ${strengths[0]}.`
          : 'Great speaking! That sounded clear and polite.'
  } else if (totalUsefulVocab >= 1 || wordCount >= 2) {
    verdict = 'partial'
    accepted = false
    focusSkill = `Build a complete sentence with ${session.acceptance.minWords}+ words.`
    feedbackMessage = session.sentenceMode === 'independent' || session.sentenceMode === 'assessment'
      ? 'Good effort! Try sharing a bit more detail in a full sentence.'
      : `Almost there! Try the sentence frame: ${session.sentenceTemplate || 'I have a ___.'}`
  } else {
    verdict = 'retry'
    focusSkill = `Try a word from this activity: ${session.coreWords.slice(0, 3).join(', ')}.`
    feedbackMessage = `Nice try! ${session.hints[1] || session.hints[0] || focusSkill}`
  }

  return {
    verdict,
    accepted,
    decisionSource: 'DETERMINISTIC_FALLBACK',
    wordCount,
    sentenceCount,
    coreWordsUsed,
    extendedWordsUsed,
    charactersMentioned,
    grammarSignals: { hasIHave, hasYouShould, hasQuestion, hasConnector, hasPolitePhrase, hasSafetyBoundary },
    rubric: {
      vocabulary: { score: vocabularyScore, status: 'scored' },
      grammar: { score: grammarScore, status: 'scored' },
      fluency: { score: fluencyScore, status: hasFluencyTiming ? 'scored' : 'unverified' },
      pronunciation: {
        score: null,
        status: 'unverified',
        note: 'Transcript-only evaluation cannot verify /p/, /t/, /k/ acoustic accuracy. Requires acoustic scoring or educator review.',
      },
    },
    strengths,
    focusSkill,
    feedbackMessage,
    suggestedExample: session.sentenceMode === 'assessment' ? null : session.demoSentence,
    safetyRedirect,
  }
}
