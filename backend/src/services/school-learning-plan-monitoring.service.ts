import { Types } from 'mongoose'
import { AcademicIntervention, type IAcademicIntervention } from '../models/AcademicIntervention'
import { Activity } from '../models/Activity'
import { Assignment } from '../models/Assignment'
import { PersonalizedLearningPlan, type ILearningGoal, type IPersonalizedLearningPlan } from '../models/PersonalizedLearningPlan'
import { Student, type IStudent } from '../models/Student'
import { Teacher, type ITeacher } from '../models/Teacher'
import { ApiError } from '../utils/ApiError'
import { csvRow } from './report-csv.service'

type Auth = { schoolId: string }
type Query = Record<string, unknown>
type PlanRecord = Pick<IPersonalizedLearningPlan, '_id' | 'studentId' | 'teacherId' | 'linkedInterventionId' | 'title' | 'status' | 'goals' | 'targetAt' | 'reviewAt' | 'grade' | 'className'>
type StudentRecord = Pick<IStudent, '_id' | 'fullName' | 'grade' | 'className' | 'status'>
type TeacherRecord = Pick<ITeacher, '_id' | 'name' | 'status'>
type InterventionStatusRecord = Pick<IAcademicIntervention, '_id' | 'status'>

const PLAN_STATUSES = ['draft', 'active', 'under_review', 'completed', 'cancelled', 'archived']
const GOAL_STATUSES = ['not_started', 'in_progress', 'achieved', 'needs_review', 'cancelled']
const INTERVENTION_STATUSES = ['open', 'monitoring', 'completed', 'cancelled']
const REVIEW_STATUSES = ['overdue', 'upcoming', 'under_review', 'on_track', 'not_required']

function oid(value: string) {
  if (!Types.ObjectId.isValid(value)) throw ApiError.badRequest('Invalid identifier')
  return new Types.ObjectId(value)
}

function text(query: Query, key: string, maxLength: number) {
  const value = query[key]
  if (value === undefined || value === '') return undefined
  if (typeof value !== 'string' || value.length > maxLength) throw ApiError.badRequest(`Invalid ${key} filter`)
  return value.trim() || undefined
}

function gradeFilter(query: Query) {
  if (query.grade === undefined || query.grade === '') return undefined
  const grade = Number(query.grade)
  if (!Number.isInteger(grade) || grade < 0 || grade > 10) throw ApiError.badRequest('Grade must be between 0 and 10')
  return grade
}

function dateRange(query: Query) {
  const range: Record<string, Date> = {}
  for (const [key, operator] of [['from', '$gte'], ['to', '$lte']] as const) {
    const raw = query[key]
    if (raw === undefined || raw === '') continue
    if (typeof raw !== 'string') throw ApiError.badRequest(`Invalid ${key} date`)
    const date = new Date(raw)
    if (!Number.isFinite(date.getTime())) throw ApiError.badRequest(`Invalid ${key} date`)
    if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) {
      if (date.toISOString().slice(0, 10) !== raw) throw ApiError.badRequest(`Invalid ${key} date`)
      if (key === 'to') date.setUTCHours(23, 59, 59, 999)
    }
    range[operator] = date
  }
  if (range.$gte && range.$lte && range.$gte > range.$lte) {
    throw ApiError.badRequest('The from date must not be after the to date')
  }
  return range
}

function enumFilter(query: Query, key: string, allowed: string[]) {
  const value = text(query, key, 40)
  if (!value) return undefined
  const values = value.split(',').map((item) => item.trim())
  if (!values.length || values.some((item) => !allowed.includes(item))) throw ApiError.badRequest(`Invalid ${key} filter`)
  return [...new Set(values)]
}

function pagination(query: Query) {
  const page = query.page === undefined ? 1 : Number(query.page)
  const limit = query.limit === undefined ? 25 : Number(query.limit)
  if (!Number.isSafeInteger(page) || page < 1 || page > 100000) throw ApiError.badRequest('Page must be a positive safe integer')
  if (!Number.isSafeInteger(limit) || limit < 1 || limit > 100) throw ApiError.badRequest('Limit must be between 1 and 100')
  return { page, limit, skip: (page - 1) * limit }
}

function addAnd(filter: Record<string, unknown>, clauses: Record<string, unknown>[]) {
  if (clauses.length) filter.$and = [...(Array.isArray(filter.$and) ? filter.$and as Record<string, unknown>[] : []), ...clauses]
}

