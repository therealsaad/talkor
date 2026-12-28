import { Schema, model, Document, Types } from 'mongoose'
import type { ClassDivision } from '../constants/class-division'

export type SchoolAuditAction =
  | 'teacher_invited'
  | 'teacher_activated'
  | 'kg_teacher_invited'
  | 'kg_teacher_activated'
  | 'kg_class_teacher_changed'
  | 'kg_student_auto_assigned'
  | 'kg_student_assignment_migrated'
  | 'teacher_class_assignment_changed'

export interface ISchoolAuditEvent extends Document {
  schoolId: Types.ObjectId
  actorId: Types.ObjectId
  action: SchoolAuditAction
  eventKey: string
  teacherId?: Types.ObjectId
  previousTeacherId?: Types.ObjectId
  studentId?: Types.ObjectId
  classId?: Types.ObjectId
  sectionName?: string
  division?: ClassDivision
  operation?: 'assigned' | 'unassigned' | 'reassigned'
  createdAt: Date
}

const schema = new Schema<ISchoolAuditEvent>({
  schoolId: { type: Schema.Types.ObjectId, ref: 'School', required: true, index: true },
  actorId: { type: Schema.Types.ObjectId, required: true },
  action: {
    type: String,
    enum: ['teacher_invited', 'teacher_activated', 'kg_teacher_invited', 'kg_teacher_activated', 'kg_class_teacher_changed', 'kg_student_auto_assigned', 'kg_student_assignment_migrated', 'teacher_class_assignment_changed'],
    required: true,
  },
  eventKey: { type: String, required: true },
  teacherId: { type: Schema.Types.ObjectId, ref: 'Teacher' },
  previousTeacherId: { type: Schema.Types.ObjectId, ref: 'Teacher' },
  studentId: { type: Schema.Types.ObjectId, ref: 'Student' },
  classId: { type: Schema.Types.ObjectId, ref: 'CurriculumClass' },
  sectionName: { type: String, trim: true, maxlength: 100 },
  division: { type: String, enum: ['A', 'B', 'C', 'D'] },
  operation: { type: String, enum: ['assigned', 'unassigned', 'reassigned'] },
}, { timestamps: { createdAt: true, updatedAt: false } })

schema.index({ schoolId: 1, eventKey: 1 }, { unique: true, name: 'school_audit_event_key_unique' })
schema.index({ schoolId: 1, createdAt: -1 })

export const SchoolAuditEvent = model<ISchoolAuditEvent>('SchoolAuditEvent', schema)
