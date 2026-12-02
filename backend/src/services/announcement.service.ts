import { Types } from 'mongoose'
import { Announcement } from '../models/Announcement'
import { Teacher } from '../models/Teacher'
import type { IAnnouncementAudience } from '../models/Announcement'
import { ApiError } from '../utils/ApiError'

function oid(value: string) {
  if (!Types.ObjectId.isValid(value)) throw ApiError.badRequest('Invalid identifier')
  return new Types.ObjectId(value)
}

async function validateAudience(schoolId: string, audience: Record<string, unknown>) {
  if (audience.type === 'selected_teachers') {
    const ids = audience.teacherIds as string[]
    const count = await Teacher.countDocuments({ schoolId: oid(schoolId), _id: { $in: ids.map(oid) }, status: 'active' })
    if (count !== ids.length) throw ApiError.badRequest('One or more selected teachers are not active in this school')
  }
  if (audience.type === 'grades') {
    const grades = audience.grades as number[]
    const count = await Teacher.countDocuments({ schoolId: oid(schoolId), assignedClasses: { $elemMatch: { grade: { $in: grades } } }, status: 'active' })
    if (!count) throw ApiError.badRequest('No active teachers are assigned to the selected grades')
  }
  if (audience.type === 'classrooms') {
    const ids = audience.classroomIds as string[]
    const count = await Teacher.countDocuments({
      schoolId: oid(schoolId),
      assignedClasses: { $elemMatch: { classId: { $in: ids.map(oid) } } },
      status: 'active',
    })
    if (!count) throw ApiError.badRequest('No active teachers are assigned to the selected classrooms')
  }
}

function convertsAudience(audience: Record<string, unknown>): IAnnouncementAudience {
  return {
    type: audience.type as IAnnouncementAudience['type'],
    teacherIds: ((audience.teacherIds || []) as string[]).map(oid),
    grades: (audience.grades || []) as number[],
    classNames: (audience.classNames || []) as string[],
    classroomIds: ((audience.classroomIds || []) as string[]).map(oid),
  }
}

