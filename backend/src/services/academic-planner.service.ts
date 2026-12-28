import { Types } from 'mongoose'
import { AcademicEvent, type AcademicEventCategory, type AcademicEventStatus } from '../models/AcademicEvent'
import { AcademicPeriod } from '../models/AcademicPeriod'
import { CurriculumMilestone } from '../models/CurriculumMilestone'
import { CurriculumClass } from '../models/CurriculumClass'
import { Level } from '../models/Level'
import { Lesson } from '../models/Lesson'
import { Student } from '../models/Student'
import { Teacher } from '../models/Teacher'
import { ApiError } from '../utils/ApiError'
import { csvRow } from './report-csv.service'

type PeriodInput = {
  label: string
  academicYear: string
  startDate: string
  endDate: string
  status?: 'active' | 'archived'
}

type EventInput = {
  title: string
  description?: string
  category: AcademicEventCategory
  startsAt: string
  endsAt: string
  allDay?: boolean
  location?: string
  status?: AcademicEventStatus
  periodId?: string
  grades?: number[]
  sections?: Array<{ grade: number; className: string }>
  teacherIds?: string[]
}

type MilestoneInput = {
  title: string
  description?: string
  grade: number
  levelId?: string
  lessonId?: string
  sectionName?: string
  targetDate: string
  periodId?: string
  status?: 'planned' | 'completed' | 'cancelled'
}

type EventUpdateInput = Partial<EventInput> & { periodId?: string | null }
type MilestoneUpdateInput = Partial<MilestoneInput> & {
  levelId?: string | null
  lessonId?: string | null
  sectionName?: string | null
  periodId?: string | null
}

function isDuplicateKey(error: unknown) {
  return typeof error === 'object' && error !== null && 'code' in error && error.code === 11000
}

function dateOnly(value: string) {
  return new Date(`${value}T00:00:00.000Z`)
}

function periodView(period: InstanceType<typeof AcademicPeriod>) {
  return {
    id: period._id.toString(),
    label: period.label,
    academicYear: period.academicYear,
    startDate: period.startDate.toISOString().slice(0, 10),
    endDate: period.endDate.toISOString().slice(0, 10),
    status: period.status,
    createdAt: period.createdAt,
    updatedAt: period.updatedAt,
  }
}

function eventView(event: InstanceType<typeof AcademicEvent>) {
  return {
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
    grades: event.grades,
    sections: event.sections,
    teacherIds: event.teacherIds.map(String),
    createdAt: event.createdAt,
    updatedAt: event.updatedAt,
  }
}

function milestoneView(milestone: InstanceType<typeof CurriculumMilestone>) {
  return {
    id: milestone._id.toString(),
    title: milestone.title,
    description: milestone.description || '',
    grade: milestone.grade,
    classId: milestone.classId.toString(),
    levelId: milestone.levelId?.toString() || null,
    lessonId: milestone.lessonId?.toString() || null,
    sectionName: milestone.sectionName || '',
    targetDate: milestone.targetDate.toISOString().slice(0, 10),
    periodId: milestone.periodId?.toString() || null,
    status: milestone.status,
    completedAt: milestone.completedAt || null,
    createdAt: milestone.createdAt,
    updatedAt: milestone.updatedAt,
  }
}

async function assertPeriod(schoolId: string, periodId?: string) {
  if (!periodId) return undefined
  const period = await AcademicPeriod.findOne({ _id: periodId, schoolId })
  if (!period) throw ApiError.badRequest('Select an academic period belonging to this school')
  return period
}

