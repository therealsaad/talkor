import cards from './directions.json'
import type { TeachingPrompt, PreviewLocale } from './teaching-feedback'
import { sentenceFeedback } from './my-home'

export const directionsId = 'spoken-v2-g06-l02'
export const directionsPrompts: TeachingPrompt[] = cards.map(({id,words,en,model,hi,mr}) => ({
  id, words, question: en, model, independent: !model, locale: {hi,mr},
}))
export const directionsEnd = directionsPrompts.findIndex(p => p.independent)

export function directionsFeedback(p: TeachingPrompt, transcript: string, locale: PreviewLocale) {
  const heardWords: string[] = transcript.toLowerCase().match(/[a-z]+/g) ?? []
  const accepted = !!p.model && p.words.every(word => heardWords.includes(word.toLowerCase()))
  const heard = heardWords.join(' ')
  return sentenceFeedback(p, heard, locale, () => false, {en:p.question,...p.locale}, accepted)
}