function safeRegex(value: string) {
  return new RegExp(value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i')
}

async function validateTeacherFilter(schoolId: string, value: unknown) {
  if (value === undefined || value === '') return undefined
  if (typeof value !== 'string' || !Types.ObjectId.isValid(value)) throw ApiError.badRequest('Invalid teacher filter')
  const teacherId = oid(value)
  if (!await Teacher.exists({ _id: teacherId, schoolId: oid(schoolId) })) throw ApiError.badRequest('Invalid teacher filter')
  return teacherId
}

async function planFilter(auth: Auth, query: Query): Promise<Record<string, unknown>> {
  const schoolId = oid(auth.schoolId)
  const filter: Record<string, unknown> = { schoolId }
  const grade = gradeFilter(query)
  const className = text(query, 'className', 100)
  const teacherId = await validateTeacherFilter(auth.schoolId, query.teacherId)
  if (grade !== undefined) filter.grade = grade
  if (className) filter.className = className
  if (teacherId) filter.teacherId = teacherId

  const statuses = enumFilter(query, 'status', PLAN_STATUSES)
  const goalStatuses = enumFilter(query, 'goalStatus', GOAL_STATUSES)
  if (statuses) filter.status = statuses.length === 1 ? statuses[0] : { $in: statuses }
  if (goalStatuses) filter['goals.status'] = goalStatuses.length === 1 ? goalStatuses[0] : { $in: goalStatuses }

  const range = dateRange(query)
  if (Object.keys(range).length) filter.targetAt = range

  const clauses: Record<string, unknown>[] = []
  const reviewStatus = text(query, 'reviewStatus', 40)
  if (reviewStatus && !REVIEW_STATUSES.includes(reviewStatus)) throw ApiError.badRequest('Invalid reviewStatus filter')
  const now = new Date()
  const soon = new Date(now.getTime() + 30 * 86400000)
  if (reviewStatus === 'overdue') clauses.push({ status: { $in: ['active', 'under_review'] }, reviewAt: { $lt: now } })
  if (reviewStatus === 'upcoming') clauses.push({ status: { $in: ['active', 'under_review'] }, reviewAt: { $gte: now, $lte: soon } })
  if (reviewStatus === 'under_review') clauses.push({ status: 'under_review' })
  if (reviewStatus === 'on_track') clauses.push({ status: 'active', reviewAt: { $gt: soon } })
  if (reviewStatus === 'not_required') clauses.push({ status: { $in: ['draft', 'completed', 'cancelled', 'archived'] } })

  const interventionStatuses = enumFilter(query, 'interventionStatus', INTERVENTION_STATUSES)
  if (interventionStatuses) {
    const linkedInterventions = await AcademicIntervention.find({
      schoolId,
      status: interventionStatuses.length === 1 ? interventionStatuses[0] : { $in: interventionStatuses },
    }).select('_id').lean()
    filter.linkedInterventionId = { $in: linkedInterventions.map((intervention) => intervention._id) }
  }

  const search = text(query, 'search', 200)
  if (search) {
    const pattern = safeRegex(search)
    const [students, teachers] = await Promise.all([
      Student.find({ schoolId, $or: [{ fullName: pattern }, { rollNumber: pattern }] }).select('_id').limit(5000).lean(),
      Teacher.find({ schoolId, name: pattern }).select('_id').limit(5000).lean(),
    ])
    clauses.push({
      $or: [
        { title: pattern },
        { learningObjective: pattern },
        { studentId: { $in: students.map((student) => student._id) } },
        { teacherId: { $in: teachers.map((teacher) => teacher._id) } },
      ],
    })
  }
  addAnd(filter, clauses)
  return filter
}

async function interventionFilter(auth: Auth, query: Query): Promise<Record<string, unknown>> {
  const schoolId = oid(auth.schoolId)
  const filter: Record<string, unknown> = { schoolId }
  const grade = gradeFilter(query)
  const className = text(query, 'className', 100)
  const teacherId = await validateTeacherFilter(auth.schoolId, query.teacherId)
  if (grade !== undefined) filter.grade = grade
  if (className) filter.className = className

  const statuses = enumFilter(query, 'status', INTERVENTION_STATUSES)
  if (statuses) filter.status = statuses.length === 1 ? statuses[0] : { $in: statuses }
  if (teacherId) {
    addAnd(filter, [{ $or: [{ teacherId }, { teacherId: { $exists: false }, createdBy: teacherId }] }])
  }

  const range = dateRange(query)
  if (Object.keys(range).length) filter.reviewAt = range
  const reviewStatus = text(query, 'reviewStatus', 40)
  if (reviewStatus && !['overdue', 'upcoming', 'not_due'].includes(reviewStatus)) throw ApiError.badRequest('Invalid reviewStatus filter')
  const now = new Date()
  const soon = new Date(now.getTime() + 30 * 86400000)
  if (reviewStatus === 'overdue') addAnd(filter, [{ status: { $in: ['open', 'monitoring'] }, reviewAt: { $lt: now } }])
  if (reviewStatus === 'upcoming') addAnd(filter, [{ status: { $in: ['open', 'monitoring'] }, reviewAt: { $gte: now, $lte: soon } }])
  if (reviewStatus === 'not_due') addAnd(filter, [{ status: { $in: ['open', 'monitoring'] }, reviewAt: { $gt: soon } }])

  const search = text(query, 'search', 200)
  if (search) {
    const pattern = safeRegex(search)
    const [students, teachers] = await Promise.all([
      Student.find({ schoolId, $or: [{ fullName: pattern }, { rollNumber: pattern }] }).select('_id').limit(5000).lean(),
      Teacher.find({ schoolId, name: pattern }).select('_id').limit(5000).lean(),
    ])
    addAnd(filter, [{
      $or: [
        { concern: pattern },
        { recommendedPractice: pattern },
        { studentId: { $in: students.map((student) => student._id) } },
        { teacherId: { $in: teachers.map((teacher) => teacher._id) } },
        { createdBy: { $in: teachers.map((teacher) => teacher._id) } },
      ],
    }])
  }

  const scopedStudents = await Student.find({
    schoolId,
    ...(grade !== undefined ? { grade } : {}),
    ...(className ? { className } : {}),
  }).select('_id').lean()
  const classwideScope: Record<string, unknown> = { studentId: { $exists: false } }
  if (grade !== undefined) classwideScope.grade = grade
  if (className) classwideScope.className = className
  addAnd(filter, [{
    $or: [
      { studentId: { $in: scopedStudents.map((student) => student._id) } },
      classwideScope,
    ],
  }])
  return filter
}

function goalEvidence(goal: ILearningGoal) {
  const latest = goal.reviewHistory.reduce<ILearningGoal['reviewHistory'][number] | undefined>((current, item) =>
    !current || item.reviewedAt > current.reviewedAt ? item : current, undefined)
  if (latest) {
    return {
      recordedAt: latest.reviewedAt,
      source: latest.evidenceSource,
      observations: latest.observations,
      value: latest.currentValue ?? null,
    }
  }
  return {
    recordedAt: goal.baseline?.recordedAt || null,
    source: goal.baseline?.source || 'No evidence recorded',
    observations: goal.baseline?.observations || 0,
    value: goal.baseline?.value ?? null,
  }
}

function progressPercent(goals: ILearningGoal[]) {
  const values = goals
    .map((goal) => goal.reviewHistory?.[goal.reviewHistory.length - 1]?.progressPercent)
    .filter((value): value is number => typeof value === 'number' && Number.isFinite(value))
  return values.length ? Math.round(values.reduce((sum, value) => sum + value, 0) / values.length) : null
}

function latestEvidence(goals: ILearningGoal[]) {
  return goals
    .map((goal) => ({ ...goalEvidence(goal), goal: goal.description }))
    .filter((evidence) => evidence.recordedAt)
    .sort((left, right) => new Date(right.recordedAt as string | Date).getTime() - new Date(left.recordedAt as string | Date).getTime())[0] || null
}

function monthLabels(count: number) {
  const current = new Date()
  current.setUTCDate(1)
  current.setUTCHours(0, 0, 0, 0)
  const months: string[] = []
  for (let offset = count - 1; offset >= 0; offset--) {
    const month = new Date(Date.UTC(current.getUTCFullYear(), current.getUTCMonth() - offset, 1))
    months.push(month.toISOString().slice(0, 7))
  }
  return months
}

async function planStudents(auth: Auth, plans: Array<{ studentId: Types.ObjectId }>) {
  const ids = [...new Set(plans.map((plan) => plan.studentId.toString()))].map(oid)
  if (!ids.length) return new Map<string, StudentRecord>()
  const rows = await Student.find({ schoolId: oid(auth.schoolId), _id: { $in: ids } })
    .select('_id fullName grade className status')
    .lean()
  return new Map(rows.map((student) => [student._id.toString(), student]))
}

async function planTeachers(auth: Auth, plans: Array<{ teacherId: Types.ObjectId }>) {
  const ids = [...new Set(plans.map((plan) => plan.teacherId.toString()))].map(oid)
  if (!ids.length) return new Map<string, TeacherRecord>()
  const rows = await Teacher.find({ schoolId: oid(auth.schoolId), _id: { $in: ids } })
    .select('_id name status')
    .lean()
  return new Map(rows.map((teacher) => [teacher._id.toString(), teacher]))
}

function planRow(
  plan: PlanRecord,
  student: StudentRecord,
  teacher: TeacherRecord | undefined,
  intervention: InterventionStatusRecord | null | undefined,
) {
  return {
    id: plan._id.toString(),
    student: {
      id: student._id.toString(),
      name: student.fullName,
      grade: student.grade,
      className: student.className || plan.className || null,
    },
    teacher: teacher ? { id: teacher._id.toString(), name: teacher.name } : null,
    title: plan.title,
    status: plan.status,
    goalCount: plan.goals.length,
    achievedGoals: plan.goals.filter((goal) => goal.status === 'achieved').length,
    goalProgressPercent: progressPercent(plan.goals),
    targetAt: plan.targetAt,
    reviewAt: plan.reviewAt,
    latestProgressEvidence: latestEvidence(plan.goals),
    linkedInterventionStatus: intervention?.status || null,
  }
}

async function scopedPlanRows(auth: Auth, rows: PlanRecord[]) {
  const [students, teachers] = await Promise.all([planStudents(auth, rows), planTeachers(auth, rows)])
  const interventionIds = [...new Set(rows.flatMap((plan) => plan.linkedInterventionId ? [plan.linkedInterventionId] : []))]
  const interventions = interventionIds.length
    ? await AcademicIntervention.find({ schoolId: oid(auth.schoolId), _id: { $in: interventionIds } }).select('_id status').lean()
    : []
  const interventionById = new Map(interventions.map((item) => [item._id.toString(), item]))
  return rows.flatMap((plan) => {
    const student = students.get(plan.studentId.toString())
    const teacher = teachers.get(plan.teacherId.toString())
    if (!student || !teacher) return []
    const intervention = plan.linkedInterventionId ? interventionById.get(plan.linkedInterventionId.toString()) : null
    return [planRow(plan, student, teacher, intervention)]
  })
}

function evidenceSufficientPipeline(filter: Record<string, unknown>) {
  return [
    { $match: { ...filter, status: { $in: ['active', 'under_review'] } } },
    { $unwind: '$goals' },
    {
      $group: {
        _id: '$studentId',
        hasSufficientEvidence: {
          $max: {
            $cond: [
              {
                $and: [
                  { $isNumber: '$goals.baseline.value' },
                  {
                    $or: [
                      {
                        $and: [
                          { $in: ['$goals.metric', ['activity_accuracy', 'activity_count']] },
                          { $gte: [{ $ifNull: ['$goals.baseline.observations', 0] }, 2] },
                        ],
                      },
                      {
                        $and: [
                          { $eq: ['$goals.metric', 'alphabet_accuracy'] },
                          { $gte: [{ $ifNull: ['$goals.baseline.observations', 0] }, 1] },
                        ],
                      },
                      {
                        $and: [
                          { $in: ['$goals.metric', ['assessment_percentage', 'assignment_percentage', 'completed_levels']] },
                          { $gte: [{ $ifNull: ['$goals.baseline.observations', 0] }, 1] },
                        ],
                      },
                      {
                        $and: [
                          { $eq: ['$goals.metric', 'teacher_review'] },
                          { $gt: [{ $size: { $ifNull: ['$goals.reviewHistory', []] } }, 0] },
                        ],
                      },
                    ],
                  },
                ],
              },
              1,
              0,
            ],
          },
        },
      },
    },
    { $match: { hasSufficientEvidence: 0 } },
    { $count: 'students' },
  ]
}

export const SchoolLearningPlanMonitoringService = {
  async options(auth: Auth) {
    const schoolId = oid(auth.schoolId)
    const [students, teachers] = await Promise.all([
      Student.find({ schoolId }).select('grade className').lean(),
      Teacher.find({ schoolId }).select('_id name').sort({ name: 1 }).lean(),
    ])
    const grades = [...new Set(students.map((student) => student.grade))].sort((a, b) => a - b)
    const classrooms = [...new Set(students.map((student) => student.className).filter((value): value is string => Boolean(value)))].sort()
    return {
      grades: grades.map((grade) => ({ value: grade, label: grade === 0 ? 'KG' : `Grade ${grade}` })),
      classrooms,
      teachers: teachers.map((teacher) => ({ id: teacher._id.toString(), name: teacher.name })),
    }
  },

  async summary(auth: Auth, query: Query = {}) {
    const commonQuery = {
      grade: query.grade,
      className: query.className,
      teacherId: query.teacherId,
      search: query.search,
      from: query.from,
      to: query.to,
    }
    const basePlan = await planFilter(auth, commonQuery)
    const baseIntervention = await interventionFilter(auth, commonQuery)
    const now = new Date()
    const [planStatuses, activeStudentIds, requiringReview, overdueReviews, overdueTargets, insufficientRows, interventionStatuses] = await Promise.all([
      PersonalizedLearningPlan.aggregate([{ $match: basePlan }, { $group: { _id: '$status', count: { $sum: 1 } } }]),
      PersonalizedLearningPlan.distinct('studentId', { $and: [basePlan, { status: { $in: ['active', 'under_review'] } }] }),
      PersonalizedLearningPlan.countDocuments({
        $and: [
          basePlan,
          { $or: [{ status: 'under_review' }, { status: 'active', reviewAt: { $lte: now } }] },
        ],
      }),
      PersonalizedLearningPlan.countDocuments({
        $and: [basePlan, { status: { $in: ['active', 'under_review'] }, reviewAt: { $lt: now } }],
      }),
      PersonalizedLearningPlan.countDocuments({
        $and: [basePlan, { status: { $in: ['active', 'under_review'] }, targetAt: { $lt: now } }],
      }),
      PersonalizedLearningPlan.aggregate(evidenceSufficientPipeline(basePlan)),
      AcademicIntervention.aggregate([{ $match: baseIntervention }, { $group: { _id: '$status', count: { $sum: 1 } } }]),
    ])
    const planCount = (status: string) => planStatuses.find((row) => row._id === status)?.count || 0
    const interventionCount = (status: string) => interventionStatuses.find((row) => row._id === status)?.count || 0
    return {
      studentsWithActivePlans: activeStudentIds.length,
      activePlans: planCount('active'),
      draftPlans: planCount('draft'),
      completedPlans: planCount('completed'),
      plansRequiringReview: requiringReview,
      overdueReviews,
      overdueTargets,
      activeInterventions: interventionCount('open') + interventionCount('monitoring'),
      completedInterventions: interventionCount('completed'),
      studentsWithInsufficientEvidence: insufficientRows[0]?.students || 0,
      definitions: {
        studentsWithActivePlans: 'Distinct students with an active or under-review plan in this school scope.',
        activePlans: 'Plans with active status; under-review plans are counted separately in plans requiring review.',
        plansRequiringReview: 'Under-review plans plus active plans whose review date has arrived.',
        overdueReviews: 'Active or under-review plans with reviewAt earlier than now.',
        overdueTargets: 'Active or under-review plans with targetAt earlier than now; this is independent of review deadlines.',
        studentsWithInsufficientEvidence: 'Distinct students on active plans whose goals have no sufficient baseline or recorded qualitative review. Generic activity goals require 2 observations; KG alphabet goals require 1 scored observation; assessment, assignment and completed-level goals require 1; teacher-review goals require a recorded review.',
        interventionCounts: 'Counts of existing school-owned AcademicIntervention records; open and monitoring are active.',
      },
    }
  },

  async analytics(auth: Auth, query: Query = {}) {
    const commonQuery = {
      grade: query.grade,
      className: query.className,
      teacherId: query.teacherId,
      search: query.search,
      from: query.from,
      to: query.to,
    }
    const basePlan = await planFilter(auth, commonQuery)
    const baseIntervention = await interventionFilter(auth, commonQuery)
    const months = monthLabels(6)
    const since = new Date(`${months[0]}-01T00:00:00.000Z`)
    const [planStatuses, goalStatuses, interventionStatuses, reviewRows] = await Promise.all([
      PersonalizedLearningPlan.aggregate([{ $match: basePlan }, { $group: { _id: '$status', count: { $sum: 1 } } }]),
      PersonalizedLearningPlan.aggregate([
        { $match: basePlan },
        { $unwind: '$goals' },
        { $group: { _id: '$goals.status', count: { $sum: 1 } } },
      ]),
      AcademicIntervention.aggregate([{ $match: baseIntervention }, { $group: { _id: '$status', count: { $sum: 1 } } }]),
      PersonalizedLearningPlan.aggregate([
        { $match: { ...basePlan, 'reviewHistory.reviewedAt': { $gte: since } } },
        { $unwind: '$reviewHistory' },
        { $match: { 'reviewHistory.reviewedAt': { $gte: since } } },
        { $group: { _id: { $dateToString: { format: '%Y-%m', date: '$reviewHistory.reviewedAt' } }, count: { $sum: 1 } } },
        { $sort: { _id: 1 } },
      ]),
    ])
    const mapCounts = (rows: Array<{ _id: string; count: number }>) =>
      new Map(rows.map((row) => [row._id, row.count]))
    const planMap = mapCounts(planStatuses)
    const goalMap = mapCounts(goalStatuses)
    const interventionMap = mapCounts(interventionStatuses)
    const reviewMap = mapCounts(reviewRows)
    return {
      planStatuses: PLAN_STATUSES.map((status) => ({ status, count: planMap.get(status) || 0 })),
      goalStatuses: GOAL_STATUSES.map((status) => ({ status, count: goalMap.get(status) || 0 })),
      interventionStatuses: INTERVENTION_STATUSES.map((status) => ({ status, count: interventionMap.get(status) || 0 })),
      reviewActivity: months.map((month) => ({ month, reviews: reviewMap.get(month) || 0 })),
    }
  },

  async plans(auth: Auth, query: Query = {}) {
    const filter = await planFilter(auth, query)
    const { page, limit, skip } = pagination(query)
    const [rows, total] = await Promise.all([
      PersonalizedLearningPlan.find(filter).sort({ reviewAt: 1, targetAt: 1, _id: 1 }).skip(skip).limit(limit).lean(),
      PersonalizedLearningPlan.countDocuments(filter),
    ])
    return {
      rows: await scopedPlanRows(auth, rows),
      pagination: { page, limit, total, pages: Math.ceil(total / limit) },
    }
  },

  async detail(auth: Auth, id: string) {
    const planId = oid(id)
    const plan = await PersonalizedLearningPlan.findOne({ _id: planId, schoolId: oid(auth.schoolId) }).lean()
    if (!plan) throw ApiError.notFound('Learning plan not found in this school')
    const [student, teacher, intervention] = await Promise.all([
      Student.findOne({ _id: plan.studentId, schoolId: oid(auth.schoolId) }).select('_id fullName grade className status').lean(),
      Teacher.findOne({ _id: plan.teacherId, schoolId: oid(auth.schoolId) }).select('_id name status').lean(),
      plan.linkedInterventionId
        ? AcademicIntervention.findOne({ _id: plan.linkedInterventionId, schoolId: oid(auth.schoolId) })
          .select('_id teacherId createdBy studentId grade className concern recommendedPractice reviewAt status notes').lean()
        : Promise.resolve(null),
    ])
    if (!student || !teacher) throw ApiError.notFound('Learning plan is not available in this school')

    const assignmentIds = [...new Set(plan.goals.flatMap((goal) => goal.assignmentIds.map((value) => value.toString())))].map(oid)
    const activityIds = [...new Set(plan.goals.flatMap((goal) => goal.activityIds.map((value) => value.toString())))].map(oid)
    const reviewerIds = [...new Set([
      ...plan.reviewHistory.map((review) => review.reviewerId.toString()),
      ...plan.goals.flatMap((goal) => goal.reviewHistory.map((review) => review.reviewerId.toString())),
    ])].map(oid)
    const [assignments, activities, reviewers] = await Promise.all([
      assignmentIds.length
        ? Assignment.find({
          _id: { $in: assignmentIds },
          schoolId: oid(auth.schoolId),
          eligibleStudentIds: student._id,
        }).select('_id title status dueAt').lean()
        : Promise.resolve([]),
      activityIds.length
        ? Activity.find({ _id: { $in: activityIds }, status: 'active' }).select('_id title type').lean()
        : Promise.resolve([]),
      Teacher.find({
        schoolId: oid(auth.schoolId),
        _id: { $in: reviewerIds },
      }).select('_id name').lean(),
    ])
    const reviewerNames = new Map(reviewers.map((reviewer) => [reviewer._id.toString(), reviewer.name]))
    const assignmentById = new Map(assignments.map((assignment) => [assignment._id.toString(), assignment]))
    const activityById = new Map(activities.map((activity) => [activity._id.toString(), activity]))
    const goals = plan.goals.map((goal) => ({
      ...goal,
      goalId: goal.goalId,
      progressPercent: goal.reviewHistory[goal.reviewHistory.length - 1]?.progressPercent ?? null,
      currentEvidence: goalEvidence(goal),
      linkedAssignments: goal.assignmentIds.flatMap((assignmentId) => {
        const assignment = assignmentById.get(assignmentId.toString())
        return assignment ? [{ id: assignment._id.toString(), title: assignment.title, status: assignment.status, dueAt: assignment.dueAt }] : []
      }),
      linkedActivities: goal.activityIds.flatMap((activityId) => {
        const activity = activityById.get(activityId.toString())
        return activity ? [{ id: activity._id.toString(), title: activity.title, type: activity.type }] : []
      }),
      reviewHistory: goal.reviewHistory.map((review) => ({
        ...review,
        reviewerName: reviewerNames.get(review.reviewerId.toString()) || 'School teacher',
      })),
    }))
    const reviewHistory = plan.reviewHistory.map((review) => ({
      ...review,
      reviewerName: reviewerNames.get(review.reviewerId.toString()) || 'School teacher',
    }))
    return {
      id: plan._id.toString(),
      student: { id: student._id.toString(), name: student.fullName, grade: student.grade, className: student.className || plan.className || null },
      teacher: { id: teacher._id.toString(), name: teacher.name },
      title: plan.title,
      description: plan.description || '',
      learningObjective: plan.learningObjective,
      teacherRecommendations: plan.teacherInstructions || '',
      status: plan.status,
      startAt: plan.startAt,
      reviewAt: plan.reviewAt,
      targetAt: plan.targetAt,
      goals,
      linkedIntervention: intervention ? {
        id: intervention._id.toString(),
        teacherId: intervention.teacherId?.toString() || intervention.createdBy.toString(),
        studentId: intervention.studentId?.toString() || null,
        grade: intervention.grade ?? null,
        className: intervention.className || null,
        concern: intervention.concern,
        recommendedPractice: intervention.recommendedPractice,
        followUpAt: intervention.reviewAt,
        status: intervention.status,
        recordedOutcomeOrNotes: intervention.notes || null,
        evidenceAvailable: Boolean(intervention.notes),
        evidenceNote: intervention.notes ? 'Free-text intervention notes are the only outcome evidence stored by the current model.' : 'No outcome or evidence notes are recorded.',
      } : null,
      assessmentEvidence: goals
        .filter((goal) => goal.metric === 'assessment_percentage')
        .map((goal) => ({ goal: goal.description, metric: goal.metric, evidence: goal.currentEvidence })),
      assessmentLinkNote: 'The current plan model stores linked assignments and activities, but no assessment IDs. Assessment goal snapshots are shown as evidence; no assessment is represented as directly linked.',
      reviewHistory,
      latestProgressEvidence: latestEvidence(plan.goals),
    }
  },

  async interventions(auth: Auth, query: Query = {}) {
    const filter = await interventionFilter(auth, query)
    const { page, limit, skip } = pagination(query)
    const [rows, total] = await Promise.all([
      AcademicIntervention.find(filter).sort({ reviewAt: 1, _id: 1 }).skip(skip).limit(limit).lean(),
      AcademicIntervention.countDocuments(filter),
    ])
    const studentIds = rows.flatMap((row) => row.studentId ? [row.studentId] : [])
    const teacherIds = rows.flatMap((row) => [row.teacherId || row.createdBy])
    const [students, teachers] = await Promise.all([
      studentIds.length ? Student.find({ schoolId: oid(auth.schoolId), _id: { $in: studentIds } }).select('_id fullName grade className').lean() : Promise.resolve([]),
      teacherIds.length ? Teacher.find({ schoolId: oid(auth.schoolId), _id: { $in: teacherIds } }).select('_id name').lean() : Promise.resolve([]),
    ])
    const studentById = new Map(students.map((student) => [student._id.toString(), student]))
    const teacherById = new Map(teachers.map((teacher) => [teacher._id.toString(), teacher]))
    const visibleRows = rows.flatMap((row) => {
      const student = row.studentId ? studentById.get(row.studentId.toString()) : null
      if (row.studentId && !student) return []
      const responsibleId = (row.teacherId || row.createdBy).toString()
      const teacher = teacherById.get(responsibleId)
      return [{
        id: row._id.toString(),
        student: student ? { id: student._id.toString(), name: student.fullName, grade: student.grade, className: student.className || null } : null,
        grade: student?.grade ?? row.grade ?? null,
        className: student?.className || row.className || null,
        teacher: teacher ? { id: teacher._id.toString(), name: teacher.name } : null,
        concern: row.concern,
        objectives: row.recommendedPractice,
        status: row.status,
        followUpAt: row.reviewAt,
        recordedOutcomeOrNotes: row.notes || null,
        evidenceAvailable: Boolean(row.notes),
        evidenceNote: row.notes ? 'Free-text intervention notes are the only outcome evidence stored by the current model.' : 'No outcome or evidence notes are recorded.',
        updatedAt: row.updatedAt,
      }]
    })
    return { rows: visibleRows, pagination: { page, limit, total, pages: Math.ceil(total / limit) } }
  },

  async exportCsv(auth: Auth, query: Query = {}) {
    const kind = text(query, 'kind', 40) || 'plans'
    if (!['plans', 'interventions', 'overdue_reviews', 'goal_progress'].includes(kind)) {
      throw ApiError.badRequest('Export kind must be plans, interventions, overdue_reviews, or goal_progress')
    }
    const commonQuery = {
      grade: query.grade,
      className: query.className,
      teacherId: query.teacherId,
      search: query.search,
      from: query.from,
      to: query.to,
    }
    const output: unknown[][] = []
    let header: string[]
    if (kind === 'interventions') {
      header = ['Student', 'Grade', 'Section', 'Responsible teacher', 'Concern', 'Recommended practice', 'Status', 'Follow-up date', 'Recorded outcome / notes']
      const filter = await interventionFilter(auth, { ...commonQuery, status: query.status, reviewStatus: query.reviewStatus })
      const rows = await AcademicIntervention.find(filter).sort({ reviewAt: 1, _id: 1 }).limit(2001).lean()
      if (rows.length > 2000) throw ApiError.badRequest('Narrow the filters to export at most 2,000 interventions')
      const [students, teachers] = await Promise.all([
        Student.find({ schoolId: oid(auth.schoolId), _id: { $in: rows.flatMap((row) => row.studentId ? [row.studentId] : []) } }).select('_id fullName grade className').lean(),
        Teacher.find({ schoolId: oid(auth.schoolId), _id: { $in: rows.flatMap((row) => [row.teacherId || row.createdBy]) } }).select('_id name').lean(),
      ])
      const studentById = new Map(students.map((student) => [student._id.toString(), student]))
      const teacherById = new Map(teachers.map((teacher) => [teacher._id.toString(), teacher]))
      for (const row of rows) {
        const student = row.studentId ? studentById.get(row.studentId.toString()) : null
        if (row.studentId && !student) continue
        const teacher = teacherById.get((row.teacherId || row.createdBy).toString())
        output.push([
          student?.fullName || 'Class intervention', student?.grade ?? row.grade ?? '',
          student?.className || row.className || '', teacher?.name || 'Unassigned',
          row.concern, row.recommendedPractice, row.status, row.reviewAt, row.notes || '',
        ])
      }
    } else {
      const filter = await planFilter(auth, {
        ...commonQuery,
        status: kind === 'overdue_reviews' ? 'active,under_review' : query.status,
        goalStatus: query.goalStatus,
        reviewStatus: kind === 'overdue_reviews' ? 'overdue' : query.reviewStatus,
        interventionStatus: query.interventionStatus,
      })
      header = kind === 'goal_progress'
        ? ['Student', 'Grade', 'Section', 'Responsible teacher', 'Plan', 'Goal', 'Skill', 'Goal status', 'Metric', 'Target', 'Baseline', 'Latest evidence', 'Progress percent']
        : ['Student', 'Grade', 'Section', 'Responsible teacher', 'Plan', 'Plan status', 'Start date', 'Review date', 'Target date', 'Goal count', 'Achieved goals']
      const rows = await PersonalizedLearningPlan.find(filter).sort({ reviewAt: 1, targetAt: 1, _id: 1 }).limit(2001).lean()
      if (rows.length > 2000) throw ApiError.badRequest('Narrow the filters to export at most 2,000 learning plans')
      const [students, teachers] = await Promise.all([planStudents(auth, rows), planTeachers(auth, rows)])
      for (const plan of rows) {
        const student = students.get(plan.studentId.toString())
        const teacher = teachers.get(plan.teacherId.toString())
        if (!student || !teacher) continue
        if (kind === 'goal_progress') {
          for (const goal of plan.goals) {
            const evidence = goalEvidence(goal)
            output.push([
              student.fullName, student.grade, student.className || plan.className || '', teacher.name,
              plan.title, goal.description, goal.skill, goal.status, goal.metric, goal.targetValue ?? '',
              goal.baseline.value ?? '', evidence.value ?? '', goal.reviewHistory[goal.reviewHistory.length - 1]?.progressPercent ?? '',
            ])
          }
        } else {
          output.push([
            student.fullName, student.grade, student.className || plan.className || '', teacher.name,
            plan.title, plan.status, plan.startAt, plan.reviewAt, plan.targetAt,
            plan.goals.length, plan.goals.filter((goal) => goal.status === 'achieved').length,
          ])
        }
      }
    }
    if (output.length > 5000) throw ApiError.badRequest('Narrow the filters to export at most 5,000 report rows')
    return `\uFEFF${[header, ...output].map(csvRow).join('')}`
  },
}
