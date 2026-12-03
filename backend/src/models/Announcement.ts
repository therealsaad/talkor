import { Document, Schema, Types, model } from 'mongoose'

export type AnnouncementStatus = 'draft' | 'scheduled' | 'published' | 'archived'
export type AnnouncementCategory = 'general' | 'academic' | 'curriculum' | 'assessment' | 'meeting' | 'event' | 'important'
export type AnnouncementPriority = 'normal' | 'important' | 'urgent'

export interface IAnnouncementAudience {
  type: 'all_teachers' | 'selected_teachers' | 'grades' | 'classrooms'
  teacherIds: Types.ObjectId[]
  grades: number[]
  classNames: string[]
  classroomIds: Types.ObjectId[]
}

export interface IAnnouncementReceipt {
  teacherId: Types.ObjectId
  acknowledgedAt: Date
}

export interface IAnnouncement extends Document {
  schoolId: Types.ObjectId
  title: string
  message: string
  category: AnnouncementCategory
  priority: AnnouncementPriority
  audience: IAnnouncementAudience
  status: AnnouncementStatus
  publishAt: Date
  expiresAt?: Date
  createdBy: Types.ObjectId
  updatedBy: Types.ObjectId
  receipts: IAnnouncementReceipt[]
  createdAt: Date
  updatedAt: Date
}

const audienceSchema = new Schema<IAnnouncementAudience>({
  type: { type: String, enum: ['all_teachers', 'selected_teachers', 'grades', 'classrooms'], required: true },
  teacherIds: [{ type: Schema.Types.ObjectId, ref: 'Teacher', default: [] }],
  grades: [{ type: Number, min: 0, max: 10, default: [] }],
  classNames: [{ type: String, trim: true, maxlength: 100, default: [] }],
  classroomIds: [{ type: Schema.Types.ObjectId, ref: 'CurriculumClass', default: [] }],
}, { _id: false })

const receiptSchema = new Schema<IAnnouncementReceipt>({
  teacherId: { type: Schema.Types.ObjectId, ref: 'Teacher', required: true },
  acknowledgedAt: { type: Date, required: true, default: Date.now },
}, { _id: false })

const announcementSchema = new Schema<IAnnouncement>({
  schoolId: { type: Schema.Types.ObjectId, ref: 'School', required: true, index: true },
  title: { type: String, required: true, trim: true, minlength: 3, maxlength: 160 },
  message: { type: String, required: true, trim: true, minlength: 1, maxlength: 10000 },
  category: { type: String, enum: ['general', 'academic', 'curriculum', 'assessment', 'meeting', 'event', 'important'], default: 'general', required: true },
  priority: { type: String, enum: ['normal', 'important', 'urgent'], default: 'normal', required: true },
  audience: { type: audienceSchema, required: true },
  status: { type: String, enum: ['draft', 'scheduled', 'published', 'archived'], default: 'draft', required: true, index: true },
  publishAt: { type: Date, required: true },
  expiresAt: Date,
  createdBy: { type: Schema.Types.ObjectId, required: true },
  updatedBy: { type: Schema.Types.ObjectId, required: true },
  receipts: { type: [receiptSchema], default: [] },
}, { timestamps: true })

announcementSchema.index({ schoolId: 1, status: 1, publishAt: 1 })
announcementSchema.index({ schoolId: 1, 'audience.teacherIds': 1, publishAt: 1 })
announcementSchema.index({ schoolId: 1, 'receipts.teacherId': 1 })

export const Announcement = model<IAnnouncement>('Announcement', announcementSchema)
