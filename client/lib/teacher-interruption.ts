/** Intentional interruption is not a heard/played receipt. Only a live,
 * nonfinal support turn may be stopped in favor of the next listening turn. */
export function canInterruptTeacher(input: {
  enabled: boolean
  wantsMic: boolean
  protectedFlow: boolean
  pendingAck: boolean
  validatedSupportEnabled?: boolean
  phase: string
  turn?: { voicePriority?: string; teacherAudioSessionId?: string; activityComplete?: boolean;
    conversationComplete?: boolean; requiresStudentResponse?: boolean; validatedSupport?: boolean } | null
}): boolean {
  const turn = input.turn
  return Boolean(input.enabled && input.wantsMic && !input.protectedFlow && !input.pendingAck &&
    ['julie_audio_pending', 'julie_speaking'].includes(input.phase) && turn &&
    ['CONVERSATION', 'FEEDBACK'].includes(turn.voicePriority || '') &&
    turn.requiresStudentResponse && !turn.activityComplete && !turn.conversationComplete &&
    (!turn.teacherAudioSessionId || (input.validatedSupportEnabled === true && turn.validatedSupport === true)))
}
