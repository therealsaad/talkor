import { Schema, model, Document, Types } from 'mongoose'
import type { ClassDivision } from '../constants/class-division'

export interface ITeacher extends Document {
  _id: Types.ObjectId
  schoolId: Types.ObjectId
  name: string
  email: string
  contactNumber?: string
  assignedClassId?: Types.ObjectId
  assignedGrade?: number
  assignedClassName?: string
  assignedClasses: Array<{
    classId: Types.ObjectId
    grade: number
    className: string
    sectionName?: string
    division?: ClassDivision
  }>
  authVersion?: number
  passwordHash?: string
  role: 'TEACHER'
  status: 'pending' | 'active' | 'suspended'
  teacherScope: 'SCHOOL' | 'KG_A'
  activationTokenHash?: string
  activationExpiresAt?: Date
  invitedBy?: Types.ObjectId
  invitedAt?: Date
  activatedAt?: Date
  createdAt: Date
  updatedAt: Date
}

const teacherSchema = new Schema<ITeacher>(
  {
    schoolId: { type: Schema.Types.ObjectId, ref: 'School', required: true, index: true },
    name: { type: String, required: true, trim: true },
    email: { type: String, required: true, trim: true, lowercase: true },
    contactNumber: { type: String, trim: true, maxlength: 30 },
    assignedClassId: { type: Schema.Types.ObjectId, ref: 'CurriculumClass', index: true },
    assignedGrade: { type: Number, min: 0, max: 10 },
    assignedClassName: { type: String, trim: true, maxlength: 100 },
    assignedClasses: {
      type: [{
        classId: { type: Schema.Types.ObjectId, ref: 'CurriculumClass', required: true },
        grade: { type: Number, required: true, min: 0, max: 10 },
        className: { type: String, required: true, trim: true, maxlength: 100 },
        sectionName: { type: String, trim: true, maxlength: 50 },
        division: { type: String, enum: ['A', 'B', 'C', 'D'] },
        _id: false,
      }],
      default: [],
    },
    authVersion: { type: Number, default: 0 },
    passwordHash: {
      type: String,
      required: function (this: ITeacher) { return this.status !== 'pending' },
      select: false,
    },
    role: { type: String, enum: ['TEACHER'], default: 'TEACHER' },
    status: { type: String, enum: ['pending', 'active', 'suspended'], default: 'active' },
    teacherScope: { type: String, enum: ['SCHOOL', 'KG_A'], default: 'SCHOOL' },
    activationTokenHash: { type: String, select: false },
    activationExpiresAt: { type: Date, select: false },
    invitedBy: { type: Schema.Types.ObjectId },
    invitedAt: Date,
    activatedAt: Date,
  },
  { timestamps: true },
)

// Email is unique per school, not globally — two schools may each have a teacher with the same email.
teacherSchema.index({ schoolId: 1, email: 1 }, { unique: true })

export const Teacher = model<ITeacher>('Teacher', teacherSchema)
