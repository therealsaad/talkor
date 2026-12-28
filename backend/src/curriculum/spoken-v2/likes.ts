import cards from './likes.json'
import type { TeachingPrompt, PreviewLocale } from './teaching-feedback'
import { sentenceFeedback } from './my-home'

export const likesId = 'spoken-v2-g04-l01'
export const LIKES_SEMANTIC_REVISION = 'v1'
export const likesPrompts: TeachingPrompt[] = cards.map((card, i) => ({
  id: likesId + '-s' + String(i + 1).padStart(2, '0'),
  words: card.words, question: card.en, model: card.model,
  independent: !card.model, locale: { hi: card.hi, mr: card.mr },
}))

const topics: Record<string, RegExp> = {
  sport: /\b(sports?|cricket|football|soccer|tennis|badminton|basketball|volleyball|swimming|running|hockey|kabaddi|kho kho|skating|cycling|baseball|rugby|chess|gymnastics)\b/,
  subject: /\b(subject|maths?|mathematics|science|english|marathi|hindi|history|art|geography|music|computers?|drawing|evs|pe|physical education)\b/,
  colour: /\b(colours?|red|blue|green|yellow|orange|pink|white|black|gold|purple|violet|brown|grey|gray|turquoise|indigo|teal|silver|maroon|lavender)\b/,
  hobby: /\b(hobby|hobbies|chess|music|[a-z]+ing|art|crafts?|books|games|photography|origami|puzzles|cartoons?)\b/,
}

// Local transcript evidence only. Open-ended student speech stays out of coaching requests.
export function acceptsOpinion(prompt: TeachingPrompt, transcript: string) {
  const text = transcript.toLowerCase().replace(/[.,!?\s]+/g,' ').trim()
    .replace(/\bfavorite\b/g,'favourite').replace(/\bcolor/g,'colour')
    .replace(/\bdon['’]?t\b/g,'do not').replace(/\bit['’]s\b/g,'it is')
  if (text === prompt.model?.toLowerCase().replace(/\.$/,'')) return true
  const [opinion, reason, extra] = text.split(/\s+because\b/)
  if (extra !== undefined || !/^[a-z '’]+$/.test(text)) return false
  const match = opinion.match(/^(i (?:like|love|enjoy|prefer|do not like|dislike)|my favourite [a-z ]+ is) (.+)$/)
  if (!match || /^(the|a|my|it|and|because)$/.test(match[2])) return false
  const topic = prompt.words[0]
  if (prompt.independent) {
    // Check the actual preference, not just the category in the sentence starter.
    if (match[1].startsWith('my favourite') && match[1] !== `my favourite ${topic} is`) return false
    if (!topics[topic]?.test(match[2]) || match[2] === topic) return false
  } else if (topic === 'subject' && !topics.subject.test(match[2])) return false
  else if (topic === 'sport' && !topics.sport.test(match[2])) return false
  else if (topic === 'music' && !/\bmusic\b/.test(match[2])) return false
  else if (topic === 'cartoon' && !/\bcartoons?\b/.test(match[2])) return false
  if (prompt.model?.startsWith('My favourite') && !match[1].startsWith('my favourite')) return false
  if (prompt.model?.startsWith('I enjoy') && match[1] !== 'i enjoy') return false
  if (prompt.model?.startsWith('I do not') && match[1] !== 'i do not like') return false
  if (reason === undefined) return !prompt.independent && !prompt.model?.includes('because')
  return /^(?:i|it|they|we|you|my \w+|the \w+|[a-z]+ing) (?:[a-z]+ ){0,12}[a-z]+$/.test(reason.trim())
    && !/\b(is|are|the|a|to|can|and|my|because|makes|me|like|love|enjoy|very|so)$/.test(reason.trim())
}

export function likesFeedback(prompt: TeachingPrompt, text: string, locale: PreviewLocale, semanticAccepted?:boolean) {
  // Speech recognition may return US spellings for the authored British English examples.
  const spoken = text.replace(/\bfavorite\b/gi, 'favourite').replace(/\bcolors?\b/gi, word =>
    word.toLowerCase() === 'colors' ? 'colours' : 'colour')
  return sentenceFeedback(prompt, spoken, locale, () => false, {
    en: 'Try again. Give your opinion on this topic and a reason using because.',
    hi: 'फिर कोशिश करो। अपनी राय और because के साथ कारण बताओ।',
    mr: 'पुन्हा प्रयत्न कर. तुझे मत आणि because वापरून कारण सांग.',
  }, semanticAccepted)
}
