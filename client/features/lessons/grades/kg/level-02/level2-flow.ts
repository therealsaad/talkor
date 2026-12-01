export const LEVEL2_LETTERS = ['E', 'F', 'G', 'H', 'I', 'J'] as const
export type Level2Letter = (typeof LEVEL2_LETTERS)[number]
export type Level2Outcome = 'correct' | 'incorrect' | 'unclear'
export const LEVEL2_INTRO_COMPLETED_KEY = 'talkora:kg-level2-intro-completed'

export function canCompleteIntroVideo(
  video: { ended: boolean; duration: number; currentTime: number },
  maximumTime: number,
): boolean {
  if (!video.ended || !Number.isFinite(video.duration) || video.duration <= 0) return false
  const completionThreshold = Math.max(0, video.duration - 1.5)
  return video.currentTime >= completionThreshold && maximumTime >= completionThreshold
}

export function createSubmissionGate(): () => boolean {
  let claimed = false
  return () => {
    if (claimed) return false
    claimed = true
    return true
  }
}

export function resolveLevel2Attempt(letter: Level2Letter, outcome: Level2Outcome): {
  letter: Level2Letter
  complete: boolean
  retry: boolean
} {
  if (outcome !== 'correct') return { letter, complete: false, retry: true }
  const index = LEVEL2_LETTERS.indexOf(letter)
  const next = LEVEL2_LETTERS[index + 1]
  return next ? { letter: next, complete: false, retry: false } : { letter, complete: true, retry: false }
}

export function microphoneFailureMessage(error: unknown): string {
  const name = error && typeof error === 'object' && 'name' in error
    ? String(error.name)
    : ''
  const message = error instanceof Error ? error.message.toLowerCase() : ''
  if (name === 'NotAllowedError' || name === 'SecurityError') return 'Please allow microphone access so Miss Julie can hear you, then tap Try again.'
  if (name === 'NotFoundError') return 'I could not find a microphone. Connect one, then tap Try again.'
  if (name === 'NotReadableError') return 'The microphone is busy. Close another app using it, then try again.'
  if (name === 'OverconstrainedError') return 'This microphone cannot use the requested recording settings. Try another microphone.'
  if (name === 'AbortError') return 'The microphone request stopped. Tap Start speaking to try again.'
  if (name === 'NotSupportedError') return 'Please open the preview in a browser with microphone support.'
  if (name === 'TimeoutError') return 'Please choose Allow for the microphone, then tap Try again.'
  if (name === 'SpeechRecognitionError' || message.includes('speech recognition') || message.includes('transcription')) {
    return 'Speech recognition could not check that recording. Check your connection, then tap Try again.'
  }
  if (name === 'NetworkError' || message.includes('failed to fetch') || message.includes('network') || message.includes('connection')) {
    return 'The connection was interrupted. Check your connection, then tap Try again.'
  }
  if (message.includes('microphone recording')) return 'The recording stopped unexpectedly. Check your microphone, then tap Start speaking again.'
  if (message.includes('microphone')) return 'Please check your microphone and tap Start speaking to try again.'
  return 'Miss Julie could not finish that step. Check your connection, then tap Try again.'
}
