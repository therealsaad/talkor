import { Types } from 'mongoose'
import { AcademicIntervention } from '../models/AcademicIntervention'
import { Activity } from '../models/Activity'
import { ActivityAttempt } from '../models/ActivityAttempt'
import { Assignment } from '../models/Assignment'
import { Assessment } from '../models/Assessment'
import { CurriculumClass } from '../models/CurriculumClass'
import { KGAlphabetAttempt } from '../models/KGAlphabetAttempt'
import { KGContinuationAttempt } from '../models/KGContinuationAttempt'
import { KGLevel2Attempt } from '../models/KGLevel2Attempt'
import { Lesson } from '../models/Lesson'
import { Level } from '../models/Level'
import { MistakeRecord } from '../models/MistakeRecord'
import {
  LearningMetric,
  LearningPlanStatus,
  LearningSkill,
  PersonalizedLearningPlan,
} from '../models/PersonalizedLearningPlan'
import { Progress } from '../models/Progress'
import { Student } from '../models/Student'
import { ApiError } from '../utils/ApiError'
import { TeacherEvaluationService } from './teacher-evaluation.service'
import { csvRow } from './report-csv.service'

type Auth = { schoolId: string; id: string }
type DateRange = { from?: Date; to?: Date }
type Query = Record<string, unknown>

const PLAN_STATUSES: LearningPlanStatus[] = ['draft', 'active', 'under_review', 'completed', 'cancelled', 'archived']
const GOAL_STATUSES = ['not_started', 'in_progress', 'achieved', 'needs_review', 'cancelled'] as const
const SKILLS: LearningSkill[] = [
  'alphabet_recognition', 'vocabulary', 'reading', 'writing', 'listening', 'speaking',
  'pronunciation', 'grammar', 'assessment_performance', 'assignment_performance',
  'curriculum_progress', 'other',
]
const METRICS: LearningMetric[] = [
  'activity_accuracy', 'activity_count', 'alphabet_accuracy', 'completed_levels',
  'assessment_percentage', 'assignment_percentage', 'teacher_review',
]
const GENERIC_SKILLS = new Set(['vocabulary', 'reading', 'writing', 'listening', 'speaking', 'pronunciation', 'grammar'])
const ACTIVITY_SKILLS: Record<string, string> = {
  READING: 'reading',
  SPELLING: 'writing',
  LISTENING: 'listening',
  LISTEN_MODEL: 'listening',
  LISTEN_AND_REPEAT: 'speaking',
  REPEAT_SENTENCE: 'pronunciation',
  PRONUNCIATION: 'pronunciation',
  SPEAKING: 'speaking',
  CONVERSATION: 'speaking',
  SPEAK_PROMPT: 'speaking',
  OPEN_CONVERSATION: 'speaking',
  FOLLOW_UP_CONVERSATION: 'speaking',
  ROLEPLAY: 'speaking',
  INTERVIEW: 'speaking',
  PRESENTATION: 'speaking',
  DESCRIBE_IMAGE: 'speaking',
  FINAL_CONVERSATION: 'speaking',
  WORD_RECOGNITION: 'vocabulary',
  MCQ: 'vocabulary',
  SENTENCE_BUILDER: 'grammar',
  MATCHING: 'vocabulary',
  PICTURE_CHOICE: 'vocabulary',
}

function oid(value: string) {
  if (!Types.ObjectId.isValid(value)) throw ApiError.badRequest('Invalid identifier')
  return new Types.ObjectId(value)
}

function requiredText(value: unknown, name: string, maxLength: number, minLength = 3) {
  if (typeof value !== 'string' || value.trim().length < minLength || value.trim().length > maxLength) {
    throw ApiError.badRequest(`${name} must be ${minLength}–${maxLength} characters`)
  }
  return value.trim()
}

function optionalText(value: unknown, name: string, maxLength: number) {
  if (value === undefined || value === null || value === '') return undefined
  if (typeof value !== 'string' || value.length > maxLength) throw ApiError.badRequest(`${name} must be ${maxLength} characters or fewer`)
  return value.trim() || undefined
}

function dateValue(value: unknown, name: string) {
  const parsed = new Date(String(value))
  if (!Number.isFinite(parsed.getTime())) throw ApiError.badRequest(`Invalid ${name}`)
  return parsed
}

function dateRange(query: Query): DateRange {
  const range: DateRange = {}
  if (query.from !== undefined) range.from = dateValue(query.from, 'from date')
  if (query.to !== undefined) range.to = dateValue(query.to, 'to date')
  if (range.from && range.to && range.from > range.to) throw ApiError.badRequest('The from date must not be after the to date')
  return range
}

function dateFilter(range: DateRange, field = 'createdAt') {
  if (!range.from && !range.to) return {}
  return { [field]: { ...(range.from ? { $gte: range.from } : {}), ...(range.to ? { $lte: range.to } : {}) } }
}

function pagination(query: Query) {
  const page = query.page === undefined ? 1 : Number(query.page)
  const limit = query.limit === undefined ? 25 : Number(query.limit)
  if (!Number.isSafeInteger(page) || page < 1 || page > 100000) throw ApiError.badRequest('Page must be a positive safe integer')
  if (!Number.isSafeInteger(limit) || limit < 1 || limit > 100) throw ApiError.badRequest('Limit must be between 1 and 100')
  return { page, limit, skip: (page - 1) * limit }
}

function idList(value: unknown, name: string, max = 10) {
  if (value === undefined) return [] as string[]
  if (!Array.isArray(value) || value.length > max || value.some((entry) => typeof entry !== 'string' || !Types.ObjectId.isValid(entry))) {
    throw ApiError.badRequest(`${name} must contain at most ${max} valid identifiers`)
  }
  if (new Set(value).size !== value.length) throw ApiError.badRequest(`${name} must not contain duplicates`)
  return value as string[]
}

async function authorizedStudents(auth: Auth) {
  const options = await TeacherEvaluationService.assignmentOptions(auth)
  const ids = options.students.map((student) => oid(student.value))
  if (!ids.length) return []
  return Student.find({ _id: { $in: ids }, schoolId: oid(auth.schoolId), status: 'active' })
    .select('_id fullName grade className rollNumber')
    .lean()
}

async function authorizedStudent(auth: Auth, studentId: string) {
  const student = (await authorizedStudents(auth)).find((candidate) => candidate._id.equals(studentId))
  if (!student) throw ApiError.forbidden('Student is outside your authorized classrooms')
  return student
}

function parseProfileDateRange(query: Query) {
  const range = dateRange(query)
  if (range.from && range.to && range.to.getTime() - range.from.getTime() > 366 * 86400000) {
    throw ApiError.badRequest('Evidence date ranges cannot exceed one year')
  }
  return range
}

async function publishedActivities(grade: number) {
  const curriculumClass = await CurriculumClass.findOne({ grade, status: 'active' }).select('_id').lean()
  if (!curriculumClass) return []
  const levels = await Level.find({ classId: curriculumClass._id, status: 'active', availability: 'PUBLISHED' })
    .select('_id number title').sort({ order: 1 }).lean()
  if (!levels.length) return []
  const lessons = await Lesson.find({ levelId: { $in: levels.map((level) => level._id) }, status: 'active' })
    .select('_id levelId title').sort({ order: 1 }).lean()
  if (!lessons.length) return []
  const activities = await Activity.find({ lessonId: { $in: lessons.map((lesson) => lesson._id) }, status: 'active' })
    .select('_id lessonId title type activityKey').sort({ order: 1 }).limit(200).lean()
  const levelById = new Map(levels.map((level) => [level._id.toString(), level]))
  const lessonById = new Map(lessons.map((lesson) => [lesson._id.toString(), lesson]))
  return activities.map((activity) => {
    const lesson = lessonById.get(activity.lessonId.toString())
    const level = lesson ? levelById.get(lesson.levelId.toString()) : undefined
    return {
      id: activity._id.toString(),
      title: activity.title,
      type: activity.type,
      skill: ACTIVITY_SKILLS[activity.type] || null,
      activityKey: activity.activityKey || null,
      lessonId: activity.lessonId.toString(),
      lessonTitle: lesson?.title || 'Published lesson',
      levelId: level?._id.toString() || null,
      levelTitle: level?.title || null,
      levelNumber: level?.number ?? null,
      grade,
      publicationStatus: 'published',
    }
  })
}

