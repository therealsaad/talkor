import { Document, Schema, Types, model } from 'mongoose'

export type AssessmentStatus = 'draft' | 'scheduled' | 'published' | 'completed' | 'archived'
export type ParticipationStatus = 'not_attempted' | 'submitted' | 'awaiting_review' | 'graded' | 'excused'

export interface IAssessmentQuestion {
  id: string
  type: 'mcq' | 'true_false' | 'short_text' | 'written' | 'fill_blank'
  prompt: string
  options?: string[]
  correctAnswer?: string
  marks: number
}

export interface IAssessmentResult {
  studentId: Types.ObjectId
  status: ParticipationStatus
  score?: number
  submittedAt?: Date
  gradedAt?: Date
  feedback?: string
  answers?: Array<{ questionId: string; answer: string }>
  startedAt?: Date
  releasedAt?: Date
}

export interface IAssessment extends Document {
  schoolId: Types.ObjectId
  teacherId?: Types.ObjectId
  title: string
  description?: string
  instructions?: string
  assessmentType?: 'quiz' | 'unit_test' | 'practice_test' | 'written'
  topic: string
  grade: number
  className?: string
  classroomId?: Types.ObjectId
  levelId?: Types.ObjectId
  lessonId?: Types.ObjectId
  questionIds: Types.ObjectId[]
  questions: IAssessmentQuestion[]
  eligibleStudentIds: Types.ObjectId[]
  results: IAssessmentResult[]
  scheduledAt: Date
  durationMinutes: number
  maximumMarks: number
  status: AssessmentStatus
  createdAt: Date
  updatedAt: Date
}

const answerSchema = new Schema({
  questionId: { type: String, required: true },
  answer: { type: String, trim: true, maxlength: 5000 },
}, { _id: false })

const resultSchema = new Schema<IAssessmentResult>({
  studentId: { type: Schema.Types.ObjectId, ref: 'Student', required: true },
  status: { type: String, enum: ['not_attempted', 'submitted', 'awaiting_review', 'graded', 'excused'], default: 'not_attempted', required: true },
  score: { type: Number, min: 0 },
  submittedAt: Date,
  gradedAt: Date,
  feedback: { type: String, trim: true, maxlength: 5000 },
  answers: { type: [answerSchema], default: [] },
  startedAt: Date,
  releasedAt: Date,
}, { _id: false })

const questionSchema = new Schema<IAssessmentQuestion>({
  id: { type: String, required: true },
  type: { type: String, enum: ['mcq', 'true_false', 'short_text', 'written', 'fill_blank'], required: true },
  prompt: { type: String, required: true, trim: true, maxlength: 2000 },
  options: [{ type: String, trim: true, maxlength: 500 }],
  correctAnswer: { type: String, trim: true, maxlength: 500, select: false },
  marks: { type: Number, required: true, min: 0, max: 1000 },
}, { _id: false })

const assessmentSchema = new Schema<IAssessment>({
  schoolId: { type: Schema.Types.ObjectId, ref: 'School', required: true, index: true },
  teacherId: { type: Schema.Types.ObjectId, ref: 'Teacher', index: true },
  title: { type: String, required: true, trim: true, minlength: 3, maxlength: 160 },
  description: { type: String, trim: true, maxlength: 5000 },
  instructions: { type: String, trim: true, maxlength: 10000 },
  assessmentType: { type: String, enum: ['quiz', 'unit_test', 'practice_test', 'written'], default: 'quiz' },
  topic: { type: String, required: true, trim: true, minlength: 2, maxlength: 200 },
  grade: { type: Number, required: true, min: 0, max: 10 },
  className: { type: String, trim: true, maxlength: 100 },
  classroomId: { type: Schema.Types.ObjectId, ref: 'CurriculumClass' },
  levelId: { type: Schema.Types.ObjectId, ref: 'Level' },
  lessonId: { type: Schema.Types.ObjectId, ref: 'Lesson' },
  questionIds: [{ type: Schema.Types.ObjectId }],
  questions: { type: [questionSchema], default: [] },
  eligibleStudentIds: [{ type: Schema.Types.ObjectId, ref: 'Student', required: true }],
  results: { type: [resultSchema], default: [] },
  scheduledAt: { type: Date, required: true },
  durationMinutes: { type: Number, required: true, min: 5, max: 300 },
  maximumMarks: { type: Number, required: true, min: 1, max: 1000 },
  status: { type: String, enum: ['draft', 'scheduled', 'published', 'completed', 'archived'], default: 'draft', required: true, index: true },
}, { timestamps: true })

assessmentSchema.index({ schoolId: 1, status: 1, scheduledAt: -1 })
assessmentSchema.index({ schoolId: 1, grade: 1, className: 1 })

export const Assessment = model<IAssessment>('Assessment', assessmentSchema)