async function validateEventReferences(schoolId: string, input: EventInput) {
  const startsAt = new Date(input.startsAt)
  const endsAt = new Date(input.endsAt)
  if (startsAt.getTime() > endsAt.getTime()) {
    throw ApiError.badRequest('The event end must be at or after its start')
  }
  const grades = [...new Set(input.grades || [])]
  const sections = input.sections || []
  const teacherIds = [...new Set(input.teacherIds || [])]
  if (grades.length !== (input.grades || []).length || teacherIds.length !== (input.teacherIds || []).length) {
    throw ApiError.badRequest('Duplicate audience entries are not allowed')
  }
  const allGrades = [...new Set([...grades, ...sections.map((section) => section.grade)])]
  if (allGrades.length) {
    const activeClasses = await CurriculumClass.find({ grade: { $in: allGrades }, status: 'active' }).select('grade').lean()
    if (activeClasses.length !== allGrades.length) {
      throw ApiError.badRequest('One or more selected grades are unavailable')
    }
  }
  const uniqueSections = new Set(sections.map((section) => `${section.grade}:${section.className.trim().toLowerCase()}`))
  if (uniqueSections.size !== sections.length) throw ApiError.badRequest('Duplicate classroom audiences are not allowed')
  for (const section of sections) {
    const exists = await Student.exists({ schoolId, grade: section.grade, className: section.className.trim() })
    if (!exists) throw ApiError.badRequest(`Classroom "${section.className}" is not present in this school roster`)
  }
  if (teacherIds.length) {
    const teachers = await Teacher.find({
      _id: { $in: teacherIds },
      schoolId,
      status: 'active',
    }).select('_id').lean()
    if (teachers.length !== teacherIds.length) {
      throw ApiError.badRequest('Choose active teachers from this school')
    }
  }
  const period = await assertPeriod(schoolId, input.periodId)
  return { startsAt, endsAt, grades, sections, teacherIds, period }
}

async function resolveMilestoneReferences(schoolId: string, input: MilestoneInput) {
  const klass = await CurriculumClass.findOne({ grade: input.grade, status: 'active' }).select('_id grade').lean()
  if (!klass) throw ApiError.badRequest('The selected grade has no active curriculum class')
  let levelId: Types.ObjectId | undefined
  let lessonId: Types.ObjectId | undefined
  if (input.levelId) {
    const level = await Level.findOne({ _id: input.levelId, classId: klass._id }).select('_id').lean()
    if (!level) throw ApiError.badRequest('The selected level does not belong to this grade')
    levelId = level._id
  }
  if (input.lessonId) {
    const lesson = await Lesson.findById(input.lessonId).select('_id levelId').lean()
    if (!lesson) throw ApiError.badRequest('The selected lesson is unavailable')
    const lessonLevel = await Level.findOne({ _id: lesson.levelId, classId: klass._id }).select('_id').lean()
    if (!lessonLevel || (levelId && lesson.levelId.toString() !== levelId.toString())) {
      throw ApiError.badRequest('The selected lesson does not belong to the selected grade and level')
    }
    levelId = lesson.levelId
    lessonId = lesson._id
  }
  const sectionName = input.sectionName?.trim() || undefined
  if (sectionName && !await Student.exists({ schoolId, grade: input.grade, className: sectionName })) {
    throw ApiError.badRequest('The selected classroom is not present in this school roster')
  }
  const targetDate = dateOnly(input.targetDate)
  const period = await assertPeriod(schoolId, input.periodId)
  if (period && (targetDate < period.startDate || targetDate > period.endDate)) {
    throw ApiError.badRequest('The milestone target date must fall within its academic period')
  }
  return { klass, levelId, lessonId, sectionName, targetDate, period }
}

