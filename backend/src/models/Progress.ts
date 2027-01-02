import { Schema, model, Document, Types } from 'mongoose'

export interface ILessonProgress {
  lessonId: Types.ObjectId
  completedActivityIds: Types.ObjectId[]
  completed: boolean
  accuracy: number
  totalTimeMs: number
  completedAt?: Date
}

export interface ILevelProgress {
  levelId: Types.ObjectId
  status: 'locked' | 'unlocked' | 'in-progress' | 'completed'
  lessons: ILessonProgress[]
  accuracy: number
  totalTimeMs: number
  unlockedAt?: Date
  completedAt?: Date
}

export interface IClass1VolumeAttempt {
  activityId: string
  idempotencyKey: string
  answer: string
  normalizedAnswer: string
  correct: boolean
  score: number
  attemptNumber: number
  startedAt: Date
  submittedAt: Date
  timeTakenMs: number
  hintsUsed: number
  feedback: string
}

export interface IClass1VolumeProgress {
  volumeId: string
  status: 'locked' | 'unlocked' | 'in-progress' | 'completed'
  completedActivityIds: string[]
  contentVersion?: string
  completedActivityIdsByVersion?: Array<{ contentVersion: string; completedActivityIds: string[] }>
  attempts: IClass1VolumeAttempt[]
  videoCompletedAt?: Date
  videoPlaybackTicketHash?: string
  videoPlaybackStartedAt?: Date
  unlockedAt?: Date
  completedAt?: Date
}

export interface IProgress extends Document {
  _id: Types.ObjectId
  studentId: Types.ObjectId
  classId: Types.ObjectId
  curriculumVersion: string
  levels: ILevelProgress[]
  class1Volumes: IClass1VolumeProgress[]
  homePractice?: { failedAttemptIds?: string[]; skippedSessionIds?: string[]; started: Date; watched: boolean; cursor: number; attempt: string; levelId: Types.ObjectId }
  toysPractice?: IProgress['homePractice']
  greetingsReview?: { failedAttemptIds?: string[]; skippedSessionIds?: string[]; started: Date; watched: boolean; cursor: number }
  homeReplay?: IProgress['homePractice']
  toysReplay?: IProgress['homePractice']
  greetingsReplay?: { failedAttemptIds?: string[]; skippedSessionIds?: string[]; started: Date; watched: boolean; cursor: number; attempt: string }
  marketPractice?: IProgress['likesPractice']
  marketReview?: IProgress['likesPractice']
  directionsPractice?: IProgress['likesPractice']
  directionsReview?: IProgress['likesPractice']
  retellingPractice?: IProgress['likesPractice']
  retellingReview?: IProgress['likesPractice']
  likesReview?: IProgress['likesPractice']
  likesPractice?: {
    lessonId: Types.ObjectId
    started: Date
    watched: boolean
    cursor: number
    attempt: string
    failedAttemptIds?: string[]
    skippedSessionIds?: string[]
  }
  describingPeopleReview?: IProgress['describingPeoplePractice']
  describingPeoplePractice?: {
    lessonId: Types.ObjectId
    started: Date
    cursor: number
    attempt: string
    replayCount?: number
    failedAttemptIds?: string[]
    completedSessionIds?: string[]
    adaptiveSignals?: {
      struggledWords: string[]
      comparativeIssues: number
      totalHintsUsed: number
    }
    lastRubric?: {
      vocabulary: number
      grammar: number
      fluency: number | null
      pronunciation: null
      pronunciationStatus: 'unverified'
      decisionSource: string
      recordedAt: Date
    }
  }
  healthDoctorReview?: IProgress['healthDoctorPractice']
  healthDoctorPractice?: {
    lessonId: Types.ObjectId
    started: Date
    cursor: number
    attempt: string
    replayCount?: number
    failedAttemptIds?: string[]
    completedSessionIds?: string[]
    adaptiveSignals?: {
      struggledWords: string[]
      grammarIssues: number
      totalHintsUsed: number
    }
    lastRubric?: {
      vocabulary: number
      grammar: number
      fluency: number | null
      pronunciation: null
      pronunciationStatus: 'unverified'
      decisionSource: string
      recordedAt: Date
    }
  }
  shoppingBargainingReview?: IProgress['shoppingBargainingPractice']
  shoppingBargainingPractice?: {
    lessonId: Types.ObjectId
    started: Date
    cursor: number
    attempt: string
    replayCount?: number
    failedAttemptIds?: string[]
    completedSessionIds?: string[]
    completedInteractionIds?: string[]
    adaptiveSignals?: {
      struggledWords: string[]
      grammarIssues: number
      totalHintsUsed: number
    }
    lastRubric?: {
      vocabulary: number
      grammar: number
      fluency: number | null
      pronunciation: null
      pronunciationStatus: 'unverified'
      decisionSource: string
      recordedAt: Date
    }
  }
  spokenV2HelloPractice?: { practisedSessionIds: string[] }
  xp: number
  stars: number
  streak: number
  lastActivityAt?: Date
  updatedAt: Date
  createdAt: Date
}

