import { Schema, model, Document, Types } from 'mongoose'

export const ACADEMIC_EVENT_CATEGORIES = [
  'academic',
  'assessment',
  'holiday',
  'meeting',
  'school',
  'term',
  'examination',
  'assignment_deadline',
  'curriculum_milestone',
  'teacher_meeting',
  'parent_meeting',
  'academic_review',
  'other',
] as const

export type AcademicEventCategory = typeof ACADEMIC_EVENT_CATEGORIES[number]
export type AcademicEventStatus = 'scheduled' | 'completed' | 'cancelled' | 'archived'

export interface IAcademicEvent extends Document {
  schoolId: Types.ObjectId
  title: string
  description?: string
  category: AcademicEventCategory
  startsAt: Date
  endsAt: Date
  allDay: boolean
  location?: string
  status: AcademicEventStatus
  periodId?: Types.ObjectId
  grades: number[]
  sections: Array<{ grade: number; className: string }>
  teacherIds: Types.ObjectId[]
  createdBy: Types.ObjectId
  updatedBy: Types.ObjectId
  createdAt: Date
  updatedAt: Date
}

const sectionSchema = new Schema({
  grade: { type: Number, required: true, min: 0, max: 10 },
  className: { type: String, required: true, trim: true, maxlength: 100 },
}, { _id: false })

const schema = new Schema<IAcademicEvent>({
  schoolId: { type: Schema.Types.ObjectId, ref: 'School', required: true },
  title: { type: String, required: true, trim: true, maxlength: 160 },
  description: { type: String, trim: true, maxlength: 4000 },
  category: { type: String, enum: ACADEMIC_EVENT_CATEGORIES, required: true },
  startsAt: { type: Date, required: true },
  endsAt: { type: Date, required: true },
  allDay: { type: Boolean, default: false },
  location: { type: String, trim: true, maxlength: 200 },
  status: { type: String, enum: ['scheduled', 'completed', 'cancelled', 'archived'], default: 'scheduled' },
  periodId: { type: Schema.Types.ObjectId, ref: 'AcademicPeriod' },
  grades: { type: [Number], default: [] },
  sections: { type: [sectionSchema], default: [] },
  teacherIds: { type: [Schema.Types.ObjectId], ref: 'Teacher', default: [] },
  createdBy: { type: Schema.Types.ObjectId, required: true },
  updatedBy: { type: Schema.Types.ObjectId, required: true },
}, { timestamps: true })

schema.index({ schoolId: 1, startsAt: 1, status: 1 })
schema.index({ schoolId: 1, periodId: 1, startsAt: 1 })

export const AcademicEvent = model<IAcademicEvent>('AcademicEvent', schema)
