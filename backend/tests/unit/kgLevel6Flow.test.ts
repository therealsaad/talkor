import { guardIntroSeek, LEVEL6_LETTERS, microphoneFailureMessage, resolveLevel6Attempt } from '../../../client/features/lessons/grades/kg/level-06/level6-flow'

describe('KG Level 6 vowel sequence', () => {
  it('allows review but blocks forward seeking beyond continuous playback', () => {
    const video = { currentTime: 99, played: { length: 2, start: () => 0, end: (i: number) => i ? 99 : 12 } }
    guardIntroSeek(video)
    expect(video.currentTime).toBe(12)
    video.currentTime = 5
    guardIntroSeek(video)
    expect(video.currentTime).toBe(5)
  })

  it.each(LEVEL6_LETTERS.slice(0, -1))('advances from %s to the next vowel only after a correct answer', (letter) => {
    const index = LEVEL6_LETTERS.indexOf(letter)
    expect(resolveLevel6Attempt(letter, 'correct')).toEqual({
      letter: LEVEL6_LETTERS[index + 1],
      complete: false,
      retry: false,
    })
  })

  it('marks U complete after a correct answer', () => {
    expect(resolveLevel6Attempt('U', 'correct')).toEqual({
      letter: 'U',
      complete: true,
      retry: false,
    })
  })

  it.each(['incorrect', 'unclear'] as const)('keeps %s answers on the same vowel for retry', (outcome) => {
    expect(resolveLevel6Attempt('I', outcome)).toEqual({
      letter: 'I',
      complete: false,
      retry: true,
    })
  })

  it('explains denied microphone permission in child-friendly language', () => {
    expect(microphoneFailureMessage({ name: 'NotAllowedError' }))
      .toContain('allow microphone access')
  })
})