const lessonProgressSchema = new Schema<ILessonProgress>(
  {
    lessonId: { type: Schema.Types.ObjectId, ref: 'Lesson', required: true },
    completedActivityIds: [{ type: Schema.Types.ObjectId, ref: 'Activity' }],
    completed: { type: Boolean, default: false },
    accuracy: { type: Number, default: 0 },
    totalTimeMs: { type: Number, default: 0 },
    completedAt: { type: Date },
  },
  { _id: false },
)

const levelProgressSchema = new Schema<ILevelProgress>(
  {
    levelId: { type: Schema.Types.ObjectId, ref: 'Level', required: true },
    status: { type: String, enum: ['locked', 'unlocked', 'in-progress', 'completed'], default: 'locked' },
    lessons: [lessonProgressSchema],
    accuracy: { type: Number, default: 0 },
    totalTimeMs: { type: Number, default: 0 },
    unlockedAt: { type: Date },
    completedAt: { type: Date },
  },
  { _id: false },
)

const class1VolumeAttemptSchema = new Schema<IClass1VolumeAttempt>(
  {
    activityId: { type: String, required: true },
    idempotencyKey: { type: String, required: true },
    answer: { type: String, required: true },
    normalizedAnswer: { type: String, required: true },
    correct: { type: Boolean, required: true },
    score: { type: Number, required: true, min: 0, max: 100 },
    attemptNumber: { type: Number, required: true, min: 1 },
    startedAt: { type: Date, required: true },
    submittedAt: { type: Date, required: true },
    timeTakenMs: { type: Number, required: true, min: 0 },
    hintsUsed: { type: Number, required: true, min: 0 },
    feedback: { type: String, required: true },
  },
  { _id: false },
)

const class1VolumeProgressSchema = new Schema<IClass1VolumeProgress>(
  {
    volumeId: { type: String, required: true },
    status: { type: String, enum: ['locked', 'unlocked', 'in-progress', 'completed'], required: true },
    completedActivityIds: { type: [String], default: [] },
    contentVersion: { type: String },
    completedActivityIdsByVersion: { type: [{
      contentVersion: { type: String, required: true },
      completedActivityIds: { type: [String], default: [] },
      _id: false,
    }], default: [] },
    attempts: { type: [class1VolumeAttemptSchema], default: [] },
    videoCompletedAt: { type: Date },
    videoPlaybackTicketHash: { type: String },
    videoPlaybackStartedAt: { type: Date },
    unlockedAt: { type: Date },
    completedAt: { type: Date },
  },
  { _id: false },
)

const classTwoCheckpoint = new Schema({
  started: Date, watched: Boolean, cursor: Number, failedAttemptIds: [String], skippedSessionIds: [String], attempt: String, levelId: Schema.Types.ObjectId,
}, { _id: false })

const likesCheckpoint = new Schema({
  lessonId: Schema.Types.ObjectId, started: Date, watched: Boolean, cursor: Number, attempt: String,
  failedAttemptIds: { type: [String], default: [] },
  skippedSessionIds: { type: [String], default: [] },
}, { _id: false })

const describingPeopleCheckpoint = new Schema({
  lessonId: Schema.Types.ObjectId,
  started: Date,
  cursor: { type: Number, default: 0 },
  attempt: String,
  replayCount: { type: Number, default: 0 },
  failedAttemptIds: { type: [String], default: [] },
  completedSessionIds: { type: [String], default: [] },
  adaptiveSignals: {
    type: new Schema({
      struggledWords: { type: [String], default: [] },
      comparativeIssues: { type: Number, default: 0 },
      totalHintsUsed: { type: Number, default: 0 },
    }, { _id: false }),
    default: undefined,
  },
  lastRubric: {
    type: new Schema({
      vocabulary: Number,
      grammar: Number,
      fluency: { type: Number, default: null },
      pronunciation: { type: Number, default: null },
      pronunciationStatus: { type: String, default: 'unverified' },
      decisionSource: String,
      recordedAt: Date,
    }, { _id: false }),
    default: undefined,
  },
}, { _id: false })

