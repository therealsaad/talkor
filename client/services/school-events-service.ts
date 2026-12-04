import { apiClient } from '@/lib/api-client'

export type SchoolEventCategory =
  | 'school_event'
  | 'examination'
  | 'holiday'
  | 'parent_teacher_meeting'

export interface SchoolEvent {
  id: string
  title: string
  description: string
  category: SchoolEventCategory
  startsAt: string
  endsAt: string
  targetGrades: number[]
  createdAt: string
  updatedAt: string
}

export interface SchoolEventInput {
  title: string
  description: string
  category: SchoolEventCategory
  startsAt: string
  endsAt: string
  targetGrades: number[]
}

export const schoolEventsService = {
  list(from: Date, to: Date): Promise<SchoolEvent[]> {
    const query = new URLSearchParams({
      from: from.toISOString(),
      to: to.toISOString(),
    })
    return apiClient<SchoolEvent[]>(`/schools/events?${query.toString()}`)
  },

  create(input: SchoolEventInput): Promise<SchoolEvent> {
    return apiClient<SchoolEvent>('/schools/events', {
      method: 'POST',
      body: JSON.stringify(input),
    })
  },

  update(eventId: string, input: SchoolEventInput): Promise<SchoolEvent> {
    return apiClient<SchoolEvent>(`/schools/events/${encodeURIComponent(eventId)}`, {
      method: 'PATCH',
      body: JSON.stringify(input),
    })
  },

  delete(eventId: string): Promise<{ id: string; deleted: true }> {
    return apiClient<{ id: string; deleted: true }>(`/schools/events/${encodeURIComponent(eventId)}`, {
      method: 'DELETE',
    })
  },
}
