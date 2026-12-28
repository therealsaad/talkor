import cards from './market.json'
import type { PreviewLocale, TeachingPrompt } from './teaching-feedback'
import { sentenceFeedback } from './my-home'

export const marketId = 'spoken-v2-g04-l02'
type Card = typeof cards[number]
const words = cards.slice(0, 10).map(card => card.title.toLowerCase())
export const marketPrompts: TeachingPrompt[] = cards.filter(card => !card.id.includes('-t')).map(card => ({
  id: card.id,
  words: cards.filter(turn => turn.id.split('-t')[0] === card.id)
    .map(turn => words[turn.art] ?? 'kilo'),
  question: card.en,
  model: card.model,
  independent: !card.model,
  locale: { hi: card.hi, mr: card.mr },
}))

export function marketNarration(card: Card, locale: PreviewLocale) {
  const word = card.phase === 'Learn' ? card.title + '. ' : ''
  const model = card.model ?? ''
  return locale === 'en'
    ? { text: (word + card.en + ' ' + model).trim(), englishReturn: '' }
    : { text: card[locale], englishReturn: (word + model).trim() }
}

// Staff rehearsal only. A distinct question or purchase is required on each turn.
// The text returned by speech recognition cannot certify pronunciation or mastery.
const replies = {
  price: 'One kilo of tomatoes costs forty rupees.',
  where: 'The carrots are beside the tomatoes.',
  fresh: 'The carrots and spinach are fresh today.',
  tomato: 'Here is one kilo of tomatoes.',
  carrot: 'Here is half a kilo of carrots. Thank you!',
  check: 'Thirty rupees a kilo. Great work at the market!',
}

function understands(task: string, text: string) {
  const phrase = text.replace(/^(?:hello |excuse me )?(?:please )?/, '').replace(/ (?:please|today)$/, '')
  switch (task) {
    case 'price':
    case 'check': {
      const item = task === 'price' ? 'tomatoes' : 'carrots'
      return [
        'how much is one kilo', 'how much is a kilo',
        'how much does one kilo of ' + item + ' cost',
        'how much does a kilo of ' + item + ' cost',
        ...['how much is ', 'what is the price of ', 'what is the cost of '].flatMap(start =>
          ['one kilo of ', 'a kilo of '].map(amount => start + amount + item)),
      ].some(line => line === phrase && (task !== 'check' || line.includes(item)))
    }
    case 'where': return /^where (?:are (?:the |your )?|can i (?:find|get|buy) (?:the |some )?)carrots$/.test(phrase)
    case 'fresh': return /^(?:which|what) vegetables are fresh$/.test(phrase)
    case 'tomato':
    case 'carrot': {
      const amount = phrase.replace(/^(?:(?:can|may|could) i (?:please )?(?:have|get|buy)|(?:can|could|would) you (?:please )?give me|give me|i (?:would like|want|need|will take)) /, '')
      if (amount === phrase) return false
      return task === 'tomato' ? /^(?:one|a) kilo of tomatoes$/.test(amount)
        : /^(?:half a kilo|half kilo|five hundred grams) of carrots$/.test(amount)
    }
    default: return false
  }
}

export function marketFeedback(card: Card, transcript: string, locale: PreviewLocale) {
  const text = transcript.toLowerCase().replace(/[.,!?।]/g, ' ').replace(/’/g, "'")
    .replace(/\bi'd\b/g, 'i would').replace(/\bwhat's\b/g, 'what is')
    .replace(/\b(?:1\/2|½|0\.5)\s*kg\b/g, 'half a kilo')
    .replace(/\b(?:kilogram|kg)\b/g, 'kilo').replace(/\b500\s*g(?:rams)?\b/g, 'five hundred grams')
    .replace(/\b1\b/g, 'one').replace(/\b5\b/g, 'five').replace(/₹\s*one\b/g, 'one rupee')
    .replace(/₹\s*five\b/g, 'five rupees').replace(/\s+/g, ' ').trim()
  const feedback = sentenceFeedback({
    id: card.id, question: card.en, words: [card.title.toLowerCase()], model: card.model,
    independent: !card.model, locale: { hi: card.hi, mr: card.mr },
  }, text, locale, value => understands(card.task ?? '', value), {
    en: 'Take your time. ' + card.en, hi: 'फिर से कोशिश करो। ' + card.hi, mr: 'पुन्हा प्रयत्न कर. ' + card.mr,
  })
  if (feedback.advance && card.task) feedback.message = replies[card.task as keyof typeof replies]
  return feedback
}
