import { Document, Schema, Types, model } from 'mongoose'

export interface IAcademicIntervention extends Document {
  schoolId: Types.ObjectId
  createdBy: Types.ObjectId
  teacherId?: Types.ObjectId
  grade?: number
  className?: string
  studentId?: Types.ObjectId
  concern: string
  recommendedPractice: string
  reviewAt: Date
  status: 'open' | 'monitoring' | 'completed' | 'cancelled'
  notes?: string
  createdAt: Date
  updatedAt: Date
}

const interventionSchema = new Schema<IAcademicIntervention>({
  schoolId: { type: Schema.Types.ObjectId, ref: 'School', required: true, index: true },
  createdBy: { type: Schema.Types.ObjectId, ref: 'Teacher', required: true },
  teacherId: { type: Schema.Types.ObjectId, ref: 'Teacher' },
  grade: { type: Number, min: 0, max: 10 },
  className: { type: String, trim: true, maxlength: 100 },
  studentId: { type: Schema.Types.ObjectId, ref: 'Student' },
  concern: { type: String, required: true, trim: true, minlength: 3, maxlength: 500 },
  recommendedPractice: { type: String, required: true, trim: true, minlength: 3, maxlength: 1000 },
  reviewAt: { type: Date, required: true },
  status: { type: String, enum: ['open', 'monitoring', 'completed', 'cancelled'], default: 'open', index: true },
  notes: { type: String, trim: true, maxlength: 5000 },
}, { timestamps: true })

interventionSchema.index({ schoolId: 1, status: 1, reviewAt: 1 })
interventionSchema.index({ schoolId: 1, grade: 1, className: 1 })
interventionSchema.index({ schoolId: 1, studentId: 1, status: 1 })

export const AcademicIntervention = model<IAcademicIntervention>('AcademicIntervention', interventionSchema)
