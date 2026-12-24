import cards from './toys-and-play.json'
import type { TeachingPrompt, PreviewLocale } from './teaching-feedback'
import { sentenceFeedback } from './my-home'

export const toysId = 'spoken-v2-g02-l03'
export const toyPrompts: TeachingPrompt[] = cards.map((card, i) => ({
  id: toysId + '-s' + String(i + 1).padStart(2, '0'),
  words: card.model ? [card.scene] : cards.slice(0, 10).map(c => c.scene),
  model: card.model,
  independent: !card.model,
  question: card.en,
  locale: { hi: card.hi, mr: card.mr },
}))

// Transcribers may omit punctuation. Count distinct subject + predicate
// clauses, with a named toy and two details, never individual vocabulary hits.
export function describesFavouriteToy(text: string) {
  const normalized = text.toLowerCase().replace(/favourite/g, 'favorite')
    .replace(/[’']/g, "'").replace(/\bit's\b/g, 'it is')
    .replace(/[.,!?।\s]+/g, ' ').trim()
  const toy = /\b(ball|doll|kite|car|top|bat|game|swing|slide|balloon)\b/
  const clauses = normalized.split(/ (?=(?:my favorite toy|my toy|my (?:toy )?\w+|i|it|she|he|we|this) (?:is|has|can|have|play|like|love|fly|spin|hold|throw|catch|roll|hit|kick|goes|moves|looks|runs|spins|flies|bounces|wears|use|take)\b)/)
  let named = false
  const details = new Set<string>()
  for (const raw of clauses) {
    const clause = raw.replace(/ and$/, '')
    if (/\b(no|not|never|don't|isn't)\b/.test(clause)) continue
    const match = clause.match(/^(my favorite toy|my toy|my (?:toy )?\w+|i|it|she|he|we|this) (\w+)(?: (.+))?$/)
    if (!match) continue
    const [,subject,verb,rest=''] = match
    if (subject.startsWith('my ') && !/toy$/.test(subject) && !toy.test(subject)) continue
    if (!/^(?:is|has|can|have|play|like|love|fly|spin|hold|throw|catch|roll|hit|kick|goes|moves|looks|runs|spins|flies|bounces|wears|use|take)$/.test(verb)) continue
    if ((!rest || /^(a|an|the|my|with|on|and)$/.test(rest)) &&
        !/^(spins|flies|bounces|moves|runs)$/.test(verb)) continue
    if (toy.test(clause)) named = true
    details.add(clause)
  }
  return named && details.size >= 3
}

export function toyFeedback(prompt: TeachingPrompt, transcript: string, locale: PreviewLocale, semanticAccepted?:boolean) {
  return sentenceFeedback(prompt, transcript, locale, describesFavouriteToy, {
    en: 'Try three different sentences about your favourite toy.',
    hi: 'अपने पसंदीदा खिलौने पर तीन अलग वाक्य बोलने की कोशिश करो।',
    mr: 'तुझ्या आवडत्या खेळण्याबद्दल तीन वेगवेगळी वाक्ये बोलून बघ.',
  },semanticAccepted)
}
