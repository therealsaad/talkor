export const LEVEL6_LETTERS = ['A', 'E', 'I', 'O', 'U'] as const
export type Level6Letter = (typeof LEVEL6_LETTERS)[number]
export type Level6Outcome = 'correct' | 'incorrect' | 'unclear'

export function resolveLevel6Attempt(letter: Level6Letter, outcome: Level6Outcome): {
  letter: Level6Letter
  complete: boolean
  retry: boolean
} {
  if (outcome !== 'correct') return { letter, complete: false, retry: true }
  const next = LEVEL6_LETTERS[LEVEL6_LETTERS.indexOf(letter) + 1]
  return next
    ? { letter: next, complete: false, retry: false }
    : { letter, complete: true, retry: false }
}

export function microphoneFailureMessage(error: unknown): string {
  const name = error && typeof error === 'object' && 'name' in error
    ? String(error.name)
    : ''
  if (name === 'NotAllowedError' || name === 'SecurityError') return 'Please allow microphone access so Miss Julie can hear you, then try again.'
  if (name === 'NotFoundError') return 'I could not find a microphone. Connect one, then try again.'
  if (name === 'NotReadableError' || name === 'AbortError') return 'The microphone is busy. Close another app using it, then try again.'
  if (name === 'NotSupportedError') return 'Please open this lesson in a browser with microphone support.'
  if (name === 'TimeoutError') return 'Please choose Allow for the microphone, then try again.'
  return 'The microphone paused. Check it, then try again when you are ready.'
}

// Allow review, but never seek beyond the continuous watched range.
export function guardIntroSeek(video: {
  currentTime: number
  played: { length: number; start(index: number): number; end(index: number): number }
}) {
  const watched = video.played.length && video.played.start(0) < 0.25 ? video.played.end(0) : 0
  if (video.currentTime > watched + 0.25) video.currentTime = watched
}
