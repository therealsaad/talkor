import { env } from '../config/env'
import { logger } from '../utils/logger'

const categories = ['review', 'extend', 'observe'] as const
type Category = typeof categories[number]
type Catalogue = Record<Category, string>
type Evidence = { title: string; correct: number; scored: number }
const PROMPT = 'Generate three safe, brief English-speaking practice instructions for a parent or teacher. JSON object with exactly review, extend, observe keys. review: model an answer and invite a retry; extend: build on a familiar answer; observe: invite a low-pressure sample answer. Each value one or two short sentences, 20–180 characters. No learner details, assessment, scores, claims, URLs, diagnoses, references to a specific age, or instructions to share personal information. Refer to the topic as "this activity".'
const DAY = 86_400_000
const RETRY = 300_000

export function parsePracticeCatalogue(value: unknown): Catalogue | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null
  const record = value as Record<string, unknown>
  if (Object.keys(record).length !== categories.length) return null
  const result = {} as Catalogue
  for (const key of categories) {
    const item = record[key]
    if (typeof item !== 'string' || item.trim().length < 20 || item.length > 180 ||
        /[<>\x00-\x1f]|https?:|www\.|@|\b(?:score|diagnos|mastery|password|address|phone)\w*/i.test(item)) return null
    result[key] = item.trim()
  }
  return result
}

/** A single shared catalogue, never a learner-specific provider call. No
 * reports, personal data or curriculum titles are passed into this function. */
async function generateCatalogue(): Promise<Catalogue | null> {
  const response = await fetch('https://api.groq.com/openai/v1/chat/completions', {
    method: 'POST', redirect: 'error',
    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + env.groqApiKey },
    body: JSON.stringify({
      model: env.conversationGroqModel, temperature: 0.3, max_completion_tokens: 600,
      response_format: { type: 'json_object' },
      messages: [{ role: 'system', content: PROMPT }, { role: 'user', content: 'Generate the three generic exercise templates.' }],
    }),
    signal: AbortSignal.timeout(8000),
  })
  if (!response.ok) return null
  const payload = await response.json() as { choices?: Array<{ message?: { content?: string } }> }
  return parsePracticeCatalogue(JSON.parse(payload.choices?.[0]?.message?.content || '{}'))
}

export function createPracticeCatalogueCache(generate: () => Promise<Catalogue | null>, now = Date.now) {
  let value: Catalogue | null = null
  let nextAttempt = 0
  let pending: Promise<void> | null = null
  return {
    get(): Catalogue | null {
      if (now() >= nextAttempt && !pending) {
        nextAttempt = now() + RETRY
        pending = Promise.resolve().then(generate).then(result => {
          value = result
          if (result) nextAttempt = now() + DAY
        }).catch(() => { value = null }).finally(() => { pending = null })
      }
      return value
    },
    async settled() { await pending },
  }
}
const cache = createPracticeCatalogueCache(async () => {
  try {
    const result = await generateCatalogue()
    if (result) logger.info('Report practice catalogue ready')
    else logger.warn('Report practice catalogue unavailable')
    return result
  } catch { logger.warn('Report practice catalogue unavailable'); return null }
})

/** Evidence selection and topic binding stay inside Talkora. Model text is a
 * suggestion only and cannot change any metric or assessment. */
export function selectPracticePlans(catalogue: Catalogue | null, needsPractice: Evidence[], strengths: Evidence[], topics: Evidence[]): string[] {
  if (!catalogue) return []
  if (needsPractice.length) return needsPractice.slice(0, 3).map(row => 'Revisit “' + row.title + '” (' + row.correct + '/' + row.scored + ' correct in saved answers): ' + catalogue.review)
  if (strengths.length) return strengths.slice(0, 3).map(row => 'Build on “' + row.title + '” (' + row.correct + '/' + row.scored + ' correct in saved answers): ' + catalogue.extend)
  return [topics.length ? 'Gather another example from “' + topics[0].title + '”: ' + catalogue.observe : 'Gather a first spoken practice sample: ' + catalogue.observe]
}

export function reportPracticePlans(needsPractice: Evidence[], strengths: Evidence[], topics: Evidence[]): string[] {
  if (process.env.TALKORA_REPORT_AI_ADVICE_ENABLED !== 'true' || !env.groqApiKey || !env.conversationGroqModel) return []
  return selectPracticePlans(cache.get(), needsPractice, strengths, topics)
}
