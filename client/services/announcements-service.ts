import { apiClient } from '@/lib/api-client'

export type AnnouncementAudience =
  | { type: 'all_teachers'; teacherIds?: never; grades?: never; classNames?: never; classroomIds?: never }
  | { type: 'selected_teachers'; teacherIds: string[] }
  | { type: 'grades'; grades: number[] }
  | { type: 'classrooms'; classroomIds: string[] }

export type AnnouncementRecord = {
  _id: string
  title: string
  message: string
  category: 'general' | 'academic' | 'curriculum' | 'assessment' | 'meeting' | 'event' | 'important'
  priority: 'normal' | 'important' | 'urgent'
  audience: AnnouncementAudience
  status: 'draft' | 'scheduled' | 'published' | 'archived'
  publishAt: string
  expiresAt?: string
  updatedAt: string
}

export type AnnouncementInput = {
  title: string
  message: string
  category: AnnouncementRecord['category']
  priority: AnnouncementRecord['priority']
  audience: AnnouncementAudience
  publishAt?: string
  expiresAt?: string
  status: 'draft' | 'scheduled' | 'published'
}

export type AnnouncementUpdateInput = Omit<Partial<AnnouncementInput>, 'status'> & {
  status?: 'draft' | 'scheduled'
}

function queryString(params: Record<string, string | number | undefined>) {
  const query = new URLSearchParams()
  for (const [key, value] of Object.entries(params)) if (value !== undefined && value !== '') query.set(key, String(value))
  const text = query.toString()
  return text ? `?${text}` : ''
}

export const announcementsService = {
  teacherOptions: () => apiClient<Array<{ id: string; name: string }>>('/school/announcements/options'),
  summary: () => apiClient<{
    total: number
    published: number
    scheduled: number
    draft: number
    archived: number
    readReceiptsAvailable: boolean
  }>('/school/announcements/summary'),
  list: (params: Record<string, string | number | undefined> = {}) =>
    apiClient<{ rows: AnnouncementRecord[]; pagination: { page: number; limit: number; total: number; pages: number } }>(`/school/announcements${queryString(params)}`),
  detail: (id: string) => apiClient<AnnouncementRecord>(`/school/announcements/${encodeURIComponent(id)}`),
  create: (input: AnnouncementInput) => apiClient<AnnouncementRecord>('/school/announcements', { method: 'POST', body: JSON.stringify(input) }),
  update: (id: string, input: AnnouncementUpdateInput) => apiClient<AnnouncementRecord>(`/school/announcements/${encodeURIComponent(id)}`, { method: 'PATCH', body: JSON.stringify(input) }),
  transition: (id: string, action: 'publish' | 'schedule' | 'archive' | 'cancel') =>
    apiClient<AnnouncementRecord>(`/school/announcements/${encodeURIComponent(id)}/transition`, { method: 'POST', body: JSON.stringify({ action }) }),
  deleteDraft: (id: string) =>
    apiClient<{ deleted: boolean }>(`/school/announcements/${encodeURIComponent(id)}`, { method: 'DELETE' }),
}
