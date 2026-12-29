import cards from './retelling.json'
import { sentenceFeedback } from './my-home'
import type { PreviewLocale, TeachingPrompt } from './teaching-feedback'

export const retellingId = 'spoken-v2-g06-l01'
export const retellingPrompts: TeachingPrompt[] = cards.map(({id, words, en, model, hi, mr}) => ({
  id, words, question: en, model, independent: !model, locale: {hi, mr},
}))

export function retellingNarration(p: TeachingPrompt, locale: PreviewLocale) {
  const line = [p.question, p.model].filter(Boolean).join(' ')
  return locale === 'en' ? {text: line, englishReturn: ''}
    : {text: p.locale[locale], englishReturn: line}
}

// Require three ordered events. Transcription cannot establish intonation or pronunciation.
export function riverStory(text: string) {
  const parts = text.split(/\b(first|then|finally)\b/)
  if (parts.length !== 7 || parts[1] !== 'first' || parts[3] !== 'then' || parts[5] !== 'finally') return false
  const [, , start, , middle, , end] = parts
  return /\b(went|walked|came|ran|reached|visited|was|arrived)\b/.test(start)
    && /\b(river|stream|bank|riverside|water)\b/.test(start)
    && /\b(saw|found|noticed|spotted|jumped|caught|stuck|trapped|was)\b/.test(middle)
    && /\b(fish|net)\b/.test(middle)
    && /\b(saved|helped|freed|released|rescued|opened|cut|escaped|swam|let)\b/.test(end)
    && /\b(fish|it|net|away|free|him|her)\b/.test(end)
}

export function retellingFeedback(p: TeachingPrompt, transcript: string, locale: PreviewLocale) {
  const response = sentenceFeedback(p, /\p{L}/u.test(transcript) ? transcript : '', locale, riverStory, {
    en: 'Tell me where he went, what he saw and how he helped. Use first, then and finally.',
    ...p.locale,
  })
  if (response.advance) response.message = p.independent ? 'You told the whole adventure in order. Well done!' : 'Nicely said!'
  else if (p.model && locale === 'en') response.message = 'Listen and repeat.'
  return response
}
