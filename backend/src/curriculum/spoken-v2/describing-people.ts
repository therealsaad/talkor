import { createHash } from 'node:crypto'
import data from './describing-people.json'
import { SPOKEN_PRIYA_VOICE } from './fixed-narration-manifest'

export type DescribingPeopleLocale = 'en' | 'hi' | 'mr'
export type DescribingPeopleTurnProfile = 'short-sentence' | 'conversational' | 'multi-sentence' | 'assessment'
export type DescribingPeopleSentenceMode = 'demo' | 'guided' | 'independent' | 'assessment'

export type DescribingPeopleSession = (typeof data.sessions)[number]
export type DescribingPeopleCharacter = (typeof data.characters)[number]
export type DescribingPeopleCoreWord = (typeof data.coreVocabulary)[number]

export const DESCRIBING_PEOPLE_LEVEL_ID = 'spoken-v2-g05-l01'
export const DESCRIBING_PEOPLE_REVISION = data.revision
export const DESCRIBING_PEOPLE_DATA = data

/** Canonical S3 object key for a pre-generated Priya v7 narration clip. */
export function buildDescribingPeopleAudioKey(id: string, text: string, revision = DESCRIBING_PEOPLE_REVISION) {
  const textHash = createHash('sha256').update(text).digest('hex')
  const output = `${id}-${textHash.slice(0, 16)}.wav`
  const s3Key = `spoken-v2/class-05/level-01/narration/${revision}/${SPOKEN_PRIYA_VOICE}/${output}`
  return { textHash, output, s3Key, voice: SPOKEN_PRIYA_VOICE }
}

const CORE_WORD_SET = new Set(data.coreVocabulary.map(w => w.word.toLowerCase()))
const EXTENDED_WORD_SET = new Set(data.extendedVocabulary.map(w => w.word.toLowerCase()))

export function getDescribingPeopleSession(sessionId: string): DescribingPeopleSession | undefined {
  return data.sessions.find(s => s.id === sessionId)
}

export function isDescribingPeopleAnswerHidden(session: DescribingPeopleSession): boolean {
  return session.acceptance.independent || session.order === 11 || session.sentenceMode === 'assessment'
}

