import { Types } from 'mongoose'
import { SchoolEvent, type ISchoolEvent, type SchoolEventCategory } from '../models/SchoolEvent'
import { ApiError } from '../utils/ApiError'

export interface SchoolEventInput {
  title: string
  description: string
  category: SchoolEventCategory
  startsAt: string
  endsAt: string
  targetGrades: number[]
}

function toResponse(event: ISchoolEvent) {
  return {
    id: event._id.toString(),
    title: event.title,
    description: event.description,
    category: event.category,
    startsAt: event.startsAt,
    endsAt: event.endsAt,
    targetGrades: event.targetGrades,
    createdAt: event.createdAt,
    updatedAt: event.updatedAt,
  }
}

function assertEventId(eventId: string) {
  if (!Types.ObjectId.isValid(eventId)) throw ApiError.notFound('School event not found')
}

export const SchoolEventsService = {
  async list(schoolId: string, from: Date, to: Date) {
    const events = await SchoolEvent.find({
      schoolId,
      startsAt: { $lt: to },
      endsAt: { $gte: from },
    }).sort({ startsAt: 1, title: 1 }).exec()
    return events.map(toResponse)
  },

  async create(schoolId: string, input: SchoolEventInput) {
    const event = await SchoolEvent.create({
      schoolId,
      ...input,
      startsAt: new Date(input.startsAt),
      endsAt: new Date(input.endsAt),
    })
    return toResponse(event)
  },

  async update(schoolId: string, eventId: string, input: SchoolEventInput) {
    assertEventId(eventId)
    const event = await SchoolEvent.findOneAndUpdate(
      { _id: eventId, schoolId },
      {
        ...input,
        startsAt: new Date(input.startsAt),
        endsAt: new Date(input.endsAt),
      },
      { new: true, runValidators: true },
    )
    if (!event) throw ApiError.notFound('School event not found')
    return toResponse(event)
  },

  async delete(schoolId: string, eventId: string) {
    assertEventId(eventId)
    const event = await SchoolEvent.findOneAndDelete({ _id: eventId, schoolId })
    if (!event) throw ApiError.notFound('School event not found')
    return { id: event._id.toString(), deleted: true as const }
  },
}
