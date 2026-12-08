import { Types } from 'mongoose'
import { AcademicEvent } from '../models/AcademicEvent'
import { AcademicPeriod } from '../models/AcademicPeriod'
import { CurriculumMilestone } from '../models/CurriculumMilestone'
import { TeacherTeachingPlan } from '../models/TeacherTeachingPlan'
import { ApiError } from '../utils/ApiError'
import {
  getTeacherPortalContext,
  listPublishedCurriculum,
  requireAssignedClassroom,
  type TeacherPortalContext,
} from './teacher-portal.service'

type PlanInput = {
  classId: string
  sectionName?: string
  division?: 'A' | 'B' | 'C' | 'D'
  levelId?: string
  lessonId?: string
  periodId?: string
  title: string
  objective?: string
  notes?: string
  plannedAt: string
  durationMinutes: number
  status: 'draft' | 'scheduled'
}

type PlanUpdates = Partial<Pick<PlanInput,
  'title' | 'objective' | 'notes' | 'plannedAt' | 'durationMinutes'
>> & { status?: 'draft' | 'scheduled' | 'completed' | 'cancelled' }

function isDuplicateKey(error: unknown) {
  return typeof error === 'object' && error !== null && 'code' in error && error.code === 11000
}

function planView(plan: {
  _id: Types.ObjectId
  classId: Types.ObjectId
  grade: number
  className: string
  sectionName?: string
  division?: 'A' | 'B' | 'C' | 'D'
  levelId?: Types.ObjectId
  lessonId?: Types.ObjectId
  periodId?: Types.ObjectId
  title: string
  objective?: string
  notes?: string
  plannedAt: Date
  durationMinutes: number
  status: 'draft' | 'scheduled' | 'completed' | 'cancelled'
  createdAt: Date
  updatedAt: Date
}) {
  return {
    id: plan._id.toString(),
    classId: plan.classId.toString(),
    grade: plan.grade,
    className: plan.className,
    sectionName: plan.sectionName || null,
    division: plan.division || null,
    levelId: plan.levelId?.toString() || null,
    lessonId: plan.lessonId?.toString() || null,
    periodId: plan.periodId?.toString() || null,
    title: plan.title,
    objective: plan.objective || '',
    notes: plan.notes || '',
    plannedAt: plan.plannedAt,
    durationMinutes: plan.durationMinutes,
    status: plan.status,
    createdAt: plan.createdAt,
    updatedAt: plan.updatedAt,
  }
}

async function validateCurriculumReferences(
  context: TeacherPortalContext,
  classId: string,
  levelId?: string,
  lessonId?: string,
  division?: 'A' | 'B' | 'C' | 'D' | null,
) {
  if (!levelId && !lessonId) return {}
  const [curriculum] = await listPublishedCurriculum(context, classId, false, division || undefined)
  if (!curriculum) throw ApiError.forbidden('Curriculum is not available for this assigned classroom')
  const resolvedLevelId = levelId || curriculum.levels.find((candidate) =>
    candidate.lessons.some((lesson) => lesson.id === lessonId),
  )?.id
  const level = curriculum.levels.find((item) => item.id === resolvedLevelId)
  if (!level) throw ApiError.badRequest('Choose a published curriculum level for your assigned classroom')
  if (lessonId && !level.lessons.some((lesson) => lesson.id === lessonId)) {
    throw ApiError.badRequest('Choose a published lesson from the selected level')
  }
  return {
    levelId: new Types.ObjectId(level.id),
    ...(lessonId ? { lessonId: new Types.ObjectId(lessonId) } : {}),
  }
}

async function assertPeriod(schoolId: string, periodId?: string) {
  if (!periodId) return undefined
  const period = await AcademicPeriod.findOne({ _id: periodId, schoolId, status: 'active' }).select('_id').lean()
  if (!period) throw ApiError.badRequest('Choose an active academic period belonging to this school')
  return period._id
}

