import { createHash } from 'node:crypto'
import { Types } from 'mongoose'
import { LearningEvent } from '../models/LearningEvent'

/** Called only after a non-guided student ACK has passed its existing signed
 * receipt and progress checks. No answer, transcript, token or ticket is stored.
 * A retry with the same receipt is idempotent. Guided consent-gated units keep
 * their existing independent reporting pipeline. */
export async function recordSpokenReportEvent(actor: { id: string; role: string } | undefined, step: unknown, ticket: unknown) {
  if (actor?.role !== 'STUDENT' || !Types.ObjectId.isValid(actor.id) || typeof step !== 'string' ||
    !/^spoken-v2-g\d{2}-l\d{2}-s\d{2}(?:-t\d{1,2})?$/.test(step) || typeof ticket !== 'string' || !ticket) return
  const id = new Types.ObjectId(createHash('sha256').update('spoken-report-v1:' + actor.id + ':' + step + ':' + ticket).digest('hex').slice(0,24))
  try {
    await LearningEvent.updateOne({ _id: id }, { $setOnInsert: {
      studentId: new Types.ObjectId(actor.id), type: 'spoken_step_acknowledged', metadata: { stepId: step }, createdAt: new Date(),
    } }, { upsert: true })
  } catch (error) {
    // An already saved curriculum acknowledgement must not be replayed because
    // a secondary reporting write failed. Never log the exception payload.
    if (!(error && typeof error === 'object' && 'code' in error && error.code === 11000)) console.warn('spoken_report_event_write_failed')
  }
}
