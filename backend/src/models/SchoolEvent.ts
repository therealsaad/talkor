import { Document, model, Schema, Types } from 'mongoose'

export const SCHOOL_EVENT_CATEGORIES = [
  'school_event',
  'examination',
  'holiday',
  'parent_teacher_meeting',
] as const

export type SchoolEventCategory = (typeof SCHOOL_EVENT_CATEGORIES)[number]

export interface ISchoolEvent extends Document {
  _id: Types.ObjectId
  schoolId: Types.ObjectId
  title: string
  description: string
  category: SchoolEventCategory
  startsAt: Date
  endsAt: Date
  targetGrades: number[]
  createdAt: Date
  updatedAt: Date
}

const schoolEventSchema = new Schema<ISchoolEvent>(
  {
    schoolId: { type: Schema.Types.ObjectId, ref: 'School', required: true },
    title: { type: String, required: true, trim: true, maxlength: 120 },
    description: { type: String, trim: true, maxlength: 2000, default: '' },
    category: { type: String, enum: SCHOOL_EVENT_CATEGORIES, required: true },
    startsAt: { type: Date, required: true },
    endsAt: { type: Date, required: true },
    targetGrades: {
      type: [{ type: Number, min: 0, max: 10 }],
      default: [],
      validate: {
        validator: (grades: number[]) => new Set(grades).size === grades.length,
        message: 'Target grades must be unique',
      },
    },
  },
  { timestamps: true },
)

schoolEventSchema.index({ schoolId: 1, startsAt: 1 })
schoolEventSchema.index({ schoolId: 1, category: 1, startsAt: 1 })

export const SchoolEvent = model<ISchoolEvent>('SchoolEvent', schoolEventSchema)
