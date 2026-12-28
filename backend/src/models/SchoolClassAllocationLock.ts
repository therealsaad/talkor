import { Schema, model, Document, Types } from 'mongoose'

export interface ISchoolClassAllocationLock extends Document {
  schoolId: Types.ObjectId
  classId: Types.ObjectId
  revision: number
  createdAt: Date
  updatedAt: Date
}

const schema = new Schema<ISchoolClassAllocationLock>({
  schoolId: { type: Schema.Types.ObjectId, ref: 'School', required: true },
  classId: { type: Schema.Types.ObjectId, ref: 'CurriculumClass', required: true },
  revision: { type: Number, default: 0 },
}, { timestamps: true })

schema.index({ schoolId: 1, classId: 1 }, { unique: true })

export const SchoolClassAllocationLock = model<ISchoolClassAllocationLock>('SchoolClassAllocationLock', schema)