const healthDoctorCheckpoint = new Schema({
  lessonId: Schema.Types.ObjectId,
  started: Date,
  cursor: { type: Number, default: 0 },
  attempt: String,
  replayCount: { type: Number, default: 0 },
  failedAttemptIds: { type: [String], default: [] },
  completedSessionIds: { type: [String], default: [] },
  adaptiveSignals: {
    type: new Schema({
      struggledWords: { type: [String], default: [] },
      grammarIssues: { type: Number, default: 0 },
      totalHintsUsed: { type: Number, default: 0 },
    }, { _id: false }),
    default: undefined,
  },
  lastRubric: {
    type: new Schema({
      vocabulary: Number,
      grammar: Number,
      fluency: { type: Number, default: null },
      pronunciation: { type: Number, default: null },
      pronunciationStatus: { type: String, default: 'unverified' },
      decisionSource: String,
      recordedAt: Date,
    }, { _id: false }),
    default: undefined,
  },
}, { _id: false })

const shoppingBargainingCheckpoint = new Schema({
  lessonId: Schema.Types.ObjectId,
  started: Date,
  cursor: { type: Number, default: 0 },
  attempt: String,
  replayCount: { type: Number, default: 0 },
  failedAttemptIds: { type: [String], default: [] },
  completedSessionIds: { type: [String], default: [] },
  completedInteractionIds: { type: [String], default: [] },
  adaptiveSignals: {
    type: new Schema({
      struggledWords: { type: [String], default: [] },
      grammarIssues: { type: Number, default: 0 },
      totalHintsUsed: { type: Number, default: 0 },
    }, { _id: false }),
    default: undefined,
  },
  lastRubric: {
    type: new Schema({
      vocabulary: Number,
      grammar: Number,
      fluency: { type: Number, default: null },
      pronunciation: { type: Number, default: null },
      pronunciationStatus: { type: String, default: 'unverified' },
      decisionSource: String,
      recordedAt: Date,
    }, { _id: false }),
    default: undefined,
  },
}, { _id: false })

const progressSchema = new Schema<IProgress>(
  {
    studentId: { type: Schema.Types.ObjectId, ref: 'Student', required: true, index: true },
    classId: { type: Schema.Types.ObjectId, ref: 'CurriculumClass', required: true },
    curriculumVersion: { type: String, required: true, default: 'legacy' },
    levels: [levelProgressSchema],
    class1Volumes: { type: [class1VolumeProgressSchema], default: [] },
    marketPractice: { type: likesCheckpoint, default: undefined },
    marketReview: { type: likesCheckpoint, default: undefined },
    directionsPractice: { type: likesCheckpoint, default: undefined },
    directionsReview: { type: likesCheckpoint, default: undefined },
    retellingPractice: { type: likesCheckpoint, default: undefined },
    retellingReview: { type: likesCheckpoint, default: undefined },
    likesPractice: { type: likesCheckpoint, default: undefined },
    likesReview: { type: likesCheckpoint, default: undefined },
    describingPeoplePractice: { type: describingPeopleCheckpoint, default: undefined },
    describingPeopleReview: { type: describingPeopleCheckpoint, default: undefined },
    healthDoctorPractice: { type: healthDoctorCheckpoint, default: undefined },
    healthDoctorReview: { type: healthDoctorCheckpoint, default: undefined },
    shoppingBargainingPractice: { type: shoppingBargainingCheckpoint, default: undefined },
    shoppingBargainingReview: { type: shoppingBargainingCheckpoint, default: undefined },
    homePractice: { type: classTwoCheckpoint, default: undefined },
    toysPractice: { type: classTwoCheckpoint, default: undefined },
    greetingsReview: { type: new Schema({ started: Date, watched: Boolean, cursor: Number, failedAttemptIds: [String], skippedSessionIds: [String] }, { _id: false }), default: undefined },
    homeReplay: { type: classTwoCheckpoint, default: undefined },
    toysReplay: { type: classTwoCheckpoint, default: undefined },
    greetingsReplay: { type: new Schema({ started: Date, watched: Boolean, cursor: Number, attempt: String, failedAttemptIds: [String], skippedSessionIds: [String] }, { _id: false }), default: undefined },
    spokenV2HelloPractice: { type: new Schema({ practisedSessionIds: { type: [String], default: [] } }, { _id: false }), default: undefined },
    xp: { type: Number, default: 0 },
    stars: { type: Number, default: 0 },
    streak: { type: Number, default: 0 },
    lastActivityAt: { type: Date },
  },
  { timestamps: true },
)

progressSchema.index({ studentId: 1, classId: 1 }, { unique: true })
progressSchema.index({ studentId: 1, 'levels.levelId': 1 })
/** School/teacher reporting: filter verified completions and open levels without full document scans. */
progressSchema.index({ 'levels.levelId': 1, 'levels.status': 1 })
progressSchema.index({ 'levels.status': 1, 'levels.completedAt': 1 })
progressSchema.index({ studentId: 1, 'levels.status': 1 })

export const Progress = model<IProgress>('Progress', progressSchema)