function accuracyFromOutcomes(rows: Array<{ _id: string; count: number }>) {
  const correct = rows.find((row) => row._id === 'correct')?.count || 0
  const incorrect = rows.find((row) => row._id === 'incorrect')?.count || 0
  const observations = rows.reduce((sum, row) => sum + row.count, 0)
  const scored = correct + incorrect
  return { accuracy: scored ? Math.round(correct / scored * 1000) / 10 : null, observations, correct, incorrect, uncertain: observations - scored }
}

function summarizeSkillGroups(
  groups: Array<{ _id: string; observations: number; averageAccuracy: number; lastRecordedAt?: Date }>,
  activityTypeById: Map<string, string>,
) {
  const bySkill = new Map<string, { observations: number; total: number; lastRecordedAt?: Date }>()
  for (const group of groups) {
    const skill = ACTIVITY_SKILLS[activityTypeById.get(String(group._id)) || '']
    if (!skill) continue
    const current = bySkill.get(skill) || { observations: 0, total: 0, lastRecordedAt: undefined }
    current.observations += group.observations
    current.total += group.averageAccuracy * group.observations
    if (group.lastRecordedAt && (!current.lastRecordedAt || group.lastRecordedAt > current.lastRecordedAt)) current.lastRecordedAt = group.lastRecordedAt
    bySkill.set(skill, current)
  }
  return [...bySkill.entries()].map(([skill, value]) => ({
    skill,
    observations: value.observations,
    averageAccuracy: value.observations ? Math.round(value.total / value.observations * 10) / 10 : null,
    lastRecordedAt: value.lastRecordedAt || null,
    source: 'ActivityAttempt',
  }))
}

async function studentProfile(auth: Auth, studentId: string, query: Query = {}) {
  const student = await authorizedStudent(auth, studentId)
  const range = parseProfileDateRange(query)
  const match = { studentId: student._id, ...dateFilter(range) }
  const [attemptGroups, recentAttempts, assessmentRows, mistakes, progressRows, curriculumClass, activityChoices] = await Promise.all([
    ActivityAttempt.aggregate([
      { $match: match },
      { $group: { _id: '$activityId', observations: { $sum: 1 }, averageAccuracy: { $avg: '$score' }, lastRecordedAt: { $max: '$submittedAt' } } },
    ]),
    ActivityAttempt.find(match).select('_id activityId score correct submittedAt createdAt').sort({ submittedAt: -1 }).limit(20).lean(),
    Assessment.find({
      schoolId: oid(auth.schoolId),
      teacherId: oid(auth.id),
      eligibleStudentIds: student._id,
      ...dateFilter(range, 'scheduledAt'),
    }).select('title scheduledAt maximumMarks results').sort({ scheduledAt: -1 }).limit(100).lean(),
    MistakeRecord.find({ studentId: student._id, resolved: false, ...dateFilter(range, 'lastOccurredAt') })
      .select('skill attemptCount lastOccurredAt').sort({ lastOccurredAt: -1 }).limit(25).lean(),
    Progress.find({ studentId: student._id }).select('classId levels').lean(),
    CurriculumClass.findOne({ grade: student.grade, status: 'active' }).select('_id').lean(),
    publishedActivities(student.grade),
  ])
  const activityIds = [...new Set(attemptGroups.map((row) => String(row._id)))]
  const activityRows = activityIds.length
    ? await Activity.find({ _id: { $in: activityIds.map(oid) } }).select('type title').lean()
    : []
  const activityTypeById = new Map(activityRows.map((activity) => [activity._id.toString(), activity.type]))
  const activityTitleById = new Map(activityRows.map((activity) => [activity._id.toString(), activity.title]))
  const genericSkills = summarizeSkillGroups(attemptGroups, activityTypeById)
  const levelIds = [...new Set(progressRows.flatMap((progress) => progress.levels.map((level) => level.levelId.toString())))]
  const levels = levelIds.length
    ? await Level.find({ _id: { $in: levelIds } }).select('title number classId availability status').lean()
    : []
  const levelById = new Map(levels.map((level) => [level._id.toString(), level]))
  const currentProgress = curriculumClass
    ? progressRows.find((progress) => progress.classId.equals(curriculumClass._id))
    : undefined
  const progressLevels = (currentProgress?.levels || []).map((item) => ({
    levelId: item.levelId.toString(),
    title: levelById.get(item.levelId.toString())?.title || 'Curriculum level',
    number: levelById.get(item.levelId.toString())?.number ?? null,
    status: item.status,
    completedAt: item.completedAt || null,
    accuracy: item.accuracy ?? null,
  }))
  const completedLevels = progressLevels.filter((level) => level.status === 'completed').length
  const levelInProgress = progressLevels.find((level) => level.status === 'in-progress' || level.status === 'unlocked')

  const assignments = await Assignment.find({
    schoolId: oid(auth.schoolId),
    teacherId: oid(auth.id),
    eligibleStudentIds: student._id,
    ...dateFilter(range, 'assignedAt'),
  }).select('title status maxMarks dueAt submissions').sort({ assignedAt: -1 }).limit(100).lean()
  const assignmentScores: number[] = []
  let reviewedAssignments = 0
  for (const assignment of assignments) {
    const submission = assignment.submissions.find((item) => item.studentId.equals(student._id))
    if (submission?.status === 'reviewed' && typeof submission.score === 'number' && typeof assignment.maxMarks === 'number' && assignment.maxMarks > 0) {
      assignmentScores.push(submission.score / assignment.maxMarks * 100)
      reviewedAssignments++
    }
  }
  const gradedAssessments = assessmentRows.flatMap((assessment) => {
    const result = assessment.results.find((item) => item.studentId.equals(student._id))
    return result?.status === 'graded' && typeof result.score === 'number' && assessment.maximumMarks > 0
      ? [{ assessment, result, score: result.score / assessment.maximumMarks * 100 }]
      : []
  })
  const assessmentScores = gradedAssessments.map((item) => item.score)
  const assessmentAverage = assessmentScores.length
    ? Math.round(assessmentScores.reduce((sum: number, score: number) => sum + score, 0) / assessmentScores.length * 10) / 10
    : null
  const assignmentAverage = assignmentScores.length
    ? Math.round(assignmentScores.reduce((sum, score) => sum + score, 0) / assignmentScores.length * 10) / 10
    : null

  const specializedEvidence: Array<Record<string, unknown>> = []
  if (student.grade === 0) {
    const dateMatch = dateFilter(range, 'createdAt')
    const [alphabetRows, level2Rows, continuationRows] = await Promise.all([
      KGAlphabetAttempt.aggregate([
        { $match: { schoolId: oid(auth.schoolId), studentId: student._id, ...dateMatch } },
        { $group: { _id: '$outcome', count: { $sum: 1 }, lastRecordedAt: { $max: '$createdAt' } } },
      ]),
      KGLevel2Attempt.aggregate([
        { $match: { schoolId: oid(auth.schoolId), studentId: student._id, ...dateMatch } },
        { $group: { _id: '$outcome', count: { $sum: 1 }, lastRecordedAt: { $max: '$createdAt' } } },
      ]),
      KGContinuationAttempt.aggregate([
        { $match: { schoolId: oid(auth.schoolId), studentId: student._id, ...dateMatch } },
        { $group: { _id: '$outcome', count: { $sum: 1 }, lastRecordedAt: { $max: '$createdAt' } } },
      ]),
    ])
    for (const [source, rows] of [
      ['KGAlphabetAttempt', alphabetRows],
      ['KGLevel2Attempt', level2Rows],
      ['KGContinuationAttempt', continuationRows],
    ] as const) {
      const summary = accuracyFromOutcomes(rows)
      if (summary.observations) {
        specializedEvidence.push({
          skill: 'alphabet_recognition',
          source,
          observations: summary.observations,
          scoredObservations: summary.correct + summary.incorrect,
          averageAccuracy: summary.accuracy,
          correct: summary.correct,
          incorrect: summary.incorrect,
          uncertain: summary.uncertain,
          lastRecordedAt: rows.reduce<Date | null>((latest, row) =>
            row.lastRecordedAt && (!latest || row.lastRecordedAt > latest) ? row.lastRecordedAt : latest, null),
        })
      }
    }
  }

  const lastGenericActivity = genericSkills.reduce<Date | null>((latest, skill) => {
    const date = skill.lastRecordedAt ? new Date(skill.lastRecordedAt) : null
    return date && (!latest || date > latest) ? date : latest
  }, null)
  const recentActivity = recentAttempts.map((attempt) => ({
    id: attempt._id.toString(),
    activity: activityTitleById.get(attempt.activityId.toString()) || 'Recorded curriculum activity',
    type: activityTypeById.get(attempt.activityId.toString()) || 'Unknown',
    score: attempt.score,
    correct: attempt.correct,
    recordedAt: attempt.submittedAt || attempt.createdAt,
  }))

  const profile = {
    student: {
      id: student._id.toString(),
      name: student.fullName,
      grade: student.grade,
      className: student.className || null,
    },
    currentLevel: levelInProgress || null,
    dateRange: { from: range.from || null, to: range.to || null },
    evidence: {
      genericSkills,
      specialized: specializedEvidence,
      completedLevels: { value: completedLevels, observations: progressLevels.length, source: 'Progress (current grade)', levels: progressLevels },
      assessmentPerformance: { value: assessmentAverage, observations: assessmentScores.length, source: 'Teacher-created graded assessments, normalized by maximum marks' },
      assignmentPerformance: { value: assignmentAverage, observations: assignmentScores.length, source: 'Teacher-created reviewed assignments with maximum marks' },
      difficulties: mistakes.map((item) => ({ skill: item.skill, occurrences: item.attemptCount, lastRecordedAt: item.lastOccurredAt })),
      recentActivity,
      lastRecordedActivityAt: lastGenericActivity,
    },
    evaluationRecords: {
      assignments: assignments.map((assignment) => {
        const submission = assignment.submissions.find((item) => item.studentId.equals(student._id))
        return { id: assignment._id.toString(), title: assignment.title, status: submission?.status || 'pending', score: submission?.status === 'reviewed' ? submission.score ?? null : null }
      }),
      assessments: assessmentRows.map((assessment) => {
        const result = assessment.results.find((item) => item.studentId.equals(student._id))
        return {
          id: assessment._id.toString(),
          title: assessment.title,
          status: result?.status || 'not_attempted',
          score: result?.status === 'graded' ? result.score ?? null : null,
          maximumMarks: result?.status === 'graded' ? assessment.maximumMarks : null,
        }
      }),
    },
    publishedActivities: activityChoices,
    interventions: await AcademicIntervention.find({
      schoolId: oid(auth.schoolId), teacherId: oid(auth.id), studentId: student._id,
    }).select('_id concern recommendedPractice reviewAt status').sort({ reviewAt: 1 }).limit(50).lean().then((rows) =>
      rows.map((row) => ({ id: row._id.toString(), concern: row.concern, recommendedPractice: row.recommendedPractice, reviewAt: row.reviewAt, status: row.status })),
    ),
    integrations: {
      resources: { available: false, message: 'No Teaching Resource Library model or authorized resource-reference API is available in this repository. Private URLs are not accepted.' },
      attendance: { available: false, message: 'No authorized attendance-summary service is registered. Attendance is not used as learning evidence or mastery.' },
      ai: { enabled: false, mode: 'deterministic', message: 'Recommendations use recorded evidence rules; no student-identifying information is sent to an AI provider.' },
    },
    evidenceDefinitions: {
      generic: 'ActivityAttempt records are grouped by their stored Activity type. Class 1 activity uses this generic curriculum evidence.',
      specialized: 'KGAlphabetAttempt, KGLevel2Attempt, and KGContinuationAttempt remain separate evidence streams and are never combined with generic attempts or with one another.',
      progress: 'Completed levels come from Progress records for the student’s current published curriculum grade.',
      assessments: 'Only teacher-created results marked graded with a positive maximum-mark denominator are included; ungraded results are not treated as zero.',
      assignments: 'Only reviewed submissions with a positive maximum-mark denominator are included.',
      limitations: 'Unavailable values are null and observations are reported per evidence source; learning time, attendance, and unsupported skills are not inferred.',
    },
  }
  return profile
}

