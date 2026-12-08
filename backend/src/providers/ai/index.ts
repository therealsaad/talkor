import { env } from '../../config/env'
import { AIProvider, MissJulieContext } from './AIProvider'
import { QwenProvider } from './QwenProvider'
import { GroqProvider } from './GroqProvider'
import { OpenAIProvider } from './OpenAIProvider'
import { MockAIProvider } from './MockAIProvider'
import { PythonAIProvider } from './PythonAIProvider'

export function getAIProvider(context?: Pick<MissJulieContext, 'grade' | 'levelId'>): AIProvider {
  if ((process.env.CLASS2_SHARED_BRAIN_ENABLED === 'true' || process.env.CLASS2_LOCAL_QWEN_ENABLED === 'true') && context?.grade === 2 && context.levelId === 'g02-l01') return new QwenProvider()
  // Pilot override is based only on the authorized student/lesson context assembled by
  // StudentContextService. Never trust a grade or levelId supplied by the browser.
  if (process.env.TALKORA_CLASS1_QWEN_PILOT === 'true' && context?.grade === 1 && context.levelId === 'g01-l01') {
    return new QwenProvider()
  }
  switch (env.aiProvider) {
    case 'qwen':
      return new QwenProvider()
    case 'python':
      return new PythonAIProvider()
    case 'groq':
      return new GroqProvider()
    case 'openai':
      return new OpenAIProvider()
    case 'mock':
      return new MockAIProvider()
    default:
      throw new Error(`Unsupported AI_PROVIDER: ${String(env.aiProvider)}`)
  }
}

export type { AIProvider, MissJulieContext } from './AIProvider'
