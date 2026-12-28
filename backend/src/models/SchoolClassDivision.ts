import { Document, model, Schema, Types } from 'mongoose'
import { CLASS_DIVISIONS, type ClassDivision } from '../constants/class-division'

export interface ISchoolClassDivision extends Document {
  schoolId: Types.ObjectId
  grade: number
  division: ClassDivision
  createdAt: Date
  updatedAt: Date
}

const schema = new Schema<ISchoolClassDivision>({
  schoolId: { type: Schema.Types.ObjectId, ref: 'School', required: true },
  grade: {
    type: Number,
    required: true,
    min: 1,
    max: 10,
    validate: { validator: Number.isInteger, message: 'Grade must be an integer' },
  },
  division: { type: String, enum: CLASS_DIVISIONS, required: true },
}, { timestamps: true })

schema.index({ schoolId: 1, grade: 1, division: 1 }, { unique: true })

export const SchoolClassDivision = model<ISchoolClassDivision>('SchoolClassDivision', schema)
