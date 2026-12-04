import { Schema, model, Document, Types } from 'mongoose'

export interface ITeacherResourceUsage extends Document {
  schoolId: Types.ObjectId
  teacherId: Types.ObjectId
  resourceKey: string
  favorite: boolean
  lastUsedAt?: Date
  useCount: number
  createdAt: Date
  updatedAt: Date
}

const schema = new Schema<ITeacherResourceUsage>({
  schoolId: { type: Schema.Types.ObjectId, ref: 'School', required: true },
  teacherId: { type: Schema.Types.ObjectId, ref: 'Teacher', required: true },
  resourceKey: { type: String, required: true, trim: true, maxlength: 100 },
  favorite: { type: Boolean, required: true, default: false },
  lastUsedAt: Date,
  useCount: { type: Number, required: true, default: 0, min: 0 },
}, { timestamps: true })

schema.index({ schoolId: 1, teacherId: 1, resourceKey: 1 }, { unique: true, name: 'teacher_resource_usage_unique' })
schema.index({ schoolId: 1, teacherId: 1, favorite: 1, updatedAt: -1 })
schema.index({ schoolId: 1, teacherId: 1, lastUsedAt: -1 })

export const TeacherResourceUsage = model<ITeacherResourceUsage>('TeacherResourceUsage', schema)
