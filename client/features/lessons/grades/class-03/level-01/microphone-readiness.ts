const MIC_READY_PHASES = new Set(['waiting_for_student', 'retry_required', 'recoverable_error'])

export function isGrade3MicrophoneReady({
  phase,
  teacherTurnEnded,
  isJulieSpeaking,
  julieLoading,
  audioBlocked,
  audioEnabled,
}: {
  phase: string
  teacherTurnEnded: boolean
  isJulieSpeaking: boolean
  julieLoading: boolean
  audioBlocked: boolean
  audioEnabled: boolean
}): boolean {
  return MIC_READY_PHASES.has(phase) &&
    teacherTurnEnded &&
    !isJulieSpeaking &&
    !julieLoading &&
    !audioBlocked &&
    audioEnabled
}
