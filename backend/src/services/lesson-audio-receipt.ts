import { issueKGFeedbackReceipt, verifyKGFeedbackReceipt } from './kg-feedback-receipt'

export type LessonAudioScope = {
  grade: number
  studentId: string
  schoolId: string
  sessionId: string
  activityId: string
  authVisitHash: string
  text: string
}

/** Signed playback receipt shared across grades with an isolated grade/session namespace. */
function receiptScope(scope: LessonAudioScope) {
  return {
    studentId: scope.studentId,
    schoolId: scope.schoolId,
    submissionId: `lesson-audio:${scope.grade}:${scope.sessionId}`,
    introTicketHash: scope.authVisitHash,
    feedbackText: JSON.stringify([scope.grade, scope.activityId, scope.text]),
  }
}

export function issueLessonAudioReceipt(scope: LessonAudioScope, now?: number): string {
  return issueKGFeedbackReceipt(receiptScope(scope), now)
}

export function verifyLessonAudioReceipt(receipt: unknown, scope: LessonAudioScope, now?: number): boolean {
  return verifyKGFeedbackReceipt(receipt, receiptScope(scope), now)
}
