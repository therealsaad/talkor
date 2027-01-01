import { test } from 'node:test'
import assert from 'node:assert/strict'
import { issueLearningReceipt, creditedLearningSlot } from '../src/services/learning-time-receipt.ts'
const secret = 'unit-test-secret'
const student = 'school-a:student-a'
const now = 1798544212345
test('requires server-signed elapsed time and refuses early, late or future receipts', () => {
  const receipt = issueLearningReceipt(secret, student, now)
  assert.equal(creditedLearningSlot(secret, student, null, now + 30000), null)
  assert.equal(creditedLearningSlot(secret, student, receipt, now - 1), null)
  assert.equal(creditedLearningSlot(secret, student, receipt, now + 29999), null)
  assert.equal(creditedLearningSlot(secret, student, receipt, now + 45001), null)
  assert.equal(creditedLearningSlot(secret, student, receipt, now + 30000), Math.floor(now / 30000) * 30000)
})
test('retries and overlapping starts in the same slot produce a single slot', () => {
  const receipt = issueLearningReceipt(secret, student, now)
  const first = creditedLearningSlot(secret, student, receipt, now + 30000)
  assert.equal(first, creditedLearningSlot(secret, student, receipt, now + 45000))
  assert.equal(first, creditedLearningSlot(secret, student, issueLearningReceipt(secret, student, now + 1000), now + 31000))
})
test('receipt is scoped to school and student and cannot be tampered with', () => {
  const receipt = issueLearningReceipt(secret, student, now)
  for (const other of ['school-b:student-a','school-a:student-b']) {
    assert.equal(creditedLearningSlot(secret, other, receipt, now + 30000), null)
  }
  assert.equal(creditedLearningSlot('wrong-key', student, receipt, now + 30000), null)
  assert.equal(creditedLearningSlot(secret, student, receipt.replace(String(now), String(now - 1)), now + 30000), null)
})
