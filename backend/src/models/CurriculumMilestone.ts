import { Schema, model, Document, Types } from 'mongoose'

export interface ICurriculumMilestone extends Document {
  schoolId: Types.ObjectId
  title: string
  description?: string
  grade: number
  classId: Types.ObjectId
  levelId?: Types.ObjectId
  lessonId?: Types.ObjectId
  sectionName?: string
  targetDate: Date
  periodId?: Types.ObjectId
  status: 'planned' | 'completed' | 'cancelled'
  completedAt?: Date
  createdBy: Types.ObjectId
  updatedBy: Types.ObjectId
  createdAt: Date
  updatedAt: Date
}

const schema = new Schema<ICurriculumMilestone>({
  schoolId: { type: Schema.Types.ObjectId, ref: 'School', required: true },
  title: { type: String, required: true, trim: true, maxlength: 160 },
  description: { type: String, trim: true, maxlength: 4000 },
  grade: { type: Number, required: true, min: 0, max: 10 },
  classId: { type: Schema.Types.ObjectId, ref: 'CurriculumClass', required: true },
  levelId: { type: Schema.Types.ObjectId, ref: 'Level' },
  lessonId: { type: Schema.Types.ObjectId, ref: 'Lesson' },
  sectionName: { type: String, trim: true, maxlength: 100 },
  targetDate: { type: Date, required: true },
  periodId: { type: Schema.Types.ObjectId, ref: 'AcademicPeriod' },
  status: { type: String, enum: ['planned', 'completed', 'cancelled'], default: 'planned' },
  completedAt: Date,
  createdBy: { type: Schema.Types.ObjectId, required: true },
  updatedBy: { type: Schema.Types.ObjectId, required: true },
}, { timestamps: true })

schema.index({ schoolId: 1, grade: 1, targetDate: 1, status: 1 })
schema.index({ schoolId: 1, periodId: 1, targetDate: 1 })

export const CurriculumMilestone = model<ICurriculumMilestone>('CurriculumMilestone', schema)