function metricSnapshot(profile: Awaited<ReturnType<typeof studentProfile>>, skill: LearningSkill, metric: LearningMetric) {
  if (metric === 'activity_accuracy' || metric === 'activity_count') {
    if (!GENERIC_SKILLS.has(skill)) throw ApiError.badRequest('This metric requires a generic curriculum skill')
    const evidence = profile.evidence.genericSkills.find((item) => item.skill === skill)
    if (!evidence) return { value: undefined, observations: 0, source: 'ActivityAttempt' }
    return {
      value: metric === 'activity_count' ? evidence.observations : evidence.averageAccuracy ?? undefined,
      observations: evidence.observations,
      source: 'ActivityAttempt',
      lastRecordedAt: evidence.lastRecordedAt ? new Date(evidence.lastRecordedAt) : undefined,
    }
  }
  if (metric === 'alphabet_accuracy') {
    if (skill !== 'alphabet_recognition' || profile.student.grade !== 0) {
      throw ApiError.badRequest('Alphabet accuracy is available only for KG students')
    }
    const evidence = profile.evidence.specialized.find((item) => item.source === 'KGAlphabetAttempt')
    return {
      value: typeof evidence?.averageAccuracy === 'number' ? evidence.averageAccuracy : undefined,
      observations: typeof evidence?.scoredObservations === 'number' ? evidence.scoredObservations : 0,
      source: 'KGAlphabetAttempt (correct/incorrect outcomes only)',
      lastRecordedAt: evidence?.lastRecordedAt ? new Date(String(evidence.lastRecordedAt)) : undefined,
    }
  }
  if (metric === 'completed_levels') {
    if (skill !== 'curriculum_progress') throw ApiError.badRequest('Completed-level goals must use the curriculum progress skill')
    return {
      value: profile.evidence.completedLevels.value,
      observations: profile.evidence.completedLevels.observations,
      source: 'Progress (current grade)',
    }
  }
  if (metric === 'assessment_percentage') {
    if (skill !== 'assessment_performance') throw ApiError.badRequest('Assessment percentage goals must use the assessment performance skill')
    return {
      value: profile.evidence.assessmentPerformance.value ?? undefined,
      observations: profile.evidence.assessmentPerformance.observations,
      source: profile.evidence.assessmentPerformance.source,
    }
  }
  if (metric === 'assignment_percentage') {
    if (skill !== 'assignment_performance') throw ApiError.badRequest('Assignment percentage goals must use the assignment performance skill')
    return {
      value: profile.evidence.assignmentPerformance.value ?? undefined,
      observations: profile.evidence.assignmentPerformance.observations,
      source: profile.evidence.assignmentPerformance.source,
    }
  }
  return { value: undefined, observations: 0, source: 'Teacher review (qualitative; no numeric progress inferred)' }
}

