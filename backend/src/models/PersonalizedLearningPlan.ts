import { Document, Schema, Types, model } from 'mongoose'

export type LearningPlanStatus = 'draft' | 'active' | 'under_review' | 'completed' | 'cancelled' | 'archived'
export type LearningGoalStatus = 'not_started' | 'in_progress' | 'achieved' | 'needs_review' | 'cancelled'
export type LearningSkill =
  | 'alphabet_recognition'
  | 'vocabulary'
  | 'reading'
  | 'writing'
  | 'listening'
  | 'speaking'
  | 'pronunciation'
  | 'grammar'
  | 'assessment_performance'
  | 'assignment_performance'
  | 'curriculum_progress'
  | 'other'
export type LearningMetric =
  | 'activity_accuracy'
  | 'activity_count'
  | 'alphabet_accuracy'
  | 'completed_levels'
  | 'assessment_percentage'
  | 'assignment_percentage'
  | 'teacher_review'

export interface IGoalEvidenceSnapshot {
  value?: number
  observations: number
  source: string
  lastRecordedAt?: Date
  recordedAt: Date
}

export interface ILearningGoal {
  goalId: string
  skill: LearningSkill
  description: string
  metric: LearningMetric
  successCriteria: string
  targetValue?: number
  baseline: IGoalEvidenceSnapshot
  status: LearningGoalStatus
  activityIds: Types.ObjectId[]
  assignmentIds: Types.ObjectId[]
  reviewHistory: Array<{
    reviewedAt: Date
    reviewerId: Types.ObjectId
    status: LearningGoalStatus
    currentValue?: number
    observations: number
    progressPercent?: number
    evidenceSource: string
    notes?: string
  }>
}

export interface IPersonalizedLearningPlan extends Document {
  schoolId: Types.ObjectId
  teacherId: Types.ObjectId
  studentId: Types.ObjectId
  classroomId?: Types.ObjectId
  grade: number
  className?: string
  title: string
  description?: string
  learningObjective: string
  teacherInstructions?: string
  teacherNotes?: string
  status: LearningPlanStatus
  startAt: Date
  reviewAt: Date
  targetAt: Date
  goals: ILearningGoal[]
  linkedInterventionId?: Types.ObjectId
  reviewHistory: Array<{
    reviewedAt: Date
    reviewerId: Types.ObjectId
    notes: string
    previousStatus: LearningPlanStatus
    status: LearningPlanStatus
    nextReviewAt?: Date
  }>
  completedAt?: Date
  createdAt: Date
  updatedAt: Date
}

const evidenceSnapshotSchema = new Schema<IGoalEvidenceSnapshot>({
  value: { type: Number, min: 0 },
  observations: { type: Number, required: true, min: 0 },
  source: { type: String, required: true, trim: true, maxlength: 160 },
  lastRecordedAt: Date,
  recordedAt: { type: Date, required: true },
}, { _id: false })

const goalReviewSchema = new Schema({
  reviewedAt: { type: Date, required: true },
  reviewerId: { type: Schema.Types.ObjectId, ref: 'Teacher', required: true },
  status: { type: String, enum: ['not_started', 'in_progress', 'achieved', 'needs_review', 'cancelled'], required: true },
  currentValue: { type: Number, min: 0 },
  observations: { type: Number, required: true, min: 0 },
  progressPercent: { type: Number, min: 0, max: 100 },
  evidenceSource: { type: String, required: true, trim: true, maxlength: 160 },
  notes: { type: String, trim: true, maxlength: 2000 },
}, { _id: false })

const goalSchema = new Schema<ILearningGoal>({
  goalId: { type: String, required: true, trim: true, maxlength: 64 },
  skill: {
    type: String,
    enum: ['alphabet_recognition', 'vocabulary', 'reading', 'writing', 'listening', 'speaking', 'pronunciation', 'grammar', 'assessment_performance', 'assignment_performance', 'curriculum_progress', 'other'],
    required: true,
  },
  description: { type: String, required: true, trim: true, minlength: 3, maxlength: 500 },
  metric: {
    type: String,
    enum: ['activity_accuracy', 'activity_count', 'alphabet_accuracy', 'completed_levels', 'assessment_percentage', 'assignment_percentage', 'teacher_review'],
    required: true,
  },
  successCriteria: { type: String, required: true, trim: true, minlength: 3, maxlength: 500 },
  targetValue: { type: Number, min: 0, max: 100000 },
  baseline: { type: evidenceSnapshotSchema, required: true },
  status: { type: String, enum: ['not_started', 'in_progress', 'achieved', 'needs_review', 'cancelled'], default: 'not_started', required: true },
  activityIds: [{ type: Schema.Types.ObjectId, ref: 'Activity' }],
  assignmentIds: [{ type: Schema.Types.ObjectId, ref: 'Assignment' }],
  reviewHistory: { type: [goalReviewSchema], default: [] },
}, { _id: false })

const planReviewSchema = new Schema({
  reviewedAt: { type: Date, required: true },
  reviewerId: { type: Schema.Types.ObjectId, ref: 'Teacher', required: true },
  notes: { type: String, required: true, trim: true, minlength: 3, maxlength: 5000 },
  previousStatus: { type: String, enum: ['draft', 'active', 'under_review', 'completed', 'cancelled', 'archived'], required: true },
  status: { type: String, enum: ['draft', 'active', 'under_review', 'completed', 'cancelled', 'archived'], required: true },
  nextReviewAt: Date,
}, { _id: false })

const planSchema = new Schema<IPersonalizedLearningPlan>({
  schoolId: { type: Schema.Types.ObjectId, ref: 'School', required: true, index: true },
  teacherId: { type: Schema.Types.ObjectId, ref: 'Teacher', required: true, index: true },
  studentId: { type: Schema.Types.ObjectId, ref: 'Student', required: true, index: true },
  classroomId: { type: Schema.Types.ObjectId, ref: 'CurriculumClass' },
  grade: { type: Number, required: true, min: 0, max: 10 },
  className: { type: String, trim: true, maxlength: 100 },
  title: { type: String, required: true, trim: true, minlength: 3, maxlength: 160 },
  description: { type: String, trim: true, maxlength: 2000 },
  learningObjective: { type: String, required: true, trim: true, minlength: 3, maxlength: 1000 },
  teacherInstructions: { type: String, trim: true, maxlength: 3000 },
  teacherNotes: { type: String, trim: true, maxlength: 5000 },
  status: { type: String, enum: ['draft', 'active', 'under_review', 'completed', 'cancelled', 'archived'], default: 'draft', required: true, index: true },
  startAt: { type: Date, required: true },
  reviewAt: { type: Date, required: true, index: true },
  targetAt: { type: Date, required: true },
  goals: { type: [goalSchema], required: true, validate: [(goals: ILearningGoal[]) => goals.length > 0 && goals.length <= 15, 'A plan must contain between 1 and 15 goals'] },
  linkedInterventionId: { type: Schema.Types.ObjectId, ref: 'AcademicIntervention' },
  reviewHistory: { type: [planReviewSchema], default: [] },
  completedAt: Date,
}, { timestamps: true, optimisticConcurrency: true })

planSchema.index({ schoolId: 1, teacherId: 1, status: 1, reviewAt: 1 })
planSchema.index({ schoolId: 1, studentId: 1, status: 1 })
planSchema.index({ schoolId: 1, teacherId: 1, studentId: 1, createdAt: -1 })

export const PersonalizedLearningPlan = model<IPersonalizedLearningPlan>('PersonalizedLearningPlan', planSchema)
