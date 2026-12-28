import { Schema, model, Document, Types } from 'mongoose'
import type { ClassDivision } from '../constants/class-division'

export interface ITeacherTeachingPlan extends Document {
  schoolId: Types.ObjectId
  teacherId: Types.ObjectId
  classId: Types.ObjectId
  grade: number
  className: string
  sectionName?: string
  division?: ClassDivision
  levelId?: Types.ObjectId
  lessonId?: Types.ObjectId
  periodId?: Types.ObjectId
  title: string
  objective?: string
  notes?: string
  plannedAt: Date
  durationMinutes: number
  status: 'draft' | 'scheduled' | 'completed' | 'cancelled'
  createdAt: Date
  updatedAt: Date
}

const schema = new Schema<ITeacherTeachingPlan>({
  schoolId: { type: Schema.Types.ObjectId, ref: 'School', required: true },
  teacherId: { type: Schema.Types.ObjectId, ref: 'Teacher', required: true },
  classId: { type: Schema.Types.ObjectId, ref: 'CurriculumClass', required: true },
  grade: { type: Number, required: true, min: 0, max: 10 },
  className: { type: String, required: true, trim: true, maxlength: 100 },
  sectionName: { type: String, trim: true, maxlength: 100 },
  division: { type: String, enum: ['A', 'B', 'C', 'D'] },
  levelId: { type: Schema.Types.ObjectId, ref: 'Level' },
  lessonId: { type: Schema.Types.ObjectId, ref: 'Lesson' },
  periodId: { type: Schema.Types.ObjectId, ref: 'AcademicPeriod' },
  title: { type: String, required: true, trim: true, maxlength: 160 },
  objective: { type: String, trim: true, maxlength: 1000 },
  notes: { type: String, trim: true, maxlength: 4000 },
  plannedAt: { type: Date, required: true },
  durationMinutes: { type: Number, required: true, min: 5, max: 240, default: 30 },
  status: { type: String, enum: ['draft', 'scheduled', 'completed', 'cancelled'], required: true, default: 'scheduled' },
}, { timestamps: true })

schema.index({ schoolId: 1, teacherId: 1, plannedAt: 1, status: 1 })
schema.index({ schoolId: 1, grade: 1, plannedAt: 1, status: 1 })
schema.index({ schoolId: 1, grade: 1, division: 1, plannedAt: 1, status: 1 })

export const TeacherTeachingPlan = model<ITeacherTeachingPlan>('TeacherTeachingPlan', schema)
