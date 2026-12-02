
import { Request, Response } from 'express'
import { catchAsync } from '../utils/catchAsync'
import { ok } from '../utils/ApiResponse'
import { ApiError } from '../utils/ApiError'

import { CurriculumClass } from '../models/CurriculumClass'
import { Level } from '../models/Level'
import { Lesson } from '../models/Lesson'
import { Activity } from '../models/Activity'

export const CurriculumReadinessController = {
  grade: catchAsync(async (req: Request, res: Response) => {
    const grade = Number(req.params.grade)

    if (!Number.isInteger(grade) || grade < 0 || grade > 10) {
      throw ApiError.badRequest('Grade must be between 0 and 10')
    }

    if (!req.auth ||
        !['SCHOOL_ADMIN', 'TEACHER'].includes(req.auth.role)) {
      throw ApiError.forbidden()
    }

    if (req.auth.role === 'TEACHER' && grade === 0) {
      throw ApiError.forbidden('KG preview is restricted to school administrators')
    }

    const klass = await CurriculumClass.findOne({ grade })
      .select('_id name grade status')
      .lean()

    if (!klass) {
      return ok(res, {
        grade,
        curriculumClass: null,
        readOnly: true,
        summary: {
          total: 0,
          published: 0,
          upcoming: 0,
          archived: 0,
          draft: 0,
          needsReview: 0,
        },
        levels: [],
      })
    }

    const levels = await Level.find({ classId: klass._id })
      .select(
        '_id number title order status availability curriculumVersion'
      )
      .sort({ order: 1 })
      .lean()

    const lessons = await Lesson.find({
      levelId: { $in: levels.map(level => level._id) },
    })
      .select('_id levelId title status')
      .lean()

    const activities = await Activity.find({
      lessonId: { $in: lessons.map(lesson => lesson._id) },
    })
      .select('_id lessonId status')
      .lean()

    const lessonsByLevel = new Map<string, typeof lessons>()
    const activeActivitiesByLesson = new Map<string, number>()

    for (const lesson of lessons) {
      const key = String(lesson.levelId)
      const current = lessonsByLevel.get(key) ?? []
      current.push(lesson)
      lessonsByLevel.set(key, current)
    }

    for (const activity of activities) {
      if (activity.status !== 'active') continue

      const key = String(activity.lessonId)
      activeActivitiesByLesson.set(
        key,
        (activeActivitiesByLesson.get(key) ?? 0) + 1
      )
    }

    const rows = levels.map(level => {
      const levelLessons =
        lessonsByLevel.get(String(level._id)) ?? []

      const activeLessons = levelLessons.filter(
        lesson => lesson.status === 'active'
      )

      const activeActivities = activeLessons.reduce(
        (sum, lesson) =>
          sum + (activeActivitiesByLesson.get(String(lesson._id)) ?? 0),
        0
      )

      const issues: string[] = []

      if (klass.status !== 'active') {
        issues.push('Curriculum class is not active')
      }

      if (activeLessons.length === 0) {
        issues.push('No active lessons available')
      }

      for (const lesson of activeLessons) {
        if (!activeActivitiesByLesson.get(String(lesson._id))) {
          issues.push(`Lesson "${lesson.title}" has no active activities`)
        }
      }

      const databasePublished =
        klass.status === 'active' &&
        level.status === 'active' &&
        level.availability === 'PUBLISHED'

      return {
        id: String(level._id),
        number: level.number,
        title: level.title,
        curriculumVersion: level.curriculumVersion,
        status: level.status,
        availability: level.availability,
        databasePublished,
        contentReady: issues.length === 0,
        totalLessons: levelLessons.length,
        activeLessons: activeLessons.length,
        activeActivities,
        issues,
      }
    })

    res.setHeader('Cache-Control', 'private, no-store')

    return ok(res, {
      grade,
      curriculumClass: {
        id: String(klass._id),
        name: klass.name,
        status: klass.status,
      },
      readOnly: true,
      summary: {
        total: rows.length,
        published: rows.filter(row => row.databasePublished).length,
        upcoming: rows.filter(
          row => row.availability === 'UPCOMING'
        ).length,
        archived: rows.filter(
          row => row.availability === 'ARCHIVED'
        ).length,
        draft: rows.filter(row => row.status === 'draft').length,
        needsReview: rows.filter(row => !row.contentReady).length,
      },
      levels: rows,
      note:
        'Database publication status is not a guarantee of student unlock. ' +
        'Formal release checks and educator approvals must be respected.',
    })
  }),
}