function eventClassroomKeys(
  event: {
    grades: number[]
    sections: Array<{ grade: number; className: string }>
    teacherIds: Types.ObjectId[]
  },
  context: TeacherPortalContext,
) {
  const teacherTarget = event.teacherIds.some((id) => id.toString() === context.teacherId)
  const audienceFree = event.grades.length === 0 && event.sections.length === 0 && event.teacherIds.length === 0
  const keys = new Set<string>()
  for (const classroom of context.classrooms) {
    const assignedSections = classroom.sectionName ? [classroom.sectionName] : classroom.sectionOptions
    const appliesToGrade = event.grades.includes(classroom.grade)
    if (teacherTarget || audienceFree || appliesToGrade) {
      if (assignedSections.length) {
        assignedSections.forEach((section) => keys.add(`${classroom.classId}::${section}`))
      } else {
        keys.add(`${classroom.classId}::`)
      }
    }
    for (const section of event.sections) {
      if (section.grade !== classroom.grade) continue
      if (classroom.sectionName && classroom.sectionName !== section.className) continue
      if (!classroom.sectionName && !classroom.sectionOptions.includes(section.className)) continue
      keys.add(`${classroom.classId}::${section.className}`)
    }
  }
  return [...keys]
}

function milestoneIsVisible(
  milestone: { grade: number; classId: Types.ObjectId; sectionName?: string },
  context: TeacherPortalContext,
) {
  return context.classrooms.some((classroom) =>
    classroom.classId === milestone.classId.toString() &&
    classroom.grade === milestone.grade &&
    (!milestone.sectionName || !classroom.sectionName || classroom.sectionName === milestone.sectionName),
  )
}

async function assertPeriodFilter(schoolId: string, periodId?: string) {
  if (!periodId) return undefined
  const period = await AcademicPeriod.findOne({ _id: periodId, schoolId }).select('_id').lean()
  if (!period) throw ApiError.notFound('Academic period not found')
  return period._id
}

