import { Schema, model, Types } from 'mongoose'

/** One bounded document per learner/UTC day; each slot is credited at most once.
 * No audio, answers, URLs, credentials, IP address or device fingerprint. */
export interface ILearningTimeDay {
  _id: string
  schoolId: Types.ObjectId
  studentId: Types.ObjectId
  day: Date
  slots: number[]
}
const schema = new Schema<ILearningTimeDay>({
  _id: { type: String, required: true },
  schoolId: { type: Schema.Types.ObjectId, required: true },
  studentId: { type: Schema.Types.ObjectId, required: true },
  day: { type: Date, required: true },
  slots: { type: [Number], default: [] },
}, { versionKey: false })
schema.index({ schoolId: 1, studentId: 1, day: 1 }, { name: 'learning_time_school_student_day_v1' })
export const LearningTimeDay = model<ILearningTimeDay>('LearningTimeDay', schema)
