import { chooseTalkoraBilingualVoice } from '../../src/providers/voice/class1-voice-language'

const previous = process.env.TALKORA_CLASS1_BILINGUAL_TTS
beforeAll(() => { process.env.TALKORA_CLASS1_BILINGUAL_TTS = 'true' })
afterAll(() => {
  if (previous === undefined) delete process.env.TALKORA_CLASS1_BILINGUAL_TTS
  else process.env.TALKORA_CLASS1_BILINGUAL_TTS = previous
})

it.each([
  ['Very good. Say apple.', 'en-IN-NeerjaNeural'],
  ['बहुत अच्छा! यह एक सेब है।', 'hi-IN-SwaraNeural'],
  ['आपकी कोशिश अच्छी है, फिर से बोलिए।', 'hi-IN-SwaraNeural'],
  ['हे एक सफरचंद आहे.', 'mr-IN-AarohiNeural'],
  ['आपण आज रंग शिकूया आणि गाणे गाऊया.', 'mr-IN-AarohiNeural'],
  ['निळा रंग.', 'mr-IN-AarohiNeural'],
])('picks the voice for %s', (text, voice) => {
  expect(chooseTalkoraBilingualVoice(text, 'en-IN-NeerjaNeural').voice).toBe(voice)
})
