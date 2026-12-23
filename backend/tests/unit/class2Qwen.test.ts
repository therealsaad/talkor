import { QwenProvider } from '../../src/providers/ai/QwenProvider'
import type { MissJulieContext } from '../../src/providers/ai/AIProvider'

test('local Class 2 Qwen supplies bounded teaching text without granting learning authority', async () => {
  const saved = global.fetch
  const enabled = process.env.CLASS2_LOCAL_QWEN_ENABLED
  process.env.CLASS2_LOCAL_QWEN_ENABLED = 'true'
  const mock = jest.fn().mockResolvedValue({ ok: true, json: async () => ({ message: { content: JSON.stringify({ message: 'Glad means happy. Can you say glad?', xpAwarded: 999, activityComplete: true, evaluation: { score: 100 } }) } }) })
  global.fetch = mock
  try {
    const response = await new QwenProvider().generate({ grade: 2, levelId: 'g02-l01', studentName: 'Synthetic',
      levelTitle: 'Holidays Are Over', lessonTitle: 'Holidays Are Over', activityTarget: 'Which word means happy?',
      studentMessage: 'खुश', recentMistakes: [], memoryFacts: [], promptContext: 'speaking',
      julieProfile: { meaning: 'Glad means happy.' } } as MissJulieContext)
    expect(mock.mock.calls[0][0]).toBe('http://127.0.0.1:11434/api/chat')
    expect(JSON.parse(mock.mock.calls[0][1].body)).toMatchObject({model:'qwen3:4b-instruct', options:{num_ctx:16384}})
    expect(response.message).toBe('Glad means happy. Can you say glad?')
    expect(response.xpAwarded).toBe(0)
    expect(response.activityComplete).toBe(false)
    expect(response.evaluation).toBeUndefined()
    expect(response.detectedSkills).toEqual([])
  } finally { global.fetch = saved; if (enabled === undefined) delete process.env.CLASS2_LOCAL_QWEN_ENABLED; else process.env.CLASS2_LOCAL_QWEN_ENABLED = enabled }
})
