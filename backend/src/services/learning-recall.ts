/** Read-only, grade-independent projection of persisted practice history.
 * Counts are observations, not verified mastery or a new student profile. */
export interface LearningRecall {
  version: 1
  scope: 'ACTIVITY' | 'LESSON'
  attempts: number
  recordedDifficulties: number
  attemptsWithHints: number
  supportedObservations: number
  independentObservations: number
  daysSinceAttempt: number | null
  advice: 'NO_HISTORY' | 'MODEL_AGAIN' | 'GUIDED_PRACTICE' | 'REVISIT' | 'CONTINUE'
}

interface RecordedAttempt {
  correct?: boolean
  hintsUsed?: number
  submittedAt?: Date
}

interface RecordedConversation {
  skillEvidence?: Array<{ support?: string; turn?: number }>
}

export function summarizeLearningRecall(input: {
  scope: LearningRecall['scope']
  attempts: RecordedAttempt[]
  conversations: RecordedConversation[]
  now: Date
}): LearningRecall {
  // The reader sorts attempts newest first; never mistake legacy scores
  // for a calibrated ability estimate or infer a pronunciation diagnosis.
  const attempts = input.attempts.slice(0, 8).filter(a => typeof a.correct === 'boolean')
  const recordedDifficulties = attempts.filter(a => a.correct === false).length
  const attemptsWithHints = attempts.filter(a => Number.isFinite(a.hintsUsed) && (a.hintsUsed || 0) > 0).length
  let supportedObservations = 0
  let independentObservations = 0
  for (const conversation of input.conversations.slice(0, 4)) {
    // At most one observation per support kind and turn in each session.
    const seen = new Set<string>()
    for (const evidence of (conversation.skillEvidence || []).slice(-64)) {
      if (!Number.isInteger(evidence.turn) || (evidence.turn || 0) < 1 ||
          !['SUPPORTED', 'INDEPENDENT'].includes(evidence.support || '')) continue
      const key = evidence.turn + ':' + evidence.support
      if (seen.has(key)) continue
      seen.add(key)
      if (evidence.support === 'SUPPORTED') supportedObservations++
      if (evidence.support === 'INDEPENDENT') independentObservations++
    }
  }
  const last = attempts[0]?.submittedAt
  const delta = last instanceof Date ? input.now.getTime() - last.getTime() : NaN
  const daysSinceAttempt = Number.isFinite(delta) ? Math.min(3650, Math.max(0, Math.floor(delta / 86400000))) : null
  const recent = attempts.slice(0, 2)
  const advice: LearningRecall['advice'] =
    recent.length === 2 && recent.every(a => a.correct === false) ? 'MODEL_AGAIN'
      : attempts[0]?.correct === false || (attempts[0]?.hintsUsed || 0) > 0 || (supportedObservations > 0 && independentObservations === 0) ? 'GUIDED_PRACTICE'
      : daysSinceAttempt !== null && daysSinceAttempt >= 7 ? 'REVISIT'
      : attempts.length || supportedObservations || independentObservations ? 'CONTINUE'
      : 'NO_HISTORY'
  return {
    version: 1, scope: input.scope, attempts: attempts.length,
    recordedDifficulties, attemptsWithHints,
    supportedObservations: Math.min(32, supportedObservations),
    independentObservations: Math.min(32, independentObservations),
    daysSinceAttempt, advice,
  }
}

/** Fixed wording only, for legacy providers that already consume learningEvidence. */
export function learningRecallGuidance(recall: LearningRecall): string {
  const instruction: Record<LearningRecall['advice'], string> = {
    NO_HISTORY: 'Follow the current teaching objective.',
    MODEL_AGAIN: 'Explain the current material differently with a concrete example.',
    GUIDED_PRACTICE: 'Offer one small scaffold for the current material.',
    REVISIT: 'Briefly refresh the current concept.',
    CONTINUE: 'Follow the current teaching plan.',
  }
  return 'Historical practice guidance only, not mastery or a grade: ' + instruction[recall.advice]
}
