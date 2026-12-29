import { Schema, model } from 'mongoose'

/**
 * Isolated temporary replay cursor stored in the canonical MongoDB database.
 * NEVER replaces or mutates GuidedClassroomProgress, Progress, XP, stars,
 * unlocked levels, mastery records, or assessment history.
 */
const schema = new Schema(
  {
    _id: { type: String, required: true },
    canonicalId: { type: String, required: true, index: true },
    schoolId: { type: String, required: true },
    studentId: { type: String, required: true },
    lessonId: { type: String, required: true },
    revision: { type: String, required: true },
    cursor: { type: Number, required: true, min: 0, default: 0 },
    replayCount: { type: Number, required: true, min: 0, default: 0 },
    startedAt: { type: Date, required: true, default: Date.now },
    lastPlayedAt: { type: Date, required: true, default: Date.now },
  },
  { timestamps: true, versionKey: false },
)

export const GuidedReplayProgress = model('GuidedReplayProgress', schema)
