import { issueLessonAudioReceipt, verifyLessonAudioReceipt } from '../../src/services/lesson-audio-receipt'

const scope = { grade: 2, studentId: 'student-a', schoolId: 'school-a', sessionId: 'turn-a', activityId: 'activity-a', authVisitHash: 'visit-a', text: 'Glad means happy.' }
test('Class 2 playback receipts bind grade, school, student, turn, activity, login visit and saved text', () => {
  const now = 1700000000000
  const receipt = issueLessonAudioReceipt(scope, now)
  expect(verifyLessonAudioReceipt(receipt, scope, now)).toBe(true)
  for (const [key, value] of Object.entries({ grade: 1, studentId: 'student-b', schoolId: 'school-b', sessionId: 'turn-b', activityId: 'activity-b', authVisitHash: 'visit-b', text: 'Changed teacher words.' })) {
    expect(verifyLessonAudioReceipt(receipt, { ...scope, [key]: value }, now)).toBe(false)
  }
  expect(verifyLessonAudioReceipt('forged', scope, now)).toBe(false)
  expect(verifyLessonAudioReceipt(receipt, scope, now + 100000000)).toBe(false)
})
