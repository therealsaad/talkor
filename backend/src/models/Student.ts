import { Schema, model, Document, Types } from 'mongoose'
import type { ClassDivision } from '../constants/class-division'

export interface IStudent extends Document {
  _id: Types.ObjectId
  schoolId: Types.ObjectId
  teacherId?: Types.ObjectId
  fullName: string
  rollNumber: string
  studentCode?: string // legacy field; excluded from normal queries and no longer written
  passwordHash: string
  pinLookup?: string
  pinLookupKeyVersion?: 'primary' | 'legacy'
  pinCredentialAudit?: Array<{ action: 'reset' | 'repair'; actorId: Types.ObjectId; actorRole: 'SCHOOL_ADMIN' | 'TEACHER'; at: Date }>
  authVersion: number
  grade: number // 0 = KG, 1-10 = grades
  kgAlphabetPilotEnabled?: boolean // school-admin-approved ABCD pilot only; independent of legacy KG drafts
  kgLevel6ReleaseApproved?: boolean // explicit principal approval; never implied by earlier KG progress
  className?: string // e.g. "4A" — display/section label, distinct from grade
  division?: ClassDivision | null
  avatar?: string
  avatarType: 'BOY' | 'GIRL'
  status: 'active' | 'inactive'
  kgAAddedNotification?: {
    teacherId: Types.ObjectId
    createdAt: Date
    readAt?: Date
  }
  kgAssignmentHistory?: Array<{
    eventKey: string
    action: 'auto_assigned' | 'roster_migrated'
    teacherId: Types.ObjectId
    previousTeacherId?: Types.ObjectId
    actorId: Types.ObjectId
    createdAt: Date
  }>
  lastLoginAt?: Date
  createdAt: Date
  updatedAt: Date
}

const studentSchema = new Schema<IStudent>(
  {
    schoolId: { type: Schema.Types.ObjectId, ref: 'School', required: true, index: true },
    teacherId: { type: Schema.Types.ObjectId, ref: 'Teacher' },
    fullName: { type: String, required: true, trim: true },
    rollNumber: { type: String, required: true, trim: true },
    studentCode: { type: String, trim: true, uppercase: true, select: false },
    passwordHash: { type: String, required: true, select: false },
    pinLookup: { type: String, select: false },
    pinLookupKeyVersion: { type: String, enum: ['primary', 'legacy'], select: false },
    // Written atomically with a credential mutation; never returned in roster responses.
    pinCredentialAudit: {
      type: [new Schema({
        action: { type: String, enum: ['reset', 'repair'], required: true },
        actorId: { type: Schema.Types.ObjectId, required: true },
        actorRole: { type: String, enum: ['SCHOOL_ADMIN', 'TEACHER'], required: true },
        at: { type: Date, required: true },
      }, { _id: false })],
      default: undefined,
      select: false,
    },
    authVersion: { type: Number, default: 0 },
    grade: { type: Number, required: true, min: 0, max: 10 },
    kgAlphabetPilotEnabled: { type: Boolean, default: false },
    kgLevel6ReleaseApproved: { type: Boolean, default: false },
    className: { type: String, trim: true },
    division: { type: String, enum: ['A', 'B', 'C', 'D'] },
    avatar: { type: String },
    avatarType: { type: String, enum: ['BOY', 'GIRL'], required: true, default: 'BOY' },
    status: { type: String, enum: ['active', 'inactive'], default: 'active' },
    lastLoginAt: { type: Date },
    kgAAddedNotification: {
      type: new Schema({
        teacherId: { type: Schema.Types.ObjectId, ref: 'Teacher', required: true },
        createdAt: { type: Date, required: true },
        readAt: { type: Date },
      }, { _id: false }),
      select: false,
    },
    kgAssignmentHistory: {
      type: [new Schema({
        eventKey: { type: String, required: true },
        action: { type: String, enum: ['auto_assigned', 'roster_migrated'], required: true },
        teacherId: { type: Schema.Types.ObjectId, ref: 'Teacher', required: true },
        previousTeacherId: { type: Schema.Types.ObjectId, ref: 'Teacher' },
        actorId: { type: Schema.Types.ObjectId, required: true },
        createdAt: { type: Date, required: true },
      }, { _id: false })],
      default: undefined,
      select: false,
    },
  },
  { timestamps: true },
)

studentSchema.index({ pinLookup: 1 }, { unique: true, partialFilterExpression: { pinLookup: { $type: 'string' } } })
// Roll numbers restart for every class/section. Keeping grade and className in
// the database constraint prevents accidental duplicates inside one roster
// without reserving (for example) roll 1 across the whole school.
studentSchema.index(
  { schoolId: 1, grade: 1, division: 1, className: 1, rollNumber: 1 },
  { unique: true, name: 'student_roll_per_division_unique_v3' },
)
studentSchema.index({ schoolId: 1, fullName: 1 })
studentSchema.index({ schoolId: 1, grade: 1, className: 1, fullName: 1 })
studentSchema.index({ schoolId: 1, grade: 1, division: 1, status: 1, fullName: 1 })
studentSchema.index({ schoolId: 1, teacherId: 1, grade: 1, fullName: 1 })

export const Student = model<IStudent>('Student', studentSchema)
