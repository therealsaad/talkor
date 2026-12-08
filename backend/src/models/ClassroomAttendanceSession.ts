import { Document, Schema, Types, model } from 'mongoose'
import type { ClassDivision } from '../constants/class-division'

export type ClassroomAttendanceStatus = 'unmarked' | 'present' | 'absent' | 'late' | 'excused'

export interface IClassroomAttendanceStudent {
  studentId: Types.ObjectId
  fullName: string
  rollNumber: string
  status: ClassroomAttendanceStatus
  note?: string
  recordedAt: Date
  updatedAt: Date
}

export interface IClassroomAttendanceSession extends Document {
  schoolId: Types.ObjectId
  teacherId: Types.ObjectId
  classId: Types.ObjectId
  grade: number
  className: string
  sectionName?: string
  division?: ClassDivision
  attendanceDate: Date
  academicPeriodId?: Types.ObjectId
  teachingSessionId?: Types.ObjectId
  teachingPlanId?: Types.ObjectId
  sessionStartTime?: Date
  status: 'draft' | 'finalized'
  attendanceKey: string
  revision: number
  eligibleRoster: Array<{
    studentId: Types.ObjectId
    fullName: string
    rollNumber: string
  }>
  records: IClassroomAttendanceStudent[]
  finalizedAt?: Date
  createdAt: Date
  updatedAt: Date
}

const rosterSchema = new Schema({
  studentId: { type: Schema.Types.ObjectId, ref: 'Student', required: true },
  fullName: { type: String, required: true, trim: true, maxlength: 160 },
  rollNumber: { type: String, required: true, trim: true, maxlength: 100 },
}, { _id: false })

const recordSchema = new Schema<IClassroomAttendanceStudent>({
  studentId: { type: Schema.Types.ObjectId, ref: 'Student', required: true },
  fullName: { type: String, required: true, trim: true, maxlength: 160 },
  rollNumber: { type: String, required: true, trim: true, maxlength: 100 },
  status: {
    type: String,
    enum: ['unmarked', 'present', 'absent', 'late', 'excused'],
    required: true,
    default: 'unmarked',
  },
  note: { type: String, trim: true, maxlength: 1000 },
  recordedAt: { type: Date, required: true, default: Date.now },
  updatedAt: { type: Date, required: true, default: Date.now },
}, { _id: false })

const schema = new Schema<IClassroomAttendanceSession>({
  schoolId: { type: Schema.Types.ObjectId, ref: 'School', required: true, index: true },
  teacherId: { type: Schema.Types.ObjectId, ref: 'Teacher', required: true, index: true },
  classId: { type: Schema.Types.ObjectId, ref: 'CurriculumClass', required: true },
  grade: { type: Number, required: true, min: 0, max: 10 },
  className: { type: String, required: true, trim: true, maxlength: 100 },
  sectionName: { type: String, trim: true, maxlength: 100 },
  division: { type: String, enum: ['A', 'B', 'C', 'D'] },
  attendanceDate: { type: Date, required: true },
  academicPeriodId: { type: Schema.Types.ObjectId, ref: 'AcademicPeriod' },
  teachingSessionId: { type: Schema.Types.ObjectId, ref: 'TeacherTeachingSession' },
  teachingPlanId: { type: Schema.Types.ObjectId, ref: 'TeacherTeachingPlan' },
  sessionStartTime: Date,
  status: { type: String, enum: ['draft', 'finalized'], required: true, default: 'draft' },
  attendanceKey: { type: String, required: true, unique: true, maxlength: 300 },
  revision: { type: Number, required: true, default: 0, min: 0 },
  eligibleRoster: { type: [rosterSchema], required: true, default: [] },
  records: { type: [recordSchema], required: true, default: [] },
  finalizedAt: Date,
}, { timestamps: true })

schema.index({ schoolId: 1, teacherId: 1, attendanceDate: -1, status: 1 })
schema.index({ schoolId: 1, classId: 1, sectionName: 1, attendanceDate: -1 })
schema.index({ schoolId: 1, grade: 1, division: 1, attendanceDate: -1, status: 1 })
schema.index({ schoolId: 1, 'records.studentId': 1, attendanceDate: -1 })

export const ClassroomAttendanceSession = model<IClassroomAttendanceSession>('ClassroomAttendanceSession', schema)
