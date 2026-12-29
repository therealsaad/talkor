import { Types } from 'mongoose'
import { LearningTimeDay } from '../models/LearningTimeDay'
import { Student } from '../models/Student'
import { env } from '../config/env'
import { creditedLearningSlot, issueLearningReceipt, LEARNING_SLOT_MS } from './learning-time-receipt'

export interface MeasuredLearningTime {
  seconds: number | null
  trackedStudents: number
  firstMeasuredAt: string | null
  lastMeasuredAt: string | null
}
export const noMeasuredTime: MeasuredLearningTime = { seconds: null, trackedStudents: 0, firstMeasuredAt: null, lastMeasuredAt: null }

export async function learningTimePulse(schoolId: string, studentId: string, receipt: unknown, now = Date.now()) {
  // Never modify the existing KG runtime. No client-provided duration, grade or identity.
  const student = await Student.findOne({ _id: studentId, schoolId, status: 'active', grade: { $gte: 1, $lte: 10 } }).select('_id schoolId').lean()
  if (!student) return { receipt: null, credited: false }
  const subject = `${schoolId}:${studentId}`
  const slot = creditedLearningSlot(env.jwtSecret, subject, receipt, now)
  if (slot !== null) {
    const day = new Date(slot); day.setUTCHours(0, 0, 0, 0)
    const key = `${schoolId}:${studentId}:${day.toISOString().slice(0, 10)}`
    const filter = { _id: key, schoolId: student.schoolId, studentId: student._id }
    const update = { $setOnInsert: { day }, $addToSet: { slots: slot } }
    try { await LearningTimeDay.updateOne(filter, update, { upsert: true, setDefaultsOnInsert: false }) }
    catch (error) {
      // Simultaneous first requests may race on the built-in unique _id.
      if (!(error && typeof error === 'object' && 'code' in error && error.code === 11000)) throw error
      await LearningTimeDay.updateOne(filter, update)
    }
  }
  return { receipt: issueLearningReceipt(env.jwtSecret, subject, now), credited: slot !== null }
}

export async function measuredTimeByStudent(schoolId: string, studentIds: Types.ObjectId[], from?: Date, to?: Date) {
  if (!studentIds.length) return new Map<string, MeasuredLearningTime>()
  const start = from ? from.getTime() : 0
  const end = to ? to.getTime() : Date.now()
  const queryDay: Record<string, Date> = {}
  if (from) { const day = new Date(from); day.setUTCHours(0, 0, 0, 0); queryDay.$gte = day }
  if (to) queryDay.$lte = to
  const rows = await LearningTimeDay.aggregate<{ _id: Types.ObjectId; slots: number; first: number; last: number }>([
    { $match: { schoolId: new Types.ObjectId(schoolId), studentId: { $in: studentIds }, ...(Object.keys(queryDay).length ? { day: queryDay } : {}) } },
    { $project: { studentId: 1, slots: { $filter: { input: { $ifNull: ['$slots', []] }, as: 'slot', cond: { $and: [{ $gte: ['$$slot', start] }, { $lte: ['$$slot', end - LEARNING_SLOT_MS] }] } } } } },
    { $match: { 'slots.0': { $exists: true } } },
    { $project: { studentId: 1, slots: { $size: '$slots' }, first: { $min: '$slots' }, last: { $max: '$slots' } } },
    { $group: { _id: '$studentId', slots: { $sum: '$slots' }, first: { $min: '$first' }, last: { $max: '$last' } } },
  ]).allowDiskUse(true)
  return new Map(rows.map(row => [String(row._id), {
    seconds: row.slots * (LEARNING_SLOT_MS / 1000), trackedStudents: 1,
    firstMeasuredAt: new Date(row.first).toISOString(), lastMeasuredAt: new Date(row.last + LEARNING_SLOT_MS).toISOString(),
  }]))
}

export function sumMeasuredTime(rows: Iterable<MeasuredLearningTime>): MeasuredLearningTime {
  const result = { ...noMeasuredTime }
  for (const row of rows) {
    if (row.seconds === null) continue
    result.seconds = (result.seconds ?? 0) + row.seconds
    result.trackedStudents += row.trackedStudents
    if (row.firstMeasuredAt && (!result.firstMeasuredAt || row.firstMeasuredAt < result.firstMeasuredAt)) result.firstMeasuredAt = row.firstMeasuredAt
    if (row.lastMeasuredAt && (!result.lastMeasuredAt || row.lastMeasuredAt > result.lastMeasuredAt)) result.lastMeasuredAt = row.lastMeasuredAt
  }
  return result
}
