import { VoiceService } from '../../src/services/voice.service'
import { AzureVoiceProvider } from '../../src/providers/voice/AzureVoiceProvider'
import { PythonVoiceProvider } from '../../src/providers/voice/PythonVoiceProvider'
import { GroqVoiceProvider } from '../../src/providers/voice/GroqVoiceProvider'

afterEach(() => jest.restoreAllMocks())

test.each(['CONVERSATION', 'FEEDBACK'] as const)('live %s uses Azure and preserves multilingual routing', async purpose => {
  const audio = { body: new ReadableStream<Uint8Array>(), provider: 'azure-neerja', contentType: 'audio/mpeg' }
  const azure = jest.spyOn(AzureVoiceProvider.prototype, 'synthesizeStream').mockResolvedValue(audio)
  const priya = jest.spyOn(PythonVoiceProvider.prototype, 'synthesizeStream')
  const groq = jest.spyOn(GroqVoiceProvider.prototype, 'synthesizeStream')
  await expect(VoiceService.streamSynthesize('Glad म्हणजे आनंदी.', { purpose, language: 'mr-IN' })).resolves.toBe(audio)
  expect(azure).toHaveBeenCalledWith('Glad म्हणजे आनंदी.', { conversation: true, class1Lesson: true, language: 'mr-IN' })
  expect(priya).not.toHaveBeenCalled()
  expect(groq).not.toHaveBeenCalled()
  azure.mockRejectedValueOnce(new Error('Azure unavailable'))
  await expect(VoiceService.streamSynthesize('Try again.', { purpose })).rejects.toThrow('Azure unavailable')
  expect(priya).not.toHaveBeenCalled()
  expect(groq).not.toHaveBeenCalled()
})

test.each(['CONVERSATION', 'FEEDBACK'] as const)('nonstream %s also selects only Azure', async purpose => {
  const azure = jest.spyOn(AzureVoiceProvider.prototype, 'synthesize').mockRejectedValue(new Error('Azure unavailable'))
  const priya = jest.spyOn(PythonVoiceProvider.prototype, 'synthesize')
  const groq = jest.spyOn(GroqVoiceProvider.prototype, 'synthesize')
  await expect(VoiceService.synthesize('Try again.', { purpose })).rejects.toThrow('Azure unavailable')
  expect(azure).toHaveBeenCalledWith('Try again.')
  expect(priya).not.toHaveBeenCalled()
  expect(groq).not.toHaveBeenCalled()
})