export const TeacherPlanningService = {
  async listPlans(
    schoolId: string,
    teacherId: string,
    filters: { from?: string; to?: string; status?: 'draft' | 'scheduled' | 'completed' | 'cancelled' },
  ) {
    await getTeacherPortalContext(schoolId, teacherId)
    const query: Record<string, unknown> = { schoolId, teacherId }
    if (filters.from || filters.to) {
      const range: Record<string, Date> = {}
      if (filters.from) range.$gte = new Date(filters.from)
      if (filters.to) range.$lte = new Date(filters.to)
      query.plannedAt = range
    }
    if (filters.status) query.status = filters.status
    const plans = await TeacherTeachingPlan.find(query).sort({ plannedAt: 1, createdAt: -1 }).limit(200)
    return plans.map(planView)
  },

  async calendar(
    schoolId: string,
    teacherId: string,
    filters: { from: string; to: string; periodId?: string; status?: 'draft' | 'scheduled' | 'completed' | 'cancelled' },
  ) {
    const from = new Date(filters.from)
    const to = new Date(filters.to)
    if (to.getTime() - from.getTime() > 93 * 24 * 60 * 60 * 1000) {
      throw ApiError.badRequest('Choose a calendar range of 93 days or less')
    }
    const context = await getTeacherPortalContext(schoolId, teacherId)
    const periodId = await assertPeriodFilter(schoolId, filters.periodId)
    const periodScope = periodId ? { periodId } : {}
    const [plans, events, milestones, periods] = await Promise.all([
      TeacherTeachingPlan.find({
        schoolId,
        teacherId,
        plannedAt: { $gte: from, $lte: to },
        status: filters.status || { $ne: 'cancelled' },
        ...periodScope,
      }).sort({ plannedAt: 1 }).limit(300),
      AcademicEvent.find({
        schoolId,
        startsAt: { $lte: to },
        endsAt: { $gte: from },
        status: { $nin: ['archived', 'cancelled'] },
        ...periodScope,
      }).select('_id title description category startsAt endsAt allDay location status grades sections teacherIds periodId')
        .sort({ startsAt: 1 }).limit(500).lean(),
      context.classrooms.length
        ? CurriculumMilestone.find({
            schoolId,
            classId: { $in: context.classrooms.map((classroom) => new Types.ObjectId(classroom.classId)) },
            grade: { $in: [...new Set(context.classrooms.map((classroom) => classroom.grade))] },
            targetDate: { $gte: from, $lte: to },
            status: { $ne: 'cancelled' },
            ...periodScope,
          }).select('_id title description grade classId levelId lessonId sectionName targetDate periodId status')
            .sort({ targetDate: 1 }).limit(500).lean()
        : Promise.resolve([]),
      AcademicPeriod.find({ schoolId, status: 'active' }).select('_id label academicYear startDate endDate')
        .sort({ startDate: -1, label: 1 }).lean(),
    ])
    return {
      range: { from, to, periodId: periodId?.toString() || null },
      classrooms: context.classrooms,
      plans: plans.map(planView),
      events: events.map((event) => ({
        id: event._id.toString(),
        title: event.title,
        description: event.description || '',
        category: event.category,
        startsAt: event.startsAt,
        endsAt: event.endsAt,
        allDay: event.allDay,
        location: event.location || '',
        status: event.status,
        periodId: event.periodId?.toString() || null,
        classroomKeys: eventClassroomKeys(event, context),
      })).filter((event) => event.classroomKeys.length > 0),
      milestones: milestones.filter((item) => milestoneIsVisible(item, context)).map((item) => ({
        id: item._id.toString(),
        title: item.title,
        description: item.description || '',
        grade: item.grade,
        classId: item.classId.toString(),
        levelId: item.levelId?.toString() || null,
        lessonId: item.lessonId?.toString() || null,
        sectionName: item.sectionName || null,
        targetDate: item.targetDate,
        periodId: item.periodId?.toString() || null,
        status: item.status,
      })),
      periods: periods.map((period) => ({
        id: period._id.toString(),
        label: period.label,
        academicYear: period.academicYear,
        startDate: period.startDate,
        endDate: period.endDate,
      })),
    }
  },

  async createPlan(schoolId: string, teacherId: string, input: PlanInput) {
    const context = await getTeacherPortalContext(schoolId, teacherId)
    const classroom = await requireAssignedClassroom(context, input.classId, input.sectionName, input.division)
    const curriculum = await validateCurriculumReferences(
      context,
      classroom.classId,
      input.levelId,
      input.lessonId,
      classroom.selectedDivision,
    )
    const periodId = await assertPeriod(schoolId, input.periodId)
    const plan = await TeacherTeachingPlan.create({
      schoolId,
      teacherId,
      classId: classroom.classId,
      grade: classroom.grade,
      className: classroom.className,
      ...(classroom.selectedSectionName ? { sectionName: classroom.selectedSectionName } : {}),
      ...(classroom.selectedDivision ? { division: classroom.selectedDivision } : {}),
      ...curriculum,
      ...(periodId ? { periodId } : {}),
      title: input.title,
      objective: input.objective,
      notes: input.notes,
      plannedAt: new Date(input.plannedAt),
      durationMinutes: input.durationMinutes,
      status: input.status,
    })
    return planView(plan)
  },

  async updatePlan(schoolId: string, teacherId: string, id: string, updates: PlanUpdates) {
    const plan = await TeacherTeachingPlan.findOne({ _id: id, schoolId, teacherId })
    if (!plan) throw ApiError.notFound('Teaching plan not found')
    if (plan.status === 'cancelled') throw ApiError.conflict('Cancelled plans cannot be edited')
    if (plan.status === 'completed') throw ApiError.conflict('Completed plans cannot be edited')
    if (updates.status === 'draft' && plan.status !== 'draft') {
      throw ApiError.badRequest('A scheduled plan cannot be changed back to a draft')
    }
    if (updates.status === 'completed' && plan.status !== 'scheduled') {
      throw ApiError.badRequest('Only scheduled plans can be marked completed')
    }
    if (updates.status !== 'cancelled') {
      const context = await getTeacherPortalContext(schoolId, teacherId)
      await requireAssignedClassroom(context, plan.classId.toString(), plan.sectionName, plan.division)
    }
    if (updates.title !== undefined) plan.title = updates.title
    if (updates.objective !== undefined) plan.objective = updates.objective
    if (updates.notes !== undefined) plan.notes = updates.notes
    if (updates.plannedAt !== undefined) plan.plannedAt = new Date(updates.plannedAt)
    if (updates.durationMinutes !== undefined) plan.durationMinutes = updates.durationMinutes
    if (updates.status !== undefined) plan.status = updates.status
    try {
      await plan.save()
    } catch (error) {
      if (isDuplicateKey(error)) throw ApiError.conflict('This plan conflicts with an existing record')
      throw error
    }
    return planView(plan)
  },

  async deleteDraft(schoolId: string, teacherId: string, id: string) {
    await getTeacherPortalContext(schoolId, teacherId)
    const result = await TeacherTeachingPlan.deleteOne({ _id: id, schoolId, teacherId, status: 'draft' })
    if (result.deletedCount !== 1) {
      const existing = await TeacherTeachingPlan.exists({ _id: id, schoolId, teacherId })
      if (!existing) throw ApiError.notFound('Teaching plan not found')
      throw ApiError.conflict('Only draft plans can be deleted; cancel a scheduled plan instead')
    }
    return { id }
  },
}
