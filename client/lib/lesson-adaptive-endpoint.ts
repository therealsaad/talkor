/** Conservative, opt-in early-primary endpoint experiment.
 * No transcript, provider partial, grading decision or learner identity enters this policy.
 * Full poem and open-ended responses retain the original pause allowance.
 */
export type AdaptiveEndpoint = {
  silenceAfterSpeechMs: number
  quickSpeechMs: number
  hesitationMs: number
}

export function lessonAdaptiveEndpoint(input: {
  enabled: boolean; experienceId?: string; activityKey?: string; activityType?: string;
  conversation: boolean; voiceChoice: boolean; recovering: boolean
}): AdaptiveEndpoint | undefined {
  if (!input.enabled || input.voiceChoice || input.recovering) return
  const key = input.activityKey || ''
  const class1 = input.experienceId === 'g01-l01' && /^class1-l01-v(?:3|4)-/.test(key)
  const class2 = input.experienceId === 'g02-l01' && key.startsWith('class2-l01-v1-')
  if (!class1 && !class2) return
  // Full poem is a sequence of sections. Preserve its original breathing space.
  if (class1 && /^class1-l01-v4-poem-pair-[1-5]$/.test(key)) {
    return { silenceAfterSpeechMs: 1500, quickSpeechMs: 1800, hesitationMs: 600 }
  }
  if (key.includes('-poem-') || input.conversation) return
  if (!['REPEAT_SENTENCE', 'LISTEN_AND_REPEAT', 'SPEAK_PROMPT', 'SPEAKING'].includes((input.activityType || '').toUpperCase())) return
  return { silenceAfterSpeechMs: 900, quickSpeechMs: 700, hesitationMs: 450 }
}

/** Once a confirmed pause reaches the hesitation bound, keep the cautious
 * silence window for the rest of this recording. The next turn starts fresh. */
export function noteHesitation(previous: boolean, resumedGapMs: number, threshold: number): boolean {
  return previous || (Number.isFinite(resumedGapMs) && resumedGapMs >= threshold)
}
