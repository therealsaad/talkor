import { Types } from 'mongoose'
import { TeacherResourceUsage } from '../models/TeacherResourceUsage'
import { ApiError } from '../utils/ApiError'
import {
  getTeacherPortalContext,
  listPublishedCurriculum,
  type PublishedLesson,
  type SafeTeachingActivity,
} from './teacher-portal.service'

type ResourceType = 'lesson' | 'activity'
type CollectionFilter = 'all' | 'favorites' | 'recent'

type ResourceItem = {
  resourceKey: string
  type: ResourceType
  title: string
  description: string
  grade: number
  classId: string
  className: string
  sectionName: string | null
  levelId: string
  levelNumber: number
  levelTitle: string
  lessonId: string
  lessonTitle: string
  activityId: string | null
  activityType: string | null
  activityStage: string | null
  teacherIntroduction: string
  teacherPrompt: string
  instruction: string
  prompt: string
  learningObjectives: string[]
  publicationStatus: 'published'
}

export type TeacherResourceReference = {
  resourceKey: string
  title: string
  category: ResourceType
  grade: number
  levelId: string
  levelNumber: number
  levelTitle: string
  lessonId: string
  lessonTitle: string
  publicationStatus: 'published'
  previewAvailable: true
  downloadAvailable: false
}

function isDuplicateKey(error: unknown) {
  return typeof error === 'object' && error !== null && 'code' in error && error.code === 11000
}

function baseResource(input: {
  type: ResourceType
  resourceKey: string
  title: string
  description: string
  grade: number
  classId: string
  className: string
  sectionName: string | null
  levelId: string
  levelNumber: number
  levelTitle: string
  lesson: PublishedLesson
  activity?: SafeTeachingActivity
  learningObjectives: string[]
}): ResourceItem {
  return {
    resourceKey: input.resourceKey,
    type: input.type,
    title: input.title,
    description: input.description,
    grade: input.grade,
    classId: input.classId,
    className: input.className,
    sectionName: input.sectionName,
    levelId: input.levelId,
    levelNumber: input.levelNumber,
    levelTitle: input.levelTitle,
    lessonId: input.lesson.id,
    lessonTitle: input.lesson.title,
    activityId: input.activity?.id || null,
    activityType: input.activity?.type || null,
    activityStage: input.activity?.stage || null,
    teacherIntroduction: input.lesson.teacherIntroduction,
    teacherPrompt: input.activity?.teacherPrompt || '',
    instruction: input.activity?.instruction || '',
    prompt: input.activity?.prompt || '',
    learningObjectives: input.learningObjectives,
    publicationStatus: 'published',
  }
}

function resourceReference(resource: ResourceItem): TeacherResourceReference {
  return {
    resourceKey: resource.resourceKey,
    title: resource.title,
    category: resource.type,
    grade: resource.grade,
    levelId: resource.levelId,
    levelNumber: resource.levelNumber,
    levelTitle: resource.levelTitle,
    lessonId: resource.lessonId,
    lessonTitle: resource.lessonTitle,
    publicationStatus: resource.publicationStatus,
    previewAvailable: true,
    downloadAvailable: false,
  }
}

function resourcesForCurriculum(curricula: Awaited<ReturnType<typeof listPublishedCurriculum>>) {
  const resources: ResourceItem[] = []
  for (const curriculum of curricula) {
    for (const level of curriculum.levels) {
      for (const lesson of level.lessons) {
        resources.push(baseResource({
          type: 'lesson',
          resourceKey: `lesson-${lesson.id}`,
          title: lesson.title,
          description: lesson.teacherIntroduction || lesson.subtitle,
          grade: level.grade,
          classId: curriculum.classroom.classId,
          className: curriculum.classroom.className,
          sectionName: curriculum.classroom.sectionName,
          levelId: level.id,
          levelNumber: level.number,
          levelTitle: level.title,
          lesson,
          learningObjectives: level.learningObjectives,
        }))
        for (const activity of lesson.activities || []) {
          resources.push(baseResource({
            type: 'activity',
            resourceKey: `activity-${activity.id}`,
            title: activity.title,
            description: activity.teacherPrompt || activity.instruction || activity.prompt,
            grade: level.grade,
            classId: curriculum.classroom.classId,
            className: curriculum.classroom.className,
            sectionName: curriculum.classroom.sectionName,
            levelId: level.id,
            levelNumber: level.number,
            levelTitle: level.title,
            lesson,
            activity,
            learningObjectives: level.learningObjectives,
          }))
        }
      }
    }
  }
  return resources
}

type ResourceFilters = {
  grade?: number
  levelId?: string
  lessonId?: string
  type: 'all' | ResourceType
  collection: CollectionFilter
  q?: string
  page: number
  limit: number
}

async function loadResources(schoolId: string, teacherId: string) {
  const context = await getTeacherPortalContext(schoolId, teacherId)
  const curricula = await listPublishedCurriculum(context, undefined, true)
  return resourcesForCurriculum(curricula)
}

