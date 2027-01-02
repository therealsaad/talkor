import { createHash } from 'node:crypto'
import data from './shopping-and-bargaining.json'
import { SPOKEN_PRIYA_VOICE } from './fixed-narration-manifest'

export type ShoppingLocale = 'en' | 'hi' | 'mr'
export type ShoppingTurnProfile = 'short-sentence' | 'conversational' | 'multi-sentence' | 'assessment'
export type ShoppingSentenceMode = 'demo' | 'guided' | 'independent' | 'assessment'

export type ShoppingSession = (typeof data.sessions)[number]
export type ShoppingInteraction = ShoppingSession['interactions'][number]

export const SHOPPING_BARGAINING_LEVEL_ID = 'spoken-v2-g05-l03'
export const SHOPPING_BARGAINING_REVISION = data.revision
export const SHOPPING_BARGAINING_DATA = data

/** Canonical S3 object key for a pre-generated Priya v7 narration clip. */
export function buildShoppingAudioKey(id: string, text: string, revision = SHOPPING_BARGAINING_REVISION) {
  const textHash = createHash('sha256').update(text).digest('hex')
  const output = `${id}-${textHash.slice(0, 16)}.wav`
  const s3Key = `spoken-v2/class-05/level-03/narration/${revision}/${SPOKEN_PRIYA_VOICE}/${output}`
  return { textHash, output, s3Key, voice: SPOKEN_PRIYA_VOICE }
}

const CORE_WORD_SET = new Set(data.coreVocabulary.map(w => w.word.toLowerCase()))
const EXTENDED_WORD_SET = new Set(data.extendedVocabulary.map(w => w.word.toLowerCase()))

export function getShoppingSession(sessionId: string): ShoppingSession | undefined {
  return data.sessions.find(s => s.id === sessionId)
}