function progressPercent(baseline: number | undefined, target: number | undefined, current: number | undefined) {
  if (baseline === undefined || target === undefined || current === undefined || target <= baseline) return undefined
  return Math.min(100, Math.max(0, Math.round((current - baseline) / (target - baseline) * 100)))
}

function validateTarget(metric: LearningMetric, baseline: number | undefined, rawTarget: unknown) {
  if (metric === 'teacher_review') {
    if (rawTarget !== undefined && rawTarget !== null && rawTarget !== '') throw ApiError.badRequest('Qualitative goals cannot have a numeric target')
    return undefined
  }
  const value = Number(rawTarget)
  const percentage = ['activity_accuracy', 'alphabet_accuracy', 'assessment_percentage', 'assignment_percentage'].includes(metric)
  if (!Number.isFinite(value) || value <= 0 || (percentage && value > 100) || (!percentage && !Number.isInteger(value))) {
    throw ApiError.badRequest(percentage ? 'Target must be a percentage from 0 to 100' : 'Target must be a non-negative whole number')
  }
  if (baseline !== undefined && value <= baseline) throw ApiError.badRequest('The target must be greater than the recorded baseline')
  return value
}

function normalizeGoalInput(raw: unknown, profile: Awaited<ReturnType<typeof studentProfile>>) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw ApiError.badRequest('Invalid learning goal')
  const input = raw as Query
  if (typeof input.skill !== 'string' || !SKILLS.includes(input.skill as LearningSkill)) throw ApiError.badRequest('Unsupported learning skill')
  if (typeof input.metric !== 'string' || !METRICS.includes(input.metric as LearningMetric)) throw ApiError.badRequest('Unsupported goal measurement')
  const skill = input.skill as LearningSkill
  const metric = input.metric as LearningMetric
  if (metric === 'activity_accuracy' || metric === 'activity_count') {
    if (!GENERIC_SKILLS.has(skill)) throw ApiError.badRequest('Select a supported generic curriculum skill for this measurement')
  }
  if (metric === 'alphabet_accuracy' && (skill !== 'alphabet_recognition' || profile.student.grade !== 0)) {
    throw ApiError.badRequest('Alphabet accuracy is available only for KG students')
  }
  if (metric === 'completed_levels' && skill !== 'curriculum_progress') throw ApiError.badRequest('Completed-level goals must use the curriculum progress skill')
  if (metric === 'assessment_percentage' && skill !== 'assessment_performance') throw ApiError.badRequest('Assessment goals must use assessment performance')
  if (metric === 'assignment_percentage' && skill !== 'assignment_performance') throw ApiError.badRequest('Assignment goals must use assignment performance')
  const baseline = metricSnapshot(profile, skill, metric)
  const targetValue = validateTarget(metric, baseline.value, input.targetValue)
  const activityIds = idList(input.activityIds, 'Goal activities', 8)
  const approvedIds = new Set(profile.publishedActivities.map((activity) => activity.id))
  if (activityIds.some((activityId) => !approvedIds.has(activityId))) {
    throw ApiError.forbidden('Only activities from the student’s published curriculum may be linked')
  }
  return {
    goalId: new Types.ObjectId().toString(),
    skill,
    description: requiredText(input.description, 'Goal description', 500),
    metric,
    successCriteria: requiredText(input.successCriteria, 'Success criteria', 500),
    targetValue,
    baseline: {
      value: baseline.value,
      observations: baseline.observations,
      source: baseline.source,
      lastRecordedAt: baseline.lastRecordedAt,
      recordedAt: new Date(),
    },
    status: 'not_started' as const,
    activityIds: activityIds.map(oid),
    assignmentIds: [],
    reviewHistory: [],
  }
}

function requirePlanDates(body: Query, current?: { startAt: Date; reviewAt: Date; targetAt: Date }) {
  const startAt = body.startAt === undefined && current ? current.startAt : dateValue(body.startAt, 'start date')
  const reviewAt = body.reviewAt === undefined && current ? current.reviewAt : dateValue(body.reviewAt, 'review date')
  const targetAt = body.targetAt === undefined && current ? current.targetAt : dateValue(body.targetAt, 'target completion date')
  if (startAt > targetAt || reviewAt < startAt || reviewAt > targetAt) {
    throw ApiError.badRequest('Dates must follow start date ≤ review date ≤ target date')
  }
  return { startAt, reviewAt, targetAt }
}

async function findOwnedPlan(auth: Auth, id: string) {
  if (!Types.ObjectId.isValid(id)) throw ApiError.badRequest('Invalid plan identifier')
  const plan = await PersonalizedLearningPlan.findOne({
    _id: oid(id), schoolId: oid(auth.schoolId), teacherId: oid(auth.id),
  })
  if (!plan) throw ApiError.notFound('Learning plan not found')
  const student = await authorizedStudent(auth, plan.studentId.toString())
  return { plan, student }
}

async function savePlan(plan: InstanceType<typeof PersonalizedLearningPlan>) {
  try {
    await plan.save()
  } catch (error) {
    if (error instanceof Error && error.name === 'VersionError') {
      throw ApiError.conflict('This learning plan changed in another request. Reload it and try again.')
    }
    throw error
  }
}

function planRow(plan: any, student: any) {
  return {
    id: plan._id.toString(),
    student: { id: student._id.toString(), name: student.fullName, grade: student.grade, className: student.className || null },
    title: plan.title,
    learningObjective: plan.learningObjective,
    status: plan.status,
    startAt: plan.startAt,
    reviewAt: plan.reviewAt,
    targetAt: plan.targetAt,
    goals: plan.goals.map((goal: any) => ({
      goalId: goal.goalId,
      skill: goal.skill,
      description: goal.description,
      status: goal.status,
      progressPercent: goal.reviewHistory?.length ? goal.reviewHistory[goal.reviewHistory.length - 1].progressPercent ?? null : null,
      lastReviewedAt: goal.reviewHistory?.length ? goal.reviewHistory[goal.reviewHistory.length - 1].reviewedAt : null,
    })),
    linkedInterventionId: plan.linkedInterventionId?.toString() || null,
    updatedAt: plan.updatedAt,
  }
}

