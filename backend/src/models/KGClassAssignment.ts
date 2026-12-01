import { Schema, model, Document, Types } from 'mongoose'

export interface IKGClassAssignment extends Document {
  schoolId: Types.ObjectId
  grade: 0
  className: 'KG-A'
  primaryTeacherId?: Types.ObjectId
  assignmentRevision: number
  assignmentHistory: Array<{
    eventKey: string
    teacherId: Types.ObjectId
    previousTeacherId?: Types.ObjectId
    actorId: Types.ObjectId
    assignedAt: Date
  }>
  lastRosterSync?: {
    previewToken: string
    resultFingerprint: string
    targetTeacherId: Types.ObjectId
    reassignAssignedStudents: boolean
    assignmentRevision: number
    plannedStudentIds: Types.ObjectId[]
    completedStudentIds: Types.ObjectId[]
    assignedCount: number
    alreadyAssignedCount: number
    skippedAssignedElsewhereCount: number
    invalidRecordCount: number
    appliedAt: Date
  }
  activeMigration?: {
    previewToken: string
    targetTeacherId: Types.ObjectId
    reassignAssignedStudents: boolean
    assignmentRevision: number
    plannedStudentIds: Types.ObjectId[]
    completedStudentIds: Types.ObjectId[]
    pendingStudentIds: Types.ObjectId[]
    startedAt: Date
  }
  lockToken?: string
  lockExpiresAt?: Date
  lockFence: number
  createdAt: Date
  updatedAt: Date
}

const schema = new Schema<IKGClassAssignment>({
  schoolId: { type: Schema.Types.ObjectId, ref: 'School', required: true },
  grade: { type: Number, enum: [0], required: true, default: 0 },
  className: { type: String, enum: ['KG-A'], required: true, default: 'KG-A' },
  primaryTeacherId: { type: Schema.Types.ObjectId, ref: 'Teacher' },
  assignmentRevision: { type: Number, required: true, default: 0 },
  assignmentHistory: [{
    _id: false,
    eventKey: { type: String, required: true },
    teacherId: { type: Schema.Types.ObjectId, ref: 'Teacher', required: true },
    previousTeacherId: { type: Schema.Types.ObjectId, ref: 'Teacher' },
    actorId: { type: Schema.Types.ObjectId, required: true },
    assignedAt: { type: Date, required: true },
  }],
  lastRosterSync: {
    type: new Schema({
      previewToken: { type: String, required: true },
      resultFingerprint: { type: String, required: true },
      targetTeacherId: { type: Schema.Types.ObjectId, ref: 'Teacher', required: true },
      reassignAssignedStudents: { type: Boolean, required: true },
      assignmentRevision: { type: Number, required: true },
      plannedStudentIds: [{ type: Schema.Types.ObjectId, ref: 'Student' }],
      completedStudentIds: [{ type: Schema.Types.ObjectId, ref: 'Student' }],
      assignedCount: { type: Number, required: true },
      alreadyAssignedCount: { type: Number, required: true },
      skippedAssignedElsewhereCount: { type: Number, required: true },
      invalidRecordCount: { type: Number, required: true },
      appliedAt: { type: Date, required: true },
    }, { _id: false }),
    default: undefined,
  },
  activeMigration: {
    type: new Schema({
      previewToken: { type: String, required: true },
      targetTeacherId: { type: Schema.Types.ObjectId, ref: 'Teacher', required: true },
      reassignAssignedStudents: { type: Boolean, required: true },
      assignmentRevision: { type: Number, required: true },
      plannedStudentIds: [{ type: Schema.Types.ObjectId, ref: 'Student' }],
      completedStudentIds: [{ type: Schema.Types.ObjectId, ref: 'Student' }],
      pendingStudentIds: [{ type: Schema.Types.ObjectId, ref: 'Student' }],
      startedAt: { type: Date, required: true },
    }, { _id: false }),
    default: undefined,
  },
  lockToken: { type: String, select: false },
  lockExpiresAt: { type: Date, select: false },
  lockFence: { type: Number, required: true, default: 0 },
}, { timestamps: true })

schema.index({ schoolId: 1, grade: 1, className: 1 }, { unique: true, name: 'school_kg_a_assignment_unique' })

export const KGClassAssignment = model<IKGClassAssignment>('KGClassAssignment', schema)
