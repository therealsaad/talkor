import { Schema, model, Document, Types } from 'mongoose'

export interface IAcademicPeriod extends Document {
  schoolId: Types.ObjectId
  label: string
  academicYear: string
  startDate: Date
  endDate: Date
  status: 'active' | 'archived'
  createdBy: Types.ObjectId
  updatedBy: Types.ObjectId
  createdAt: Date
  updatedAt: Date
}

const schema = new Schema<IAcademicPeriod>({
  schoolId: { type: Schema.Types.ObjectId, ref: 'School', required: true },
  label: { type: String, required: true, trim: true, maxlength: 100 },
  academicYear: { type: String, required: true, trim: true, maxlength: 20 },
  startDate: { type: Date, required: true },
  endDate: { type: Date, required: true },
  status: { type: String, enum: ['active', 'archived'], default: 'active' },
  createdBy: { type: Schema.Types.ObjectId, required: true },
  updatedBy: { type: Schema.Types.ObjectId, required: true },
}, { timestamps: true })

schema.index({ schoolId: 1, academicYear: 1, label: 1 }, { unique: true })
schema.index({ schoolId: 1, status: 1, startDate: 1 })

export const AcademicPeriod = model<IAcademicPeriod>('AcademicPeriod', schema)