async function findResource(schoolId: string, teacherId: string, resourceKey: string) {
  const resource = (await loadResources(schoolId, teacherId))
    .find((item) => item.resourceKey === resourceKey)
  if (!resource) throw ApiError.notFound('Published teaching resource not found')
  return resource
}

async function updateUsage(
  schoolId: string,
  teacherId: string,
  resourceKey: string,
  update: { favorite?: boolean; markUsed?: boolean },
) {
  const values: { favorite?: boolean; lastUsedAt?: Date } = {}
  if (update.favorite !== undefined) values.favorite = update.favorite
  if (update.markUsed) values.lastUsedAt = new Date()
  const operation: {
    $set: typeof values
    $inc?: { useCount: number }
    $setOnInsert?: { favorite: boolean }
  } = { $set: values }
  if (update.markUsed) operation.$inc = { useCount: 1 }
  if (update.favorite === undefined) operation.$setOnInsert = { favorite: false }
  try {
    const usage = await TeacherResourceUsage.findOneAndUpdate(
      { schoolId, teacherId, resourceKey },
      operation,
      { upsert: true, new: true, setDefaultsOnInsert: true },
    )
    if (!usage) throw ApiError.internal('Unable to update teaching resource activity')
    return usage
  } catch (error) {
    if (!isDuplicateKey(error)) throw error
    const usage = await TeacherResourceUsage.findOneAndUpdate(
      { schoolId, teacherId, resourceKey },
      operation,
      { new: true },
    )
    if (!usage) throw ApiError.internal('Unable to update teaching resource activity')
    return usage
  }
}

export const TeacherResourcesService = {
  async list(schoolId: string, teacherId: string, filters: ResourceFilters) {
    const [resources, usageRows] = await Promise.all([
      loadResources(schoolId, teacherId),
      TeacherResourceUsage.find({ schoolId, teacherId }).select('resourceKey favorite lastUsedAt useCount updatedAt').lean(),
    ])
    const usageByKey = new Map(usageRows.map((usage) => [usage.resourceKey, usage]))
    let items = resources.filter((resource) =>
      (filters.grade === undefined || resource.grade === filters.grade) &&
      (!filters.levelId || resource.levelId === filters.levelId) &&
      (!filters.lessonId || resource.lessonId === filters.lessonId) &&
      (filters.type === 'all' || resource.type === filters.type),
    )
    if (filters.collection === 'favorites') {
      items = items.filter((item) => usageByKey.get(item.resourceKey)?.favorite)
    } else if (filters.collection === 'recent') {
      items = items.filter((item) => usageByKey.get(item.resourceKey)?.lastUsedAt)
        .sort((left, right) =>
          (usageByKey.get(right.resourceKey)?.lastUsedAt?.getTime() || 0) -
          (usageByKey.get(left.resourceKey)?.lastUsedAt?.getTime() || 0),
        )
    }
    const query = filters.q?.toLocaleLowerCase()
    if (query) {
      items = items.filter((item) => [
        item.title, item.description, item.teacherIntroduction, item.teacherPrompt,
        item.instruction, item.prompt, item.levelTitle, ...item.learningObjectives,
      ].some((value) => value.toLocaleLowerCase().includes(query)))
    }
    if (filters.collection === 'favorites') {
      items.sort((left, right) =>
        (usageByKey.get(right.resourceKey)?.updatedAt?.getTime() || 0) -
        (usageByKey.get(left.resourceKey)?.updatedAt?.getTime() || 0),
      )
    } else if (filters.collection === 'all') {
      items.sort((left, right) => left.title.localeCompare(right.title))
    }
    const total = items.length
    const start = (filters.page - 1) * filters.limit
    return {
      items: items.slice(start, start + filters.limit).map((item) => {
        const usage = usageByKey.get(item.resourceKey)
        return {
          ...item,
          reference: resourceReference(item),
          favorite: usage?.favorite || false,
          lastUsedAt: usage?.lastUsedAt || null,
          useCount: usage?.useCount || 0,
        }
      }),
      total,
      page: filters.page,
      limit: filters.limit,
    }
  },

  async open(schoolId: string, teacherId: string, resourceKey: string) {
    const resource = await findResource(schoolId, teacherId, resourceKey)
    const usage = await updateUsage(schoolId, teacherId, resourceKey, { markUsed: true })
    return {
      ...resource,
      reference: resourceReference(resource),
      favorite: usage.favorite,
      lastUsedAt: usage.lastUsedAt || null,
      useCount: usage.useCount,
    }
  },

  async setFavorite(schoolId: string, teacherId: string, resourceKey: string, favorite: boolean) {
    await findResource(schoolId, teacherId, resourceKey)
    const usage = await updateUsage(schoolId, teacherId, resourceKey, { favorite })
    return { resourceKey, favorite: usage.favorite }
  },

  async reference(schoolId: string, teacherId: string, resourceKey: string) {
    return resourceReference(await findResource(schoolId, teacherId, resourceKey))
  },
}
