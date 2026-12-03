import { Schema, model, Document, Types } from 'mongoose'

export interface ITeacherTeachingSession extends Document {
  schoolId: Types.ObjectId
  teacherId: Types.ObjectId
  classId: Types.ObjectId
  grade: number
  className: string
  sectionName?: string
  levelId: Types.ObjectId
  lessonId: Types.ObjectId
  currentActivityId?: Types.ObjectId
  notes?: string
  status: 'active' | 'completed' | 'cancelled'
  reportedCoverage: boolean
  startedAt: Date
  completedAt?: Date
  createdAt: Date
  updatedAt: Date
}

const schema = new Schema<ITeacherTeachingSession>({
  schoolId: { type: Schema.Types.ObjectId, ref: 'School', required: true },
  teacherId: { type: Schema.Types.ObjectId, ref: 'Teacher', required: true },
  classId: { type: Schema.Types.ObjectId, ref: 'CurriculumClass', required: true },
  grade: { type: Number, required: true, min: 0, max: 10 },
  className: { type: String, required: true, trim: true, maxlength: 100 },
  sectionName: { type: String, trim: true, maxlength: 100 },
  levelId: { type: Schema.Types.ObjectId, ref: 'Level', required: true },
  lessonId: { type: Schema.Types.ObjectId, ref: 'Lesson', required: true },
  currentActivityId: { type: Schema.Types.ObjectId, ref: 'Activity' },
  notes: { type: String, trim: true, maxlength: 4000 },
  status: { type: String, enum: ['active', 'completed', 'cancelled'], required: true, default: 'active' },
  reportedCoverage: { type: Boolean, required: true, default: false },
  startedAt: { type: Date, required: true, default: Date.now },
  completedAt: Date,
}, { timestamps: true })

schema.index(
  { schoolId: 1, teacherId: 1, status: 1 },
  { unique: true, partialFilterExpression: { status: 'active' }, name: 'teacher_one_active_studio_session' },
)
schema.index({ schoolId: 1, grade: 1, completedAt: 1, reportedCoverage: 1 })

export const TeacherTeachingSession = model<ITeacherTeachingSession>('TeacherTeachingSession', schema)