function queryFilters(query: Query, students: Array<{ _id: Types.ObjectId }>, auth: Auth) {
  const filter: Record<string, any> = {
    schoolId: oid(auth.schoolId),
    teacherId: oid(auth.id),
    studentId: { $in: students.map((student) => student._id) },
  }
  if (query.status !== undefined) {
    if (typeof query.status !== 'string') throw ApiError.badRequest('Invalid plan status')
    const statuses = query.status.split(',').map((value) => value.trim())
    if (!statuses.length || statuses.some((value) => !PLAN_STATUSES.includes(value as LearningPlanStatus))) throw ApiError.badRequest('Invalid plan status')
    filter.status = statuses.length === 1 ? statuses[0] : { $in: [...new Set(statuses)] }
  }
  if (query.grade !== undefined) {
    const grade = Number(query.grade)
    if (!Number.isInteger(grade) || grade < 0 || grade > 10) throw ApiError.badRequest('Grade must be between 0 and 10')
    filter.grade = grade
  }
  for (const key of ['className', 'search']) {
    if (query[key] !== undefined && (typeof query[key] !== 'string' || query[key].length > (key === 'className' ? 100 : 200))) {
      throw ApiError.badRequest(`Invalid ${key} filter`)
    }
  }
  if (query.className) filter.className = query.className
  if (query.studentId) {
    if (typeof query.studentId !== 'string' || !Types.ObjectId.isValid(query.studentId)) throw ApiError.badRequest('Invalid student identifier')
    if (!students.some((student) => student._id.equals(query.studentId as string))) throw ApiError.forbidden('Student is outside your authorized classrooms')
    filter.studentId = oid(query.studentId)
  }
  if (query.skill !== undefined) {
    if (typeof query.skill !== 'string' || !SKILLS.includes(query.skill as LearningSkill)) throw ApiError.badRequest('Invalid skill filter')
    filter['goals.skill'] = query.skill
  }
  if (query.search) {
    const safeSearch = String(query.search).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    filter.$or = [
      { title: { $regex: safeSearch, $options: 'i' } },
      { learningObjective: { $regex: safeSearch, $options: 'i' } },
    ]
  }
  const range = dateRange(query)
  if (range.from || range.to) filter.startAt = { ...(range.from ? { $gte: range.from } : {}), ...(range.to ? { $lte: range.to } : {}) }
  const reviewRange: DateRange = {}
  if (query.reviewFrom !== undefined) reviewRange.from = dateValue(query.reviewFrom, 'review from date')
  if (query.reviewTo !== undefined) reviewRange.to = dateValue(query.reviewTo, 'review to date')
  if (reviewRange.from && reviewRange.to && reviewRange.from > reviewRange.to) throw ApiError.badRequest('Review date range is invalid')
  if (reviewRange.from || reviewRange.to) filter.reviewAt = {
    ...(reviewRange.from ? { $gte: reviewRange.from } : {}),
    ...(reviewRange.to ? { $lte: reviewRange.to } : {}),
  }
  return filter
}

