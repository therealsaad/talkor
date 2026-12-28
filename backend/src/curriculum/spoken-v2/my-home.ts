import cards from './my-home.json'
import type { TeachingPrompt, PreviewLocale } from './teaching-feedback'

export const homeId = 'spoken-v2-g02-l02'
export const homePrompts: TeachingPrompt[] = cards.map((card, index) => ({
  id: homeId + '-s' + String(index + 1).padStart(2, '0'),
  words: [card.scene],
  model: card.model,
  independent: card.model === null,
  question: card.en,
  locale: { hi: card.hi, mr: card.mr },
}))

export function homeNarration(prompt: TeachingPrompt, locale: PreviewLocale) {
  const line = locale === 'en' ? prompt.question : prompt.locale[locale]
  if (!prompt.model) return { text: line, englishReturn: '' }
  const word = cards[homePrompts.findIndex(p => p.id === prompt.id)]?.word ?? prompt.words[0][0].toUpperCase() + prompt.words[0].slice(1)
  const model = word + '. ' + prompt.model
  return locale === 'en' ? { text: line + ' ' + model, englishReturn: '' } : { text: line, englishReturn: model }
}

const normalize = (text: string) => text.toLowerCase().replace(/[.,!?।\s]+/g, ' ').trim()

// A rehearsal observation only. Require description clauses, not a list of nouns.
// Never turn transcript evidence into pronunciation, mastery or a progress write.
export function describesRoom(text: string) {
  const objects = new Set<string>()
  const clauses = normalize(text).split(/ (?=there (?:is|are) |i (?:have|see) )/)
  for (const clause of clauses) {
    if (!/^(?:in my room )?(?:there is|there are|i have|i see) /.test(clause)) continue
    if (/\b(?:not|no|never|without)\b/.test(clause)) continue
    for (const match of clause.matchAll(/\b(bed|table|door|window|fan|light|chair|lamp|desk|clock|book|shelf|cupboard|rug|sofa|picture|pillow|toy|curtain|mirror|mat|plant)s?\b/g)) {
      objects.add(match[1])
    }
  }
  return objects.size >= 4
}

export function homeFeedback(prompt: TeachingPrompt, transcript: string, locale: PreviewLocale, semanticAccepted?:boolean) {
  return sentenceFeedback(prompt,transcript,locale,describesRoom,{en:'Try describing four different things in your room.',hi:'कमरे की चार अलग चीज़ों का वर्णन फिर से करो।',mr:'खोलीतील चार वेगवेगळ्या वस्तूंचे वर्णन पुन्हा कर.'},semanticAccepted)
}

export function sentenceFeedback(prompt: TeachingPrompt, transcript: string, locale: PreviewLocale,
  assess: (text: string) => boolean, independentRetry: Record<PreviewLocale,string>, semanticAccepted?:boolean) {
  const text = normalize(transcript)
  const heard = text.length > 0
  const spoken = text.replace(/\b2\b/g, 'two')
  const target = prompt.model && normalize(prompt.model)
  const word = prompt.words[0] + (spoken.startsWith('windows ') ? 's' : '')
  const advance = heard && (semanticAccepted ?? (target ? spoken === target || spoken === word + ' ' + target : assess(text)))
  const retry = prompt.independent
    ? independentRetry
    : {en:'Almost. Say the whole sentence with me.',hi:'फिर कोशिश करो। मेरे साथ पूरा वाक्य बोलो।',mr:'पुन्हा प्रयत्न कर. माझ्यासोबत पूर्ण वाक्य म्हण.'}
  return {
    heard, advance, retry: !advance,
    message: advance ? 'Perfect! Well done!' : retry[locale],
    englishReturn: advance ? '' : prompt.model ?? '',
  }
}