export const AcademicPlannerService = {
  async exportEventsCsv(schoolId: string, filters: {
    from?: string; to?: string; category?: AcademicEventCategory
    status?: AcademicEventStatus; periodId?: string
  }) {
    const events = await AcademicPlannerService.listEvents(schoolId, filters)
    let csv = csvRow(['Title', 'Category', 'Status', 'Starts At', 'Ends At', 'All Day', 'Location', 'Academic Period', 'Grades', 'Sections', 'Teachers'])
    for (const event of events) {
      csv += csvRow([
        event.title, event.category, event.status, event.startsAt.toISOString(), event.endsAt.toISOString(),
        event.allDay ? 'Yes' : 'No', event.location || '',
        event.periodId || '',
        event.grades.join('; '),
        event.sections.map((section) => `${section.grade}/${section.className}`).join('; '),
        event.teacherIds.join('; '),
      ])
    }
    return csv
  },
  async listPeriods(schoolId: string, filters: { status?: 'active' | 'archived'; academicYear?: string }) {
    const query: Record<string, unknown> = { schoolId }
    if (filters.status) query.status = filters.status
    if (filters.academicYear) query.academicYear = filters.academicYear
    const periods = await AcademicPeriod.find(query).sort({ startDate: -1, label: 1 })
    return periods.map(periodView)
  },

  async createPeriod(schoolId: string, actorId: string, input: PeriodInput) {
    const startDate = dateOnly(input.startDate)
    const endDate = dateOnly(input.endDate)
    if (startDate > endDate) throw ApiError.badRequest('The academic period end date must be on or after its start date')
    try {
      const period = await AcademicPeriod.create({
        schoolId,
        ...input,
        startDate,
        endDate,
        status: input.status || 'active',
        createdBy: actorId,
        updatedBy: actorId,
      })
      return periodView(period)
    } catch (error) {
      if (isDuplicateKey(error)) throw ApiError.conflict('An academic period with this label already exists for that school year')
      throw error
    }
  },

  async updatePeriod(schoolId: string, actorId: string, id: string, updates: Partial<PeriodInput>) {
    const period = await AcademicPeriod.findOne({ _id: id, schoolId })
    if (!period) throw ApiError.notFound('Academic period not found')
    const startDate = updates.startDate ? dateOnly(updates.startDate) : period.startDate
    const endDate = updates.endDate ? dateOnly(updates.endDate) : period.endDate
    if (startDate > endDate) throw ApiError.badRequest('The academic period end date must be on or after its start date')
    if (updates.label !== undefined) period.label = updates.label
    if (updates.academicYear !== undefined) period.academicYear = updates.academicYear
    period.startDate = startDate
    period.endDate = endDate
    if (updates.status !== undefined) period.status = updates.status
    period.updatedBy = new Types.ObjectId(actorId)
    try {
      await period.save()
      return periodView(period)
    } catch (error) {
      if (isDuplicateKey(error)) throw ApiError.conflict('An academic period with this label already exists for that school year')
      throw error
    }
  },

  async listEvents(schoolId: string, filters: {
    from?: string; to?: string; category?: AcademicEventCategory
    status?: AcademicEventStatus; periodId?: string
  }) {
    const query: Record<string, unknown> = { schoolId }
    const startsAt: Record<string, Date> = {}
    if (filters.to) startsAt.$lte = new Date(filters.to)
    if (Object.keys(startsAt).length) query.startsAt = startsAt
    if (filters.from) query.endsAt = { $gte: new Date(filters.from) }
    if (filters.category) query.category = filters.category
    query.status = filters.status || { $ne: 'archived' }
    if (filters.periodId) query.periodId = filters.periodId
    const events = await AcademicEvent.find(query).sort({ startsAt: 1, title: 1 })
    return events.map(eventView)
  },

  async createEvent(schoolId: string, actorId: string, input: EventInput) {
    const refs = await validateEventReferences(schoolId, input)
    const event = await AcademicEvent.create({
      schoolId,
      ...input,
      startsAt: refs.startsAt,
      endsAt: refs.endsAt,
      grades: refs.grades,
      sections: refs.sections,
      teacherIds: refs.teacherIds,
      periodId: refs.period?._id,
      status: input.status || 'scheduled',
      createdBy: actorId,
      updatedBy: actorId,
    })
    return eventView(event)
  },

  async updateEvent(schoolId: string, actorId: string, id: string, updates: EventUpdateInput) {
    const event = await AcademicEvent.findOne({ _id: id, schoolId })
    if (!event) throw ApiError.notFound('Academic event not found')
    const merged: EventInput = {
      title: updates.title ?? event.title,
      description: updates.description ?? event.description,
      category: updates.category ?? event.category,
      startsAt: updates.startsAt ?? event.startsAt.toISOString(),
      endsAt: updates.endsAt ?? event.endsAt.toISOString(),
      allDay: updates.allDay ?? event.allDay,
      location: updates.location ?? event.location,
      status: updates.status ?? event.status,
      periodId: Object.prototype.hasOwnProperty.call(updates, 'periodId')
        ? updates.periodId || undefined
        : event.periodId?.toString(),
      grades: updates.grades ?? event.grades,
      sections: updates.sections ?? event.sections,
      teacherIds: updates.teacherIds ?? event.teacherIds.map(String),
    }
    const refs = await validateEventReferences(schoolId, merged)
    event.set({
      ...merged,
      startsAt: refs.startsAt,
      endsAt: refs.endsAt,
      grades: refs.grades,
      sections: refs.sections,
      teacherIds: refs.teacherIds,
      periodId: refs.period?._id,
      updatedBy: actorId,
    })
    await event.save()
    return eventView(event)
  },

  async archiveEvent(schoolId: string, actorId: string, id: string) {
    const event = await AcademicEvent.findOneAndUpdate(
      { _id: id, schoolId },
      { $set: { status: 'archived', updatedBy: actorId } },
      { new: true, runValidators: true },
    )
    if (!event) throw ApiError.notFound('Academic event not found')
    return eventView(event)
  },

  async listMilestones(schoolId: string, filters: {
    grade?: number; className?: string; periodId?: string; status?: 'planned' | 'completed' | 'cancelled'
    from?: string; to?: string
  }) {
    const query: Record<string, unknown> = { schoolId }
    if (filters.grade !== undefined) query.grade = filters.grade
    if (filters.periodId) query.periodId = filters.periodId
    if (filters.status) query.status = filters.status
    if (filters.className) query.sectionName = filters.className
    if (filters.from || filters.to) {
      if (filters.from && filters.to && dateOnly(filters.from) > dateOnly(filters.to)) {
        throw ApiError.badRequest('Milestone date range is invalid')
      }
      const targetDate: Record<string, Date> = {}
      if (filters.from) targetDate.$gte = dateOnly(filters.from)
      if (filters.to) targetDate.$lte = dateOnly(filters.to)
      query.targetDate = targetDate
    }
    const milestones = await CurriculumMilestone.find(query).sort({ targetDate: 1, grade: 1, title: 1 })
    return milestones.map(milestoneView)
  },

  async createMilestone(schoolId: string, actorId: string, input: MilestoneInput) {
    const refs = await resolveMilestoneReferences(schoolId, input)
    const status = input.status || 'planned'
    const milestone = await CurriculumMilestone.create({
      schoolId,
      ...input,
      classId: refs.klass._id,
      levelId: refs.levelId,
      lessonId: refs.lessonId,
      sectionName: refs.sectionName,
      targetDate: refs.targetDate,
      periodId: refs.period?._id,
      status,
      completedAt: status === 'completed' ? new Date() : undefined,
      createdBy: actorId,
      updatedBy: actorId,
    })
    return milestoneView(milestone)
  },

  async updateMilestone(schoolId: string, actorId: string, id: string, updates: MilestoneUpdateInput) {
    const milestone = await CurriculumMilestone.findOne({ _id: id, schoolId })
    if (!milestone) throw ApiError.notFound('Curriculum milestone not found')
    const merged: MilestoneInput = {
      title: updates.title ?? milestone.title,
      description: updates.description ?? milestone.description,
      grade: updates.grade ?? milestone.grade,
      levelId: Object.prototype.hasOwnProperty.call(updates, 'levelId')
        ? updates.levelId || undefined
        : milestone.levelId?.toString(),
      lessonId: Object.prototype.hasOwnProperty.call(updates, 'lessonId')
        ? updates.lessonId || undefined
        : Object.prototype.hasOwnProperty.call(updates, 'levelId') && !updates.levelId
          ? undefined
          : milestone.lessonId?.toString(),
      sectionName: Object.prototype.hasOwnProperty.call(updates, 'sectionName')
        ? updates.sectionName || undefined
        : milestone.sectionName,
      targetDate: updates.targetDate ?? milestone.targetDate.toISOString().slice(0, 10),
      periodId: Object.prototype.hasOwnProperty.call(updates, 'periodId')
        ? updates.periodId || undefined
        : milestone.periodId?.toString(),
      status: updates.status ?? milestone.status,
    }
    const refs = await resolveMilestoneReferences(schoolId, merged)
    const status = merged.status || milestone.status
    milestone.set({
      ...merged,
      classId: refs.klass._id,
      levelId: refs.levelId,
      lessonId: refs.lessonId,
      sectionName: refs.sectionName,
      targetDate: refs.targetDate,
      periodId: refs.period?._id,
      status,
      completedAt: status === 'completed'
        ? milestone.completedAt || new Date()
        : undefined,
      updatedBy: actorId,
    })
    await milestone.save()
    return milestoneView(milestone)
  },

  async cancelMilestone(schoolId: string, actorId: string, id: string) {
    const milestone = await CurriculumMilestone.findOne({ _id: id, schoolId })
    if (!milestone) throw ApiError.notFound('Curriculum milestone not found')
    if (milestone.status === 'completed') {
      throw ApiError.conflict('A completed milestone cannot be removed; update its status explicitly if correction is required')
    }
    milestone.status = 'cancelled'
    milestone.updatedBy = new Types.ObjectId(actorId)
    await milestone.save()
    return milestoneView(milestone)
  },
}