export const PersonalizedLearningPlanService = {
  async options(auth: Auth) {
    const students = await authorizedStudents(auth)
    const grades = [...new Set(students.map((student) => student.grade))].sort((a, b) => a - b)
    const classrooms = [...new Set(students.map((student) => student.className).filter((name): name is string => Boolean(name)))].sort()
    return {
      grades: grades.map((grade) => ({ value: grade, label: grade === 0 ? 'KG' : `Grade ${grade}` })),
      classrooms,
      students: students.map((student) => ({
        id: student._id.toString(),
        name: student.fullName,
        grade: student.grade,
        className: student.className || null,
      })),
      integrations: {
        resourcesAvailable: false,
        attendanceAvailable: false,
        aiMode: 'deterministic',
      },
    }
  },

  async summary(auth: Auth) {
    const students = await authorizedStudents(auth)
    const base = { schoolId: oid(auth.schoolId), teacherId: oid(auth.id), studentId: { $in: students.map((student) => student._id) } }
    const now = new Date()
    const soon = new Date(now.getTime() + 30 * 86400000)
    const [activeLearningPlans, supportedIds, goals, upcomingReviews, requiringReview] = await Promise.all([
      PersonalizedLearningPlan.countDocuments({ ...base, status: 'active' }),
      PersonalizedLearningPlan.distinct('studentId', { ...base, status: { $in: ['active', 'under_review'] } }),
      PersonalizedLearningPlan.aggregate([
        { $match: base },
        { $unwind: '$goals' },
        { $group: { _id: '$goals.status', count: { $sum: 1 } } },
      ]),
      PersonalizedLearningPlan.countDocuments({ ...base, status: { $in: ['active', 'under_review'] }, reviewAt: { $gte: now, $lte: soon } }),
      PersonalizedLearningPlan.countDocuments({
        ...base,
        $or: [{ status: 'under_review' }, { status: 'active', reviewAt: { $lte: now } }],
      }),
    ])
    return {
      activeLearningPlans,
      studentsReceivingSupport: supportedIds.length,
      goalsAchieved: goals.find((item) => item._id === 'achieved')?.count || 0,
      upcomingReviews,
      plansRequiringReview: requiringReview,
      definitions: {
        activeLearningPlans: 'Plans in active status for students in this teacher’s currently authorized classrooms.',
        studentsReceivingSupport: 'Distinct authorized students with an active or under-review plan.',
        goalsAchieved: 'Teacher-confirmed achieved goals recorded in plan history; deadlines alone never achieve a goal.',
        upcomingReviews: 'Active or under-review plans with review dates in the next 30 days.',
        plansRequiringReview: 'Under-review plans or active plans whose review date has passed.',
        interventionLinkage: 'Plans are separate multi-goal records; linked AcademicIntervention records remain authoritative and are never duplicated.',
        authorization: 'All counts are limited to the authenticated teacher’s school and current assigned classrooms.',
      },
    }
  },

  async profile(auth: Auth, studentId: string, query: Query = {}) {
    const profile = await studentProfile(auth, studentId, query)
    const recommendations: Array<Record<string, unknown>> = []
    const activityForSkill = (skill: string) => profile.publishedActivities
      .filter((activity) => activity.skill === skill)
      .slice(0, 5)
      .map((activity) => ({ id: activity.id, title: activity.title, skill: activity.skill, levelTitle: activity.levelTitle, lessonTitle: activity.lessonTitle }))
    for (const evidence of profile.evidence.genericSkills) {
      if (evidence.observations < 2 || evidence.averageAccuracy === null || evidence.averageAccuracy >= 75) continue
      const activities = activityForSkill(evidence.skill)
      recommendations.push({
        id: `generic-${evidence.skill}`,
        skill: evidence.skill,
        learningObjective: `Build confidence in ${evidence.skill} through published curriculum practice`,
        evidence: { source: evidence.source, observations: evidence.observations, value: evidence.averageAccuracy, lastRecordedAt: evidence.lastRecordedAt },
        reason: 'Recorded activity accuracy is below the review threshold used by this deterministic rule.',
        suggestedPractice: activities.length ? 'Select an approved activity and review new recorded attempts at the next check-in.' : 'Review the published curriculum catalogue before assigning practice.',
        curriculumReferences: activities,
        limitations: 'This is a practice suggestion, not a prediction or diagnosis. It uses generic ActivityAttempt records only.',
        goalDraft: { skill: evidence.skill, metric: 'activity_accuracy', targetValue: Math.min(100, Math.max(Math.ceil(evidence.averageAccuracy + 10), 80)), activityIds: activities.map((activity) => activity.id) },
      })
    }
    for (const evidence of profile.evidence.specialized) {
      if (evidence.source !== 'KGAlphabetAttempt' || Number(evidence.scoredObservations) < 3 || typeof evidence.averageAccuracy !== 'number' || evidence.averageAccuracy >= 75) continue
      recommendations.push({
        id: 'kg-alphabet-recognition',
        skill: 'alphabet_recognition',
        learningObjective: 'Strengthen recognition of the letters recorded in KG practice',
        evidence: { source: evidence.source, observations: evidence.scoredObservations, value: evidence.averageAccuracy, lastRecordedAt: evidence.lastRecordedAt },
        reason: 'KG alphabet attempts contain enough correct/incorrect outcomes to suggest a review.',
        suggestedPractice: 'Choose approved published activities with the teacher; unclear or supported outcomes are not scored as incorrect.',
        curriculumReferences: [],
        limitations: 'This recommendation uses KGAlphabetAttempt only and is not combined with other KG attempt collections.',
        goalDraft: { skill: 'alphabet_recognition', metric: 'alphabet_accuracy', targetValue: Math.min(100, Math.max(Math.ceil(Number(evidence.averageAccuracy) + 10), 80)), activityIds: [] },
      })
    }
    const assessment = profile.evidence.assessmentPerformance
    if (assessment.observations > 0 && typeof assessment.value === 'number' && assessment.value < 70) {
      recommendations.push({
        id: 'assessment-performance',
        skill: 'assessment_performance',
        learningObjective: 'Review recently assessed material before the next assessment',
        evidence: { source: assessment.source, observations: assessment.observations, value: assessment.value },
        reason: 'Normalized results from graded assessments suggest a review may be useful.',
        suggestedPractice: 'Select a published activity related to the assessed topic and recheck with a teacher-approved assessment.',
        curriculumReferences: [],
        limitations: 'Assessment results are normalized by maximum marks; ungraded results are excluded.',
        goalDraft: { skill: 'assessment_performance', metric: 'assessment_percentage', targetValue: Math.min(100, Math.max(Math.ceil(assessment.value + 10), 75)), activityIds: [] },
      })
    }
    const assignment = profile.evidence.assignmentPerformance
    if (assignment.observations > 0 && typeof assignment.value === 'number' && assignment.value < 70) {
      recommendations.push({
        id: 'assignment-performance',
        skill: 'assignment_performance',
        learningObjective: 'Use feedback from reviewed assignments to plan a focused practice check-in',
        evidence: { source: assignment.source, observations: assignment.observations, value: assignment.value },
        reason: 'Normalized marks from reviewed assignments suggest a follow-up may be useful.',
        suggestedPractice: 'Link an existing teacher-approved assignment and review its feedback together.',
        curriculumReferences: [],
        limitations: 'Only reviewed assignments with configured maximum marks are included.',
        goalDraft: { skill: 'assignment_performance', metric: 'assignment_percentage', targetValue: Math.min(100, Math.max(Math.ceil(assignment.value + 10), 75)), activityIds: [] },
      })
    }
    if (!recommendations.length) {
      recommendations.push({
        id: 'more-evidence',
        skill: 'other',
        learningObjective: 'Gather more learning evidence before setting an additional practice target',
        evidence: { source: 'Available authorized records', observations: 0, value: null },
        reason: 'There is not enough comparable recorded evidence to make a targeted recommendation.',
        suggestedPractice: 'Review the learner’s published curriculum and existing teacher feedback; avoid inferring low performance from missing data.',
        curriculumReferences: [],
        limitations: 'No numeric score or prediction is generated when evidence is insufficient.',
        goalDraft: { skill: 'other', metric: 'teacher_review', activityIds: [] },
      })
    }
    return { ...profile, recommendations, recommendationMethod: 'Deterministic evidence-based rules; not AI predictions.' }
  },

  async list(auth: Auth, query: Query) {
    const students = await authorizedStudents(auth)
    const filter = queryFilters(query, students, auth)
    const { page, limit, skip } = pagination(query)
    const sortName = query.sort === undefined ? 'review' : String(query.sort)
    let sort: Record<string, 1 | -1>
    if (sortName === 'review') sort = { reviewAt: 1, _id: 1 }
    else if (sortName === 'newest') sort = { createdAt: -1, _id: -1 }
    else if (sortName === 'target') sort = { targetAt: 1, _id: 1 }
    else throw ApiError.badRequest('Sort must be review, target, or newest')
    const [rows, total] = await Promise.all([
      PersonalizedLearningPlan.find(filter).sort(sort).skip(skip).limit(limit).lean(),
      PersonalizedLearningPlan.countDocuments(filter),
    ])
    const studentById = new Map(students.map((student) => [student._id.toString(), student]))
    return {
      rows: rows.flatMap((plan) => {
        const student = studentById.get(plan.studentId.toString())
        return student ? [planRow(plan, student)] : []
      }),
      pagination: { page, limit, total, pages: Math.ceil(total / limit) },
    }
  },

  async detail(auth: Auth, id: string) {
    const { plan, student } = await findOwnedPlan(auth, id)
    const profile = await studentProfile(auth, student._id.toString())
    const value = plan.toObject()
    return {
      ...planRow(value, student),
      description: value.description || '',
      teacherInstructions: value.teacherInstructions || '',
      teacherNotes: value.teacherNotes || '',
      goals: value.goals.map((goal) => {
        const metric = metricSnapshot(profile, goal.skill, goal.metric)
        return {
          ...goal,
          goalId: goal.goalId,
          activityIds: goal.activityIds.map((activityId: Types.ObjectId) => activityId.toString()),
          assignmentIds: goal.assignmentIds.map((assignmentId: Types.ObjectId) => assignmentId.toString()),
          baseline: { ...goal.baseline, value: goal.baseline.value ?? null },
          currentEvidence: { ...metric, value: metric.value ?? null },
          progressPercent: progressPercent(goal.baseline.value, goal.targetValue, metric.value),
          evidenceSufficient: metric.observations > 0,
        }
      }),
      reviewHistory: value.reviewHistory,
      publishedActivities: profile.publishedActivities,
      linkedIntervention: value.linkedInterventionId
        ? profile.interventions.find((item) => item.id === value.linkedInterventionId?.toString()) || null
        : null,
    }
  },

  async create(auth: Auth, body: Query) {
    if (!body || typeof body !== 'object') throw ApiError.badRequest('Invalid learning plan')
    if (typeof body.studentId !== 'string' || !Types.ObjectId.isValid(body.studentId)) throw ApiError.badRequest('A valid student is required')
    const student = await authorizedStudent(auth, body.studentId)
    if (!Array.isArray(body.goals) || body.goals.length < 1 || body.goals.length > 15) throw ApiError.badRequest('A learning plan must contain 1 to 15 goals')
    const profile = await studentProfile(auth, student._id.toString())
    const { startAt, reviewAt, targetAt } = requirePlanDates(body)
    const curriculumClass = await CurriculumClass.findOne({ grade: student.grade, status: 'active' }).select('_id').lean()
    const plan = await PersonalizedLearningPlan.create({
      schoolId: oid(auth.schoolId),
      teacherId: oid(auth.id),
      studentId: student._id,
      classroomId: curriculumClass?._id,
      grade: student.grade,
      className: student.className,
      title: requiredText(body.title, 'Plan title', 160),
      description: optionalText(body.description, 'Description', 2000),
      learningObjective: requiredText(body.learningObjective, 'Learning objective', 1000),
      teacherInstructions: optionalText(body.teacherInstructions, 'Teacher instructions', 3000),
      teacherNotes: optionalText(body.teacherNotes, 'Teacher notes', 5000),
      status: 'draft',
      startAt,
      reviewAt,
      targetAt,
      goals: body.goals.map((goal) => normalizeGoalInput(goal, profile)),
    })
    return { id: plan._id.toString(), status: plan.status }
  },

  async updateDraft(auth: Auth, id: string, body: Query) {
    const { plan } = await findOwnedPlan(auth, id)
    if (plan.status !== 'draft') throw ApiError.conflict('Only draft plans can be edited directly')
    if (body.title !== undefined) plan.title = requiredText(body.title, 'Plan title', 160)
    if (body.description !== undefined) plan.description = optionalText(body.description, 'Description', 2000)
    if (body.learningObjective !== undefined) plan.learningObjective = requiredText(body.learningObjective, 'Learning objective', 1000)
    if (body.teacherInstructions !== undefined) plan.teacherInstructions = optionalText(body.teacherInstructions, 'Teacher instructions', 3000)
    if (body.teacherNotes !== undefined) plan.teacherNotes = optionalText(body.teacherNotes, 'Teacher notes', 5000)
    const dates = requirePlanDates(body, plan)
    plan.startAt = dates.startAt
    plan.reviewAt = dates.reviewAt
    plan.targetAt = dates.targetAt
    await savePlan(plan)
    return { id: plan._id.toString(), status: plan.status, updatedAt: plan.updatedAt }
  },

  async addGoal(auth: Auth, id: string, body: Query) {
    const { plan, student } = await findOwnedPlan(auth, id)
    if (plan.status !== 'draft') throw ApiError.conflict('Goals can only be added to draft plans')
    if (plan.goals.length >= 15) throw ApiError.badRequest('A plan cannot contain more than 15 goals')
    const profile = await studentProfile(auth, student._id.toString())
    plan.goals.push(normalizeGoalInput(body, profile))
    await savePlan(plan)
    return { id: plan._id.toString(), goals: plan.goals }
  },

  async removeGoal(auth: Auth, id: string, goalId: string) {
    const { plan } = await findOwnedPlan(auth, id)
    if (plan.status !== 'draft') throw ApiError.conflict('Goals can only be removed from draft plans')
    if (plan.goals.length <= 1) throw ApiError.badRequest('A learning plan must keep at least one goal')
    const goal = plan.goals.find((item) => item.goalId === goalId)
    if (!goal) throw ApiError.notFound('Learning goal not found')
    plan.goals = plan.goals.filter((item) => item.goalId !== goalId) as typeof plan.goals
    await savePlan(plan)
    return { id: plan._id.toString(), goals: plan.goals }
  },

  async activate(auth: Auth, id: string) {
    const { plan } = await findOwnedPlan(auth, id)
    if (plan.status !== 'draft') throw ApiError.conflict('Only draft plans can be activated')
    if (plan.goals.length < 1) throw ApiError.badRequest('Add at least one learning goal before activation')
    plan.status = 'active'
    await savePlan(plan)
    return { id: plan._id.toString(), status: plan.status }
  },

  async reviewGoal(auth: Auth, id: string, goalId: string, body: Query) {
    const { plan, student } = await findOwnedPlan(auth, id)
    if (!['active', 'under_review'].includes(plan.status)) throw ApiError.conflict('Only active plans can have goal reviews')
    if (typeof body.status !== 'string' || !GOAL_STATUSES.includes(body.status as typeof GOAL_STATUSES[number])) {
      throw ApiError.badRequest('Invalid goal status')
    }
    const goal = plan.goals.find((item) => item.goalId === goalId)
    if (!goal) throw ApiError.notFound('Learning goal not found')
    const profile = await studentProfile(auth, student._id.toString())
    const evidence = metricSnapshot(profile, goal.skill, goal.metric)
    const currentValue = evidence.value
    const notes = optionalText(body.notes, 'Review notes', 2000)
    if (body.status === 'achieved') {
      if (goal.metric === 'teacher_review' && !notes) throw ApiError.badRequest('A teacher review note is required to achieve a qualitative goal')
      if (goal.metric !== 'teacher_review' && (currentValue === undefined || goal.targetValue === undefined || currentValue < goal.targetValue)) {
        throw ApiError.businessRule('Recorded evidence has not met the goal target; add a review note and keep the goal in progress or needing review.')
      }
    }
    const targetValue = body.targetValue === undefined ? goal.targetValue : validateTarget(goal.metric, goal.baseline.value, body.targetValue)
    if (body.targetValue !== undefined) {
      if (goal.metric === 'teacher_review') throw ApiError.badRequest('Qualitative goals do not accept numeric targets')
      goal.targetValue = targetValue
    }
    const percent = progressPercent(goal.baseline.value, goal.targetValue, currentValue)
    goal.status = body.status as typeof goal.status
    goal.reviewHistory.push({
      reviewedAt: new Date(),
      reviewerId: oid(auth.id),
      status: goal.status,
      currentValue,
      observations: evidence.observations,
      progressPercent: percent,
      evidenceSource: evidence.source,
      notes,
    })
    if (goal.reviewHistory.length > 100) goal.reviewHistory.splice(0, goal.reviewHistory.length - 100)
    await savePlan(plan)
    return {
      goalId,
      status: goal.status,
      baseline: goal.baseline,
      currentEvidence: { ...evidence, value: currentValue ?? null },
      progressPercent: percent ?? null,
      reviewHistory: goal.reviewHistory,
    }
  },

  async reviewPlan(auth: Auth, id: string, body: Query) {
    const { plan, student } = await findOwnedPlan(auth, id)
    if (!['active', 'under_review'].includes(plan.status)) throw ApiError.conflict('Only active plans can be reviewed')
    const notes = requiredText(body.notes, 'Review notes', 5000)
    const nextReviewAt = body.nextReviewAt === undefined ? undefined : dateValue(body.nextReviewAt, 'next review date')
    if (nextReviewAt && nextReviewAt > plan.targetAt) throw ApiError.badRequest('The next review cannot be after the plan target date')
    const previousStatus = plan.status
    const newStatus = body.status === undefined ? 'under_review' : body.status
    if (newStatus !== 'active' && newStatus !== 'under_review') throw ApiError.badRequest('A review can keep a plan active or move it under review')
    const profile = await studentProfile(auth, student._id.toString())
    const now = new Date()
    for (const goal of plan.goals) {
      const evidence = metricSnapshot(profile, goal.skill, goal.metric)
      const percent = progressPercent(goal.baseline.value, goal.targetValue, evidence.value)
      goal.reviewHistory.push({
        reviewedAt: now,
        reviewerId: oid(auth.id),
        status: goal.status,
        currentValue: evidence.value,
        observations: evidence.observations,
        progressPercent: percent,
        evidenceSource: evidence.source,
      })
      if (goal.reviewHistory.length > 100) goal.reviewHistory.splice(0, goal.reviewHistory.length - 100)
    }
    plan.status = newStatus
    if (nextReviewAt) plan.reviewAt = nextReviewAt
    plan.reviewHistory.push({
      reviewedAt: now,
      reviewerId: oid(auth.id),
      notes,
      previousStatus,
      status: newStatus,
      nextReviewAt,
    })
    if (plan.reviewHistory.length > 100) plan.reviewHistory.splice(0, plan.reviewHistory.length - 100)
    await savePlan(plan)
    return { id: plan._id.toString(), status: plan.status, reviewAt: plan.reviewAt, reviewHistory: plan.reviewHistory }
  },

  async transition(auth: Auth, id: string, status: string) {
    if (!PLAN_STATUSES.includes(status as LearningPlanStatus)) throw ApiError.badRequest('Invalid plan status')
    const { plan } = await findOwnedPlan(auth, id)
    const next = status as LearningPlanStatus
    const allowed: Record<LearningPlanStatus, LearningPlanStatus[]> = {
      draft: ['active', 'cancelled', 'archived'],
      active: ['under_review', 'cancelled', 'archived', 'completed'],
      under_review: ['active', 'cancelled', 'archived', 'completed'],
      completed: ['archived'],
      cancelled: ['archived'],
      archived: [],
    }
    if (!allowed[plan.status].includes(next)) throw ApiError.conflict(`Cannot change a ${plan.status} plan to ${next}`)
    if (next === 'completed' && plan.goals.some((goal) => !['achieved', 'cancelled'].includes(goal.status))) {
      throw ApiError.businessRule('Complete or cancel every goal before completing this plan')
    }
    plan.status = next
    if (next === 'completed') plan.completedAt = new Date()
    await savePlan(plan)
    return { id: plan._id.toString(), status: plan.status, completedAt: plan.completedAt || null }
  },

  async linkAssignment(auth: Auth, id: string, goalId: string, assignmentId: string) {
    const { plan, student } = await findOwnedPlan(auth, id)
    if (!['draft', 'active', 'under_review'].includes(plan.status)) throw ApiError.conflict('Assignments can only be linked to open plans')
    const goal = plan.goals.find((item) => item.goalId === goalId)
    if (!goal) throw ApiError.notFound('Learning goal not found')
    if (!Types.ObjectId.isValid(assignmentId)) throw ApiError.badRequest('Invalid assignment identifier')
    const assignment = await Assignment.findOne({
      _id: oid(assignmentId),
      schoolId: oid(auth.schoolId),
      teacherId: oid(auth.id),
      eligibleStudentIds: student._id,
      status: { $in: ['draft', 'scheduled', 'published'] },
    }).select('_id activityIds title').lean()
    if (!assignment) throw ApiError.forbidden('Assignment must belong to this teacher and include this authorized student')
    if (goal.activityIds.length && !assignment.activityIds.some((activityId) => goal.activityIds.some((selected) => selected.equals(activityId)))) {
      throw ApiError.badRequest('Assignment must include one of this goal’s selected published activities')
    }
    const assignmentObjectId = assignment._id
    if (goal.assignmentIds.some((existing) => existing.equals(assignmentObjectId))) {
      throw ApiError.conflict('This assignment is already linked to the goal')
    }
    goal.assignmentIds.push(assignmentObjectId)
    await savePlan(plan)
    return { goalId, assignment: { id: assignment._id.toString(), title: assignment.title } }
  },

  async assignmentOptions(auth: Auth, id: string) {
    const { plan, student } = await findOwnedPlan(auth, id)
    const rows = await Assignment.find({
      schoolId: oid(auth.schoolId),
      teacherId: oid(auth.id),
      eligibleStudentIds: student._id,
      status: { $in: ['draft', 'scheduled', 'published'] },
    }).select('_id title status dueAt activityIds').sort({ dueAt: 1 }).limit(100).lean()
    return rows.map((row) => ({
      id: row._id.toString(),
      title: row.title,
      status: row.status,
      dueAt: row.dueAt,
      availableGoalIds: plan.goals
        .filter((goal) => !goal.activityIds.length || row.activityIds.some((activityId) => goal.activityIds.some((selected) => selected.equals(activityId))))
        .map((goal) => goal.goalId),
    })).filter((row) => row.availableGoalIds.length > 0)
  },

  async linkIntervention(auth: Auth, id: string, interventionId: string) {
    const { plan, student } = await findOwnedPlan(auth, id)
    if (!['draft', 'active', 'under_review'].includes(plan.status)) throw ApiError.conflict('An intervention can only be linked to an open plan')
    if (!Types.ObjectId.isValid(interventionId)) throw ApiError.badRequest('Invalid intervention identifier')
    const intervention = await AcademicIntervention.findOne({
      _id: oid(interventionId),
      schoolId: oid(auth.schoolId),
      teacherId: oid(auth.id),
      studentId: student._id,
    }).select('_id').lean()
    if (!intervention) throw ApiError.forbidden('Intervention must belong to this teacher and this student')
    const linkedElsewhere = await PersonalizedLearningPlan.exists({
      _id: { $ne: plan._id },
      schoolId: oid(auth.schoolId),
      linkedInterventionId: intervention._id,
      status: { $in: ['draft', 'active', 'under_review'] },
    })
    if (linkedElsewhere) throw ApiError.conflict('This intervention is already linked to another open plan')
    plan.linkedInterventionId = intervention._id
    await savePlan(plan)
    return { id: plan._id.toString(), interventionId: intervention._id.toString() }
  },

  async updateLinkedIntervention(auth: Auth, id: string, body: Query) {
    const { plan } = await findOwnedPlan(auth, id)
    if (!plan.linkedInterventionId) throw ApiError.notFound('No academic intervention is linked to this plan')
    const allowed: Query = {}
    if (body.status !== undefined) allowed.status = body.status
    if (body.reviewAt !== undefined) allowed.reviewAt = body.reviewAt
    if (body.notes !== undefined) allowed.notes = body.notes
    if (!Object.keys(allowed).length) throw ApiError.badRequest('Provide an intervention status, review date, or notes')
    return TeacherEvaluationService.updateIntervention(auth, plan.linkedInterventionId.toString(), allowed)
  },

  async interventionOptions(auth: Auth, id: string) {
    const { student } = await findOwnedPlan(auth, id)
    const rows = await AcademicIntervention.find({
      schoolId: oid(auth.schoolId),
      teacherId: oid(auth.id),
      studentId: student._id,
    }).select('_id concern recommendedPractice reviewAt status').sort({ reviewAt: 1 }).limit(100).lean()
    return rows.map((row) => ({
      id: row._id.toString(),
      concern: row.concern,
      recommendedPractice: row.recommendedPractice,
      reviewAt: row.reviewAt,
      status: row.status,
    }))
  },

  async exportCsv(auth: Auth, query: Query) {
    const kind = query.kind === undefined ? 'plans' : String(query.kind)
    if (!['plans', 'goals', 'classrooms', 'reviews', 'completed'].includes(kind)) {
      throw ApiError.badRequest('Export kind must be plans, goals, classrooms, reviews, or completed')
    }
    const students = await authorizedStudents(auth)
    const filter = queryFilters({ ...query, status: kind === 'completed' ? 'completed' : undefined }, students, auth)
    const rows = await PersonalizedLearningPlan.find(filter).sort({ createdAt: -1 }).limit(501).lean()
    if (rows.length > 500) throw ApiError.badRequest('Narrow the filters to export at most 500 learning plans')
    const studentById = new Map(students.map((student) => [student._id.toString(), student]))
    const visible = rows.filter((plan) => studentById.has(plan.studentId.toString()))
    const output: unknown[][] = []
    const header = kind === 'goals'
      ? ['Student', 'Grade', 'Classroom', 'Plan', 'Goal', 'Skill', 'Goal status', 'Metric', 'Target', 'Last reviewed progress (%)']
      : kind === 'reviews'
        ? ['Student', 'Plan', 'Reviewed at', 'Previous status', 'Status', 'Next review']
        : kind === 'classrooms'
          ? ['Grade', 'Classroom', 'Plans', 'Students receiving support', 'Achieved goals', 'Reviews required']
          : ['Student', 'Grade', 'Classroom', 'Plan', 'Learning objective', 'Status', 'Start date', 'Review date', 'Target date', 'Goal count', 'Achieved goals']
    if (kind === 'classrooms') {
      const groups = new Map<string, { grade: number; className: string; plans: number; students: Set<string>; achieved: number; reviews: number }>()
      const now = new Date()
      for (const plan of visible) {
        const student = studentById.get(plan.studentId.toString())
        if (!student) continue
        const key = `${plan.grade}:${plan.className || ''}`
        const group = groups.get(key) || { grade: plan.grade, className: plan.className || '', plans: 0, students: new Set<string>(), achieved: 0, reviews: 0 }
        group.plans++
        if (['active', 'under_review'].includes(plan.status)) group.students.add(plan.studentId.toString())
        group.achieved += plan.goals.filter((goal) => goal.status === 'achieved').length
        if (plan.status === 'under_review' || (plan.status === 'active' && plan.reviewAt <= now)) group.reviews++
        groups.set(key, group)
      }
      for (const group of groups.values()) output.push([
        group.grade, group.className, group.plans, group.students.size, group.achieved, group.reviews,
      ])
    } else {
      for (const plan of visible) {
        const student = studentById.get(plan.studentId.toString())
        if (!student) continue
        if (kind === 'goals') {
          for (const goal of plan.goals) {
            const last = goal.reviewHistory[goal.reviewHistory.length - 1]
            output.push([student.fullName, student.grade, student.className || '', plan.title, goal.description, goal.skill, goal.status, goal.metric, goal.targetValue ?? '', last?.progressPercent ?? ''])
          }
        } else if (kind === 'reviews') {
          for (const review of plan.reviewHistory) {
            output.push([student.fullName, plan.title, review.reviewedAt, review.previousStatus, review.status, review.nextReviewAt || ''])
          }
        } else {
          output.push([
            student.fullName, student.grade, student.className || '', plan.title, plan.learningObjective,
            plan.status, plan.startAt, plan.reviewAt, plan.targetAt,
            plan.goals.length, plan.goals.filter((goal) => goal.status === 'achieved').length,
          ])
        }
      }
    }
    if (output.length > 5000) throw ApiError.badRequest('Narrow the filters to export at most 5000 report rows')
    return `\uFEFF${[header, ...output].map(csvRow).join('')}`
  },
}