export function getShoppingListeningBudget(profile: ShoppingTurnProfile) {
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

export type ShoppingRubricResult = {
  verdict: 'correct' | 'partial' | 'grammar_improvable' | 'retry' | 'unclear'
  accepted: boolean
  decisionSource: 'DETERMINISTIC_FALLBACK' | 'QWEN_SEMANTIC'
  wordCount: number
  sentenceCount: number
  coreWordsUsed: string[]
  extendedWordsUsed: string[]
  grammarSignals: {
    hasPoliteRequest: boolean
    hasPriceQuestion: boolean
    hasComparison: boolean
    hasThan: boolean
    hasReasonConnector: boolean
    hasRudeDemand: boolean
    hasRealPaymentRisk: boolean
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

const REAL_PAYMENT_RISK_PATTERN = /\b(credit card|debit card|cvv|otp|upi pin|bank account|card number|home address)\b/i
const RUDE_DEMAND_PATTERN = /^\s*(?:give me|gimme|hand me)\b(?!.*\bplease\b)/i

/**
 * Deterministic evidence evaluator for Class 5 Level 3 — Shopping and Bargaining.
 * Supports multi-interaction session turns, polite customer coaching, comparison
 * grammar checks, fictional exercise safety, and NEVER fabricates pronunciation scores.
 */
export function evaluateShoppingDeterministic(
  session: ShoppingSession,
  rawTranscript: string,
  locale: ShoppingLocale = 'en',
  timingEvidence?: { durationMs?: number },
  interaction?: ShoppingInteraction,
): ShoppingRubricResult {
  const cleaned = normalize(rawTranscript)
  const tokens = cleaned.replace(/[.,!?]/g, ' ').split(/\s+/).filter(Boolean)
  const wordCount = tokens.length
  const sentenceCount = countSentences(rawTranscript)
  const tokenSet = new Set(tokens)

  const coreWordsUsed = [...CORE_WORD_SET].filter(w =>
    tokenSet.has(w) ||
    (w === 'offer' && (tokenSet.has('offers') || tokenSet.has('offered'))) ||
    (w === 'bill' && tokenSet.has('bills')) ||
    (w === 'receipt' && tokenSet.has('receipts')) ||
    (w === 'discount' && tokenSet.has('discounts')) ||
    (w === 'customer' && tokenSet.has('customers')) ||
    (w === 'size' && tokenSet.has('sizes')) ||
    (w === 'exchange' && (tokenSet.has('exchanges') || tokenSet.has('exchanged')))
  )
  const extendedWordsUsed = [...EXTENDED_WORD_SET].filter(w => tokenSet.has(w))

  const hasPoliteRequest = /\b(please|could i|may i|would you|excuse me|thank you|thanks|good morning|hello)\b/i.test(cleaned)
  const hasPriceQuestion = /\b(how much|what is the price|how many coins|cost)\b/i.test(cleaned)
  const hasComparison = /\b(cheaper|more expensive|better quality|less expensive|bigger|smaller|more affordable)\b/i.test(cleaned)
  const hasThan = /\bthan\b/i.test(cleaned)
  const hasReasonConnector = /\b(because|but|so|if|and)\b/i.test(cleaned)
  const hasRudeDemand = RUDE_DEMAND_PATTERN.test(cleaned)
  const hasRealPaymentRisk = REAL_PAYMENT_RISK_PATTERN.test(cleaned)

  const requiredVocab = interaction?.requiredAny ?? session.acceptance.requiredAnyVocab
  const minWords = interaction?.minWords ?? session.acceptance.minWords
  const hasTargetVocab = requiredVocab.some(w => cleaned.includes(w.toLowerCase()))

  const vocabTargetCount = session.mode === 'assessment' ? 5 : session.turnProfile === 'multi-sentence' ? 2 : 1
  const totalUsefulVocab = coreWordsUsed.length + extendedWordsUsed.length
  const vocabularyScore =
    totalUsefulVocab >= vocabTargetCount && (hasTargetVocab || coreWordsUsed.length >= 2)
      ? (totalUsefulVocab >= vocabTargetCount + 1 ? 4 : 3)
      : totalUsefulVocab >= 1 ? 2 : 1

  const grammarHits = [hasPoliteRequest, hasPriceQuestion, hasComparison, hasThan, hasReasonConnector].filter(Boolean).length
  const grammarScore =
    session.mode === 'assessment'
      ? (hasPoliteRequest && hasComparison && hasThan && hasReasonConnector ? 4 : grammarHits >= 2 ? 3 : grammarHits >= 1 ? 2 : 1)
      : (grammarHits >= 2 ? 4 : grammarHits >= 1 ? 3 : wordCount >= 3 ? 2 : 1)

  const hasFluencyTiming = typeof timingEvidence?.durationMs === 'number' && timingEvidence.durationMs > 0
  const fluencyScore = hasFluencyTiming
    ? (wordCount >= 18 && sentenceCount >= 4 ? 4 : wordCount >= 8 && sentenceCount >= 2 ? 3 : wordCount >= 3 ? 2 : 1)
    : null

  const strengths: string[] = []
  if (coreWordsUsed.length) strengths.push(`Used shopping words: ${coreWordsUsed.join(', ')}`)
  if (hasPoliteRequest) strengths.push('Spoke like a polite, respectful customer')
  if (hasPriceQuestion) strengths.push('Asked the price clearly')
  if (hasComparison && hasThan) strengths.push('Compared products smoothly using "than"')

  const expensiverMistake = /\bexpensiver\b/i.test(cleaned)
  let verdict: ShoppingRubricResult['verdict'] = 'retry'
  let accepted = false
  let focusSkill = 'Use polite shopping English in a complete sentence.'
  let feedbackMessage = ''
  let safetyRedirect = false

  if (hasRealPaymentRisk) {
    verdict = 'retry'
    accepted = false
    safetyRedirect = true
    focusSkill = 'Use only fictional play coins — never share real card numbers, OTPs, or addresses.'
    feedbackMessage = 'Great safety reminder! In our classroom we only use fictional play coins. Never share real payment details or addresses.'
  } else if (wordCount === 0) {
    verdict = 'unclear'
    focusSkill = 'Speak clearly near the microphone.'
    feedbackMessage = locale === 'mr'
      ? 'आवाज स्पष्ट ऐकू आला नाही. कृपया पुन्हा बोल.'
      : locale === 'hi'
        ? 'आवाज़ साफ़ सुनाई नहीं दी। कृपया फिर से बोलो।'
        : "I didn't catch that clearly. Take a breath and try speaking again."
  } else if (expensiverMistake) {
    verdict = 'grammar_improvable'
    accepted = false
    focusSkill = 'Say "more expensive than" instead of "expensiver".'
    feedbackMessage = 'Good comparison idea! For long words like expensive, we say "more expensive than". Try saying it again!'
  } else if (hasRudeDemand) {
    verdict = 'grammar_improvable'
    accepted = false
    focusSkill = 'Soften requests with "Could I please…" or "May I have…".'
    feedbackMessage = 'Almost there! A polite customer says "Could I please have…" instead of "Give me". Let us try politely!'
  } else if (session.mode === 'assessment' && !interaction) {
    if (sentenceCount >= 4 && coreWordsUsed.length >= 5 && (hasPoliteRequest || hasComparison)) {
      verdict = 'correct'
      accepted = true
      focusSkill = 'Keep practising crisp /v/ and /w/ sounds in everyday conversations!'
      feedbackMessage = 'Outstanding at Bazaar Square! You used five or more shopping words politely and clearly.'
    } else if (wordCount >= 10 && coreWordsUsed.length >= 2) {
      verdict = 'partial'
      accepted = false
      focusSkill = coreWordsUsed.length < 5
        ? 'Include at least five shopping words such as offer, bill, receipt, quality, discount, or exchange.'
        : 'Add one polite request and a comparison using "cheaper than" or "more expensive than".'
      feedbackMessage = `Wonderful start! ${focusSkill}`
    } else {
      verdict = 'retry'
      focusSkill = 'Speak a polite shopping conversation using five target words.'
      feedbackMessage = 'Let us try once more! Include five shopping words and polite phrases.'
    }
  } else if (wordCount >= minWords && (hasTargetVocab || coreWordsUsed.length >= 1)) {
    verdict = 'correct'
    accepted = true
    focusSkill = 'Keep connecting your ideas smoothly with "but", "so", and "because".'
    feedbackMessage = locale === 'mr'
      ? 'शाब्बास! तू खूप नम्र आणि स्पष्ट इंग्रजी बोललेस.'
      : locale === 'hi'
        ? 'शाबाश! तुमने बहुत विनम्र और साफ़ अंग्रेज़ी बोली।'
        : strengths.length > 0
          ? `Well done! ${strengths[0]}.`
          : 'Great speaking! That sounded polite and natural.'
  } else if (totalUsefulVocab >= 1 || wordCount >= 2) {
    verdict = 'partial'
    accepted = false
    focusSkill = `Build a complete polite sentence with ${minWords}+ words.`
    feedbackMessage = (interaction?.template || session.sentenceTemplate)
      ? `Almost there! Try: ${interaction?.template || session.sentenceTemplate}`
      : 'Good start! Add a little more detail in a polite English sentence.'
  } else {
    verdict = 'retry'
    focusSkill = `Try using a word from this activity: ${session.coreWords.slice(0, 3).join(', ')}.`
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
    grammarSignals: { hasPoliteRequest, hasPriceQuestion, hasComparison, hasThan, hasReasonConnector, hasRudeDemand, hasRealPaymentRisk },
    rubric: {
      vocabulary: { score: vocabularyScore, status: 'scored' },
      grammar: { score: grammarScore, status: 'scored' },
      fluency: { score: fluencyScore, status: hasFluencyTiming ? 'scored' : 'unverified' },
      pronunciation: {
        score: null,
        status: 'unverified',
        note: 'Transcript-only evaluation cannot verify /v/ and /w/ acoustic accuracy. Requires acoustic scoring or educator review.',
      },
    },
    strengths,
    focusSkill,
    feedbackMessage,
    suggestedExample: session.sentenceMode === 'assessment' ? null : (interaction?.template || session.demoSentence),
    safetyRedirect,
  }
}