export const AnnouncementService = {
  async summary(schoolId: string) {
    const rows = await Announcement.aggregate([
      { $match: { schoolId: oid(schoolId) } },
      { $group: { _id: '$status', count: { $sum: 1 } } },
    ])
    const counts = Object.fromEntries(rows.map((row) => [row._id, row.count]))
    return {
      total: rows.reduce((sum, row) => sum + row.count, 0),
      published: counts.published || 0,
      scheduled: counts.scheduled || 0,
      draft: counts.draft || 0,
      archived: counts.archived || 0,
      readReceiptsAvailable: false,
    }
  },

  async list(schoolId: string, query: Record<string, unknown>) {
    const filter: Record<string, unknown> = { schoolId: oid(schoolId) }
    if (query.status) filter.status = query.status
    if (query.search) filter.title = { $regex: String(query.search).slice(0, 200).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), $options: 'i' }
    const page = Number(query.page || 1)
    const limit = Number(query.limit || 25)
    const [rows, total] = await Promise.all([
      Announcement.find(filter).sort({ publishAt: -1, updatedAt: -1 }).skip((page - 1) * limit).limit(limit).lean(),
      Announcement.countDocuments(filter),
    ])
    return { rows, pagination: { page, limit, total, pages: Math.ceil(total / limit) } }
  },

  async create(schoolId: string, userId: string, body: Record<string, unknown>) {
    await validateAudience(schoolId, body.audience as Record<string, unknown>)
    const requestedStatus = body.status as 'draft' | 'scheduled' | 'published'
    const publishAt = body.publishAt ? new Date(String(body.publishAt)) : new Date()
    if (!Number.isFinite(publishAt.getTime())) throw ApiError.badRequest('Publication date is invalid')
    if (body.expiresAt && new Date(String(body.expiresAt)) <= publishAt) throw ApiError.badRequest('Expiry must be later than publication')
    let status = requestedStatus
    if (status === 'scheduled' && publishAt <= new Date()) status = 'published'
    if (status === 'published') status = 'published'
    const row = await Announcement.create({
      schoolId: oid(schoolId),
      title: body.title,
      message: body.message,
      category: body.category,
      priority: body.priority,
      audience: convertsAudience(body.audience as Record<string, unknown>),
      status,
      publishAt,
      expiresAt: body.expiresAt ? new Date(String(body.expiresAt)) : undefined,
      createdBy: oid(userId),
      updatedBy: oid(userId),
    })
    return row
  },

  async update(schoolId: string, userId: string, id: string, body: Record<string, unknown>) {
    const row = await Announcement.findOne({ _id: oid(id), schoolId: oid(schoolId) })
    if (!row) throw ApiError.notFound('Announcement not found')
    if (row.status === 'published' || row.status === 'archived') throw ApiError.badRequest('Only drafts and scheduled announcements can be edited')
    if (body.audience) await validateAudience(schoolId, body.audience as Record<string, unknown>)
    for (const key of ['title', 'message', 'category', 'priority'] as const) {
      if (body[key] !== undefined) (row as unknown as Record<string, unknown>)[key] = body[key]
    }
    if (body.audience) row.audience = convertsAudience(body.audience as Record<string, unknown>)
    if (body.publishAt) row.publishAt = new Date(String(body.publishAt))
    if (body.expiresAt) row.expiresAt = new Date(String(body.expiresAt))
    if (body.status) row.status = body.status as 'draft' | 'scheduled' | 'published'
    row.updatedBy = oid(userId)
    await row.save()
    return row
  },

  async transition(schoolId: string, id: string, action: 'publish' | 'schedule' | 'archive' | 'cancel') {
    const row = await Announcement.findOne({ _id: oid(id), schoolId: oid(schoolId) })
    if (!row) throw ApiError.notFound('Announcement not found')
    if (action === 'publish') {
      row.status = 'published'
      row.publishAt = new Date()
    } else if (action === 'schedule') {
      if (row.publishAt <= new Date()) throw ApiError.badRequest('Scheduled publication must be in the future')
      row.status = 'scheduled'
    } else if (action === 'cancel') {
      if (row.status !== 'scheduled') throw ApiError.badRequest('Only scheduled announcements can be cancelled')
      row.status = 'draft'
    } else {
      row.status = 'archived'
    }
    await row.save()
    return row
  },

  async eligibleForTeacher(schoolId: string, teacherId: string) {
    const teacher = await Teacher.findOne({ _id: oid(teacherId), schoolId: oid(schoolId), status: 'active' }).lean()
    if (!teacher) throw ApiError.forbidden('Teacher account is not active in this school')
    const now = new Date()
    const rows = await Announcement.find({
      schoolId: oid(schoolId),
      $or: [{ status: 'published' }, { status: 'scheduled', publishAt: { $lte: now } }],
      publishAt: { $lte: now },
      $and: [
        { $or: [{ expiresAt: { $exists: false } }, { expiresAt: null }, { expiresAt: { $gt: now } }] },
        { $or: [
          { 'audience.type': 'all_teachers' },
          { 'audience.type': 'selected_teachers', 'audience.teacherIds': teacher._id },
          { 'audience.type': 'grades', 'audience.grades': { $in: teacher.assignedClasses.map((item) => item.grade) } },
          { 'audience.type': 'classrooms', 'audience.classroomIds': { $in: teacher.assignedClasses.map((item) => item.classId) } },
        ] },
      ],
    }).sort({ publishAt: -1 }).lean()
    return rows.map((row) => ({
      id: row._id.toString(),
      title: row.title,
      message: row.message,
      category: row.category,
      priority: row.priority,
      publishAt: row.publishAt,
      expiresAt: row.expiresAt || null,
      acknowledged: row.receipts.some((receipt) => String(receipt.teacherId) === teacherId),
    }))
  },

  async acknowledge(schoolId: string, teacherId: string, id: string) {
    const eligible = await AnnouncementService.eligibleForTeacher(schoolId, teacherId)
    if (!eligible.some((row) => row.id === id)) throw ApiError.notFound('Announcement not available')
    const result = await Announcement.updateOne(
      { _id: oid(id), schoolId: oid(schoolId), 'receipts.teacherId': { $ne: oid(teacherId) } },
      { $push: { receipts: { teacherId: oid(teacherId), acknowledgedAt: new Date() } } },
    )
    if (!result.matchedCount) throw ApiError.notFound('Announcement not available')
    return { acknowledged: true }
  },
}
