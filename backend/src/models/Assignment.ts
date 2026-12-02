import { Document, Schema, Types, model } from 'mongoose'

export type AssignmentStatus = 'draft' | 'published' | 'closed' | 'archived'

export interface IAssignmentSubmission {
  studentId: Types.ObjectId
  status: 'pending' | 'submitted' | 'overdue' | 'excused' | 'reviewed'
  submittedAt?: Date
  reviewedAt?: Date
  responseText?: string
  audioUrl?: string
  score?: number
  feedback?: string
}

export interface IAssignment extends Document {
  schoolId: Types.ObjectId
  teacherId?: Types.ObjectId
  title: string
  instructions: string
  grade: number
  className?: string
  classroomId?: Types.ObjectId
  levelId?: Types.ObjectId
  lessonId?: Types.ObjectId
  activityIds: Types.ObjectId[]
  resourceIds: Types.ObjectId[]
  eligibleStudentIds: Types.ObjectId[]
  submissions: IAssignmentSubmission[]
  assignedAt: Date
  dueAt: Date
  status: AssignmentStatus
  createdAt: Date
  updatedAt: Date
}

const submissionSchema = new Schema<IAssignmentSubmission>({
  studentId: { type: Schema.Types.ObjectId, ref: 'Student', required: true },
  status: { type: String, enum: ['pending', 'submitted', 'overdue', 'excused', 'reviewed'], default: 'pending', required: true },
  submittedAt: Date,
  reviewedAt: Date,
  responseText: { type: String, trim: true, maxlength: 5000 },
  audioUrl: { type: String, trim: true, maxlength: 2048 },
  score: { type: Number, min: 0 },
  feedback: { type: String, trim: true, maxlength: 5000 },
}, { _id: false })

const assignmentSchema = new Schema<IAssignment>({
  schoolId: { type: Schema.Types.ObjectId, ref: 'School', required: true, index: true },
  teacherId: { type: Schema.Types.ObjectId, ref: 'Teacher', index: true },
  title: { type: String, required: true, trim: true, minlength: 3, maxlength: 160 },
  instructions: { type: String, required: true, trim: true, minlength: 1, maxlength: 10000 },
  grade: { type: Number, required: true, min: 0, max: 10 },
  className: { type: String, trim: true, maxlength: 100 },
  classroomId: { type: Schema.Types.ObjectId, ref: 'CurriculumClass' },
  levelId: { type: Schema.Types.ObjectId, ref: 'Level' },
  lessonId: { type: Schema.Types.ObjectId, ref: 'Lesson' },
  activityIds: [{ type: Schema.Types.ObjectId, ref: 'Activity' }],
  resourceIds: [{ type: Schema.Types.ObjectId, ref: 'Resource' }],
  eligibleStudentIds: [{ type: Schema.Types.ObjectId, ref: 'Student', required: true }],
  submissions: { type: [submissionSchema], default: [] },
  assignedAt: { type: Date, required: true, default: Date.now },
  dueAt: { type: Date, required: true },
  status: { type: String, enum: ['draft', 'published', 'closed', 'archived'], default: 'draft', required: true, index: true },
}, { timestamps: true })

assignmentSchema.index({ schoolId: 1, status: 1, dueAt: -1 })
assignmentSchema.index({ schoolId: 1, grade: 1, className: 1 })
assignmentSchema.index({ schoolId: 1, teacherId: 1, assignedAt: -1 })

export const Assignment = model<IAssignment>('Assignment', assignmentSchema)