export function getListeningBudget(profile: DescribingPeopleTurnProfile) {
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

export type MultiSentenceRubricResult = {
  verdict: 'correct' | 'partial' | 'grammar_improvable' | 'retry' | 'unclear'
  accepted: boolean
  decisionSource: 'DETERMINISTIC_FALLBACK' | 'QWEN_SEMANTIC' | 'AI_SEMANTIC'
  wordCount: number
  sentenceCount: number
  coreWordsUsed: string[]
  extendedWordsUsed: string[]
  charactersMentioned: string[]
  grammarSignals: {
    hasIsOrAre: boolean
    hasHasOrHave: boolean
    hasComparative: boolean
    hasThan: boolean
    hasConnector: boolean
    hasBecause: boolean
    hasBoth: boolean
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
}

function normalize(text: string): string {
  return text.toLowerCase().replace(/[^a-z0-9\s'.!?,-]/g, ' ').replace(/\s+/g, ' ').trim()
}

// Recognize a question even when speech recognition omits terminal punctuation.
function hasQuestion(raw: string): boolean {
  const text = normalize(raw)
  const subject = '(?:she|he|they|anaya|kabir|riya|meera|aarav|aditya|you|we)'
  const auxiliary = '(?:is|are|does|do|did|can|could|would|has|have|will)'
  return new RegExp('\\b(?:(?:what|where|when|why|how|which|who)\\s+' + auxiliary + '|' + auxiliary + ')\\s+' + subject + '\\b', 'i').test(text) ||
    /\b(?:what|who)\s+(?:is|are)\s+\w+/i.test(text)
}

function countSentences(raw: string): number {
  const parts = normalize(raw).split(/[.!?]+/).map(p => p.trim()).filter(Boolean)
  const subject = '(?:aarav|riya|meera|kabir|anaya|aditya|he|she|they|both|my friend|i)'
  const verb = '(?:is|are|am|has|have|likes?|loves?|enjoys?|helps?|wears?|carries|returns|plays?|thinks?|reads?|makes?|shares?)'
  const clause = new RegExp('\\b' + subject + '\\s+' + verb + '\\b', 'gi')
  // Distinct clauses, not punctuation or repeated identical answers, are evidence.
  const evidence = new Set<string>()
  for (const part of parts) {
    const matches = [...part.matchAll(clause)]
    for (const [index, match] of matches.entries()) {
      const end = matches[index + 1]?.index ?? part.length
      const segment = part.slice(match.index!, end).replace(/\b(?:and|but|because|while)\s*$/i, '').trim()
      if (segment.split(/\s+/).length >= 3) evidence.add(segment)
    }
    if (hasQuestion(part)) evidence.add('question:' + part)
  }
  return evidence.size
}

/**
 * Deterministic evidence evaluator for Class 5 Level 1.
 * Used as fallback when Qwen is unreachable and to compute objective
 * text-derived rubric signals. NEVER fabricates pronunciation scores!
 */
export function evaluateDescribingPeopleDeterministic(
  session: DescribingPeopleSession,
  rawTranscript: string,
  locale: DescribingPeopleLocale = 'en',
  _timingEvidence?: { durationMs?: number; pauseCount?: number },
): MultiSentenceRubricResult {
  const answerHidden = isDescribingPeopleAnswerHidden(session)
  const cleaned = normalize(rawTranscript)
  const tokens = cleaned.replace(/[.,!?]/g, ' ').split(/\s+/).filter(Boolean)
  const wordCount = tokens.length
  const sentenceCount = countSentences(rawTranscript)
  const tokenSet = new Set(tokens)

  const coreWordsUsed = [...CORE_WORD_SET].filter(w =>
    tokenSet.has(w) ||
    (w === 'tall' && tokenSet.has('taller')) ||
    (w === 'short' && tokenSet.has('shorter')) ||
    (w === 'kind' && tokenSet.has('kinder')) ||
    (w === 'funny' && tokenSet.has('funnier')) ||
    (w === 'strong' && tokenSet.has('stronger')) ||
    (w === 'shy' && tokenSet.has('shyer')) ||
    (w === 'curly' && tokenSet.has('curlier')) ||
    (w === 'friendly' && tokenSet.has('friendlier'))
  )
  const extendedWordsUsed = [...EXTENDED_WORD_SET].filter(w => tokenSet.has(w))
  const charactersMentioned = session.characters.filter(c => tokenSet.has(c.toLowerCase()))

  const hasIsOrAre = /\b(is|are|am|'s|'re)\b/i.test(cleaned)
  const hasHasOrHave = /\b(has|have)\b/i.test(cleaned)
  const hasComparative = /\b(taller|shorter|kinder|stronger|funnier|quieter|shyer|curlier|friendlier|more\s+[a-z]{4,})\b/i.test(cleaned)
  const hasThan = /\bthan\b/i.test(cleaned)
  const hasConnector = /\b(and|but|because|while|both)\b/i.test(cleaned)
  const hasBecause = /\bbecause\b/i.test(cleaned)
  const hasBoth = /\bboth\b/i.test(cleaned)

  const hasTargetVocab = session.acceptance.requiredAnyVocab.some(w => tokenSet.has(w.toLowerCase()))
  const grammarHits = [hasIsOrAre, hasHasOrHave, hasComparative, hasThan, hasConnector, hasBecause, hasBoth].filter(Boolean).length

  // Score vocabulary & grammar from text evidence (1–4 scale)
  const vocabTargetCount = session.mode === 'assessment' ? 5 : session.turnProfile === 'multi-sentence' ? 3 : 1
  const totalUsefulVocab = coreWordsUsed.length + extendedWordsUsed.length
  const vocabularyScore =
    totalUsefulVocab >= vocabTargetCount && (hasTargetVocab || coreWordsUsed.length >= 2) ? (totalUsefulVocab >= vocabTargetCount + 1 ? 4 : 3)
      : totalUsefulVocab >= 1 ? 2 : 1

  const grammarScore =
    session.mode === 'assessment'
      ? (hasComparative && hasThan && hasIsOrAre && hasConnector ? 4 : hasComparative && hasIsOrAre ? 3 : hasIsOrAre || hasHasOrHave ? 2 : 1)
      : (grammarHits >= 2 ? 4 : grammarHits >= 1 ? 3 : wordCount >= 3 ? 2 : 1)

  // Clip duration includes silence and cannot establish oral fluency.
  const fluencyScore = null

  const strengths: string[] = []
  if (coreWordsUsed.length) strengths.push(`Used core words: ${coreWordsUsed.join(', ')}`)
  if (extendedWordsUsed.length) strengths.push(`Bonus vocabulary: ${extendedWordsUsed.join(', ')}`)
  if (hasComparative && hasThan) strengths.push('Used a comparative sentence with "than"')
  if (hasBecause) strengths.push('Supported a description with "because"')
  if (hasBoth) strengths.push('Compared both characters using "both"')

  // Detect common Class 5 grammar slip gently: "she is curly hair" / "he is hair"
  const curlyHairWithIs = /\b(?:is|are)\s+(?:a\s+)?curly\s+hair\b/i.test(cleaned)
  const missingThanWithComparative = hasComparative && !hasThan && session.acceptance.preferredGrammar.includes('than')

  let verdict: MultiSentenceRubricResult['verdict'] = 'retry'
  let accepted = false
  let focusSkill = 'Try adding one more describing word in a full sentence.'
  let feedbackMessage = ''

  if (wordCount === 0) {
    verdict = 'unclear'
    focusSkill = 'Speak clearly near the microphone.'
    feedbackMessage = locale === 'mr'
      ? 'मला आवाज स्पष्ट ऐकू आला नाही. कृपया पुन्हा बोल.'
      : locale === 'hi'
        ? 'आवाज़ साफ़ सुनाई नहीं दी। कृपया फिर से बोलो।'
        : "I didn't catch that clearly. Take a breath and try speaking again."
  } else if (curlyHairWithIs) {
    verdict = 'grammar_improvable'
    accepted = false
    focusSkill = 'Use "has" with hair: "She has curly hair."'
    feedbackMessage = locale === 'mr'
      ? 'छान प्रयत्न! केसांसाठी "has" वापर: "Riya has curly hair."'
      : locale === 'hi'
        ? 'अच्छा प्रयास! बालों के लिए "has" लगाओ: "Riya has curly hair."'
        : 'Nice idea! For hair we use "has": "Riya has curly hair." Give it another try!'
  } else if (missingThanWithComparative) {
    verdict = 'grammar_improvable'
    accepted = false
    focusSkill = 'Add "than" when comparing two characters: "taller than".'
    feedbackMessage = locale === 'mr'
      ? 'तुलना करताना "than" वापर, जसे: "Aarav is taller than Meera."'
      : locale === 'hi'
        ? 'तुलना करते समय "than" लगाओ, जैसे: "Aarav is taller than Meera."'
        : 'Great comparative! Remember to add "than" when comparing two people: "Aarav is taller than Meera."'
  } else if (session.order >= 14) {
    const requiredCore = session.order === 16 ? 5 : 3
    const minimumSentences = session.order === 14 ? 4 : 5
    if (wordCount >= session.acceptance.minWords && charactersMentioned.length >= 2 && sentenceCount >= minimumSentences && coreWordsUsed.length >= requiredCore && hasComparative && hasThan && hasConnector && hasIsOrAre) {
      verdict = 'correct'
      accepted = true
      focusSkill = 'Keep practising word stress and TH sounds in everyday stories!'
      feedbackMessage = 'Well done! You described both characters, used describing words, and compared them in connected sentences.'
    } else if (wordCount >= 10 && coreWordsUsed.length >= 2) {
      verdict = 'partial'
      accepted = false
      focusSkill = charactersMentioned.length < 2
        ? 'Describe both characters in the scene.'
        : !hasComparative
          ? 'Add a comparative sentence using "-er than" or "more ... than".'
          : 'Add a few more describing words and connected sentences.'
      feedbackMessage = `Good start! ${focusSkill}`
    } else {
      verdict = 'retry'
      focusSkill = 'Describe both characters, use describing words, and include a comparison.'
      feedbackMessage = 'Let us try again. Tell me about both characters and compare them in connected sentences.'
    }
  } else if (
    wordCount >= session.acceptance.minWords &&
    hasTargetVocab &&
    (session.order === 9 || hasIsOrAre || hasHasOrHave || (session.order === 11 && hasBecause)) &&
    (![7, 8].includes(session.order) || (hasComparative && hasThan && charactersMentioned.length >= 2)) &&
    (![11, 13].includes(session.order) || hasBecause) &&
    (session.order !== 11 || (charactersMentioned.includes('riya') && /\b(curly|hair|story|stories|storybooks?|books?|jokes?|funny)\b/i.test(cleaned))) &&
    (session.order !== 5 || (hasConnector && totalUsefulVocab >= 2)) &&
    (session.order !== 6 || sentenceCount >= 2) &&
    (session.order !== 12 || (sentenceCount >= 3 && totalUsefulVocab >= 2 &&
      charactersMentioned.includes('anaya') && /\b(likes?|loves?|enjoys?)\b/i.test(cleaned) && hasQuestion(rawTranscript))) &&
    (session.order !== 9 || ['think', 'thank', 'three', 'thin'].some(w => tokenSet.has(w)) && ['this', 'that', 'these', 'those', 'they', 'than'].some(w => tokenSet.has(w)))
  ) {
    verdict = 'correct'
    accepted = true
    focusSkill = 'Keep building richer sentences with "and", "but", or "because".'
    feedbackMessage = locale === 'mr'
      ? 'शाब्बास! तू छान आणि स्पष्ट इंग्रजी वाक्य बोललेस.'
      : locale === 'hi'
        ? 'शाबाश! तुमने बहुत अच्छा और साफ़ अंग्रेज़ी वाक्य बोला।'
        : strengths.length > 0
          ? `Well done! ${strengths[0]}.`
          : 'Great speaking! You expressed your idea clearly in English.'
  } else if (totalUsefulVocab >= 1 || wordCount >= 2) {
    verdict = 'partial'
    accepted = false
    focusSkill = `Build a complete sentence with ${session.acceptance.minWords}+ words.`
    feedbackMessage = session.acceptance.independent || session.sentenceMode === 'independent' || session.sentenceMode === 'assessment'
      ? 'Good effort! Add a little more detail in a full sentence.'
      : `Almost there! Try using the sentence frame: ${session.sentenceTemplate || 'My friend is ___.'}`
  } else {
    verdict = 'retry'
    focusSkill = `Try a word from this activity: ${session.coreWords.slice(0, 3).join(', ')}.`
    feedbackMessage = session.acceptance.independent ? 'Take your time. Try again using your own complete English sentences.' : `Nice try! ${session.hints[1] || session.hints[0] || focusSkill}`
  }

  if (!accepted && answerHidden) {
    focusSkill = session.order === 11 ? 'Name the mystery character and explain a clue in your own words.' :
      session.order === 12 ? 'Describe the new classmate, mention an interest, and ask a question.' :
      'Describe both characters in your own connected English sentences.'
    feedbackMessage = locale === 'hi'
      ? 'अच्छा प्रयास! दिए गए सवाल का जवाब अपने शब्दों में पूरे अंग्रेज़ी वाक्यों में दो।'
      : locale === 'mr'
        ? 'छान प्रयत्न! दिलेल्या प्रश्नाचे उत्तर स्वतःच्या शब्दांत पूर्ण इंग्रजी वाक्यांत दे.'
        : 'Good effort! ' + focusSkill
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
    grammarSignals: { hasIsOrAre, hasHasOrHave, hasComparative, hasThan, hasConnector, hasBecause, hasBoth },
    rubric: {
      vocabulary: { score: vocabularyScore, status: 'scored' },
      grammar: { score: grammarScore, status: 'scored' },
      fluency: { score: fluencyScore, status: 'unverified' },
      pronunciation: {
        score: null,
        status: 'unverified',
        note: 'Transcript-only evaluation cannot verify phoneme accuracy. Requires acoustic scoring or educator review.',
      },
    },
    strengths,
    focusSkill,
    feedbackMessage,
    suggestedExample: answerHidden ? null : session.demoSentence,
  }
}
