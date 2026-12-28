import { Types } from 'mongoose'
import { Activity } from '../models/Activity'
import { AcademicPeriod } from '../models/AcademicPeriod'
import { CurriculumClass } from '../models/CurriculumClass'
import { CurriculumMilestone } from '../models/CurriculumMilestone'
import { Lesson } from '../models/Lesson'
import { Level } from '../models/Level'
import { Student } from '../models/Student'
import { Teacher } from '../models/Teacher'
import { TeacherTeachingSession } from '../models/TeacherTeachingSession'
import { LearningProgressService, type LearningProgressFilters } from './learning-progress.service'
import { ApiError } from '../utils/ApiError'
import { csvRow } from './report-csv.service'

type Filters = { grade?: number; className?: string; periodId?: string }

async function selectedPeriod(schoolId: string, periodId?: string) {
  if (!periodId) return undefined
  const period = await AcademicPeriod.findOne({ _id: periodId, schoolId }).lean()
  if (!period) throw ApiError.notFound('Academic period not found')
  return period
}

function progressFilters(filters: Filters, period?: { startDate: Date; endDate: Date }): LearningProgressFilters {
  const endOfPeriod = period
    ? new Date(period.endDate.getTime() + 24 * 60 * 60 * 1000 - 1)
    : undefined
  return {
    ...(filters.grade !== undefined ? { grade: filters.grade } : {}),
    ...(filters.className ? { className: filters.className } : {}),
    ...(period ? { from: period.startDate, to: endOfPeriod } : {}),
  }
}

function completedSessionDateFilter(period?: { startDate: Date; endDate: Date }) {
  if (!period) return {}
  return {
    completedAt: {
      $gte: period.startDate,
      $lte: new Date(period.endDate.getTime() + 24 * 60 * 60 * 1000 - 1),
    },
  }
}

export const CurriculumMonitoringService = {
  async exportCsv(schoolId: string, filters: { grade?: number; className?: string; periodId?: string }) {
    const overview = await CurriculumMonitoringService.overview(schoolId, filters)
    let csv = csvRow([
      'Grade', 'Classroom', 'Curriculum Status', 'Levels', 'Published Levels',
      'Draft Levels', 'Upcoming Levels', 'Archived Levels', 'Planned Milestones',
      'Teacher-Reported Sessions', 'Active Learners',
    ])
    for (const grade of overview.grades) {
      for (const classroom of grade.classrooms) {
        csv += csvRow([
          grade.grade,
          classroom.className || 'Unsectioned',
          grade.curriculumStatus,
          grade.curriculum.levels,
          grade.curriculum.publishedLevels,
          grade.curriculum.draftLevels,
          grade.curriculum.upcomingLevels,
          grade.curriculum.archivedLevels,
          grade.milestones.planned || 0,
          grade.teacherReportedSessions,
          classroom.activeStudentCount,
        ])
      }
      if (!grade.classrooms.length) {
        csv += csvRow([
          grade.grade, '', grade.curriculumStatus, grade.curriculum.levels,
          grade.curriculum.publishedLevels, grade.curriculum.draftLevels,
          grade.curriculum.upcomingLevels, grade.curriculum.archivedLevels,
          grade.milestones.planned || 0, grade.teacherReportedSessions, 0,
        ])
      }
    }
    return csv
  },
  async overview(schoolId: string, filters: Filters) {
    const period = await selectedPeriod(schoolId, filters.periodId)
    const [classes, sectionRows, levelRows, milestoneRows, deliveryRows, progress] = await Promise.all([
      CurriculumClass.find(filters.grade === undefined ? {} : { grade: filters.grade })
        .select('_id grade name status order').sort({ order: 1, grade: 1 }).lean(),
      Student.aggregate<{
        _id: { grade: number; className: string | null }
        total: number
        active: number
      }>([
        {
          $match: {
            schoolId: new Types.ObjectId(schoolId),
            ...(filters.grade !== undefined ? { grade: filters.grade } : {}),
            ...(filters.className ? { className: filters.className } : {}),
          },
        },
        {
          $group: {
            _id: { grade: '$grade', className: { $ifNull: ['$className', null] } },
            total: { $sum: 1 },
            active: { $sum: { $cond: [{ $eq: ['$status', 'active'] }, 1, 0] } },
          },
        },
        { $sort: { '_id.grade': 1, '_id.className': 1 } },
      ]),
      Level.aggregate<{
        _id: { classId: Types.ObjectId; status: string; availability: string }
        total: number
      }>([
        { $group: { _id: { classId: '$classId', status: '$status', availability: '$availability' }, total: { $sum: 1 } } },
      ]),
      CurriculumMilestone.aggregate<{
        _id: { grade: number; status: string }
        total: number
      }>([
        {
          $match: {
            schoolId: new Types.ObjectId(schoolId),
            ...(filters.grade !== undefined ? { grade: filters.grade } : {}),
            ...(filters.className ? { sectionName: filters.className } : {}),
            ...(period ? { periodId: period._id } : {}),
          },
        },
        { $group: { _id: { grade: '$grade', status: '$status' }, total: { $sum: 1 } } },
      ]),
      TeacherTeachingSession.aggregate<{ _id: number; total: number }>([
        {
          $match: {
            schoolId: new Types.ObjectId(schoolId),
            status: 'completed',
            reportedCoverage: true,
            ...(filters.grade !== undefined ? { grade: filters.grade } : {}),
            ...(filters.className ? { sectionName: filters.className } : {}),
            ...completedSessionDateFilter(period),
          },
        },
        { $group: { _id: '$grade', total: { $sum: 1 } } },
      ]),
      LearningProgressService.overview(
        { schoolId },
        progressFilters(filters, period),
      ),
    ])
    const levelsByClass = new Map<string, typeof levelRows>()
    for (const row of levelRows) {
      const key = row._id.classId.toString()
      levelsByClass.set(key, [...(levelsByClass.get(key) || []), row])
    }
    const sectionsByGrade = new Map<number, typeof sectionRows>()
    for (const row of sectionRows) {
      sectionsByGrade.set(row._id.grade, [...(sectionsByGrade.get(row._id.grade) || []), row])
    }
    const milestonesByGrade = new Map<number, typeof milestoneRows>()
    for (const row of milestoneRows) {
      milestonesByGrade.set(row._id.grade, [...(milestonesByGrade.get(row._id.grade) || []), row])
    }
    const deliveryByGrade = new Map(deliveryRows.map((item) => [item._id, item.total]))
    const gradeRows = classes.map((klass) => {
      const levelCounts = levelsByClass.get(klass._id.toString()) || []
      const classSections = sectionsByGrade.get(klass.grade) || []
      const milestoneCounts = milestonesByGrade.get(klass.grade) || []
      return {
        grade: klass.grade,
        classId: klass._id.toString(),
        className: klass.name,
        curriculumStatus: klass.status,
        curriculum: {
          levels: levelCounts.reduce((sum, item) => sum + item.total, 0),
          draftLevels: levelCounts.filter((item) => item._id.status === 'draft').reduce((sum, item) => sum + item.total, 0),
          activeLevels: levelCounts.filter((item) => item._id.status === 'active').reduce((sum, item) => sum + item.total, 0),
          publishedLevels: levelCounts.filter((item) => item._id.availability === 'PUBLISHED').reduce((sum, item) => sum + item.total, 0),
          upcomingLevels: levelCounts.filter((item) => item._id.availability === 'UPCOMING').reduce((sum, item) => sum + item.total, 0),
          archivedLevels: levelCounts.filter((item) => item._id.availability === 'ARCHIVED').reduce((sum, item) => sum + item.total, 0),
        },
        classrooms: classSections.map((section) => ({
          className: section._id.className,
          studentCount: section.total,
          activeStudentCount: section.active,
        })),
        milestones: Object.fromEntries(
          milestoneCounts.map((item) => [item._id.status, item.total]),
        ),
        teacherReportedSessions: deliveryByGrade.get(klass.grade) || 0,
      }
    })
    const milestoneFilter: Record<string, unknown> = {
      schoolId,
      status: 'planned',
      targetDate: { $gte: new Date() },
    }
    if (filters.grade !== undefined) milestoneFilter.grade = filters.grade
    if (filters.className) milestoneFilter.sectionName = filters.className
    if (period) milestoneFilter.periodId = period._id
    const upcomingMilestones = await CurriculumMilestone.find(milestoneFilter)
      .sort({ targetDate: 1 }).limit(12)
      .select('title grade sectionName targetDate levelId lessonId periodId')
      .lean()

    return {
      filters: {
        grade: filters.grade ?? null,
        className: filters.className ?? null,
        periodId: period?._id.toString() || null,
      },
      period: period ? {
        id: period._id.toString(),
        label: period.label,
        academicYear: period.academicYear,
        startDate: period.startDate.toISOString().slice(0, 10),
        endDate: period.endDate.toISOString().slice(0, 10),
      } : null,
      definitions: progress?.definitions || LearningProgressService.metricDefinitions,
      metrics: progress.metrics,
      gradeBreakdown: progress.gradeBreakdown,
      grades: gradeRows,
      upcomingMilestones: upcomingMilestones.map((item) => ({
        id: item._id.toString(),
        title: item.title,
        grade: item.grade,
        sectionName: item.sectionName || null,
        targetDate: item.targetDate.toISOString().slice(0, 10),
        levelId: item.levelId?.toString() || null,
        lessonId: item.lessonId?.toString() || null,
        periodId: item.periodId?.toString() || null,
      })),
      deliveryTracking: {
        available: deliveryByGrade.size > 0,
        metric: 'Completed classroom sessions explicitly reported by teachers; this is not independently verified student progression.',
        totalReportedSessions: [...deliveryByGrade.values()].reduce((total, count) => total + count, 0),
        byGrade: [...deliveryByGrade.entries()].map(([grade, reportedSessions]) => ({ grade, reportedSessions })),
      },
    }
  },

  async gradeDetail(schoolId: string, grade: number, periodId?: string) {
    const period = await selectedPeriod(schoolId, periodId)
    const klass = await CurriculumClass.findOne({ grade }).select('_id grade name status order').lean()
    if (!klass) throw ApiError.notFound('Curriculum grade not found')
    const [levels, sections, assignments, milestones, deliveryRows, progress] = await Promise.all([
      Level.find({ classId: klass._id })
        .select('_id number title term order status availability curriculumVersion')
        .sort({ order: 1, number: 1 }).lean(),
      Student.aggregate<{
        _id: string | null
        total: number
        active: number
      }>([
        { $match: { schoolId: new Types.ObjectId(schoolId), grade } },
        {
          $group: {
            _id: { $ifNull: ['$className', null] },
            total: { $sum: 1 },
            active: { $sum: { $cond: [{ $eq: ['$status', 'active'] }, 1, 0] } },
          },
        },
        { $sort: { _id: 1 } },
      ]),
      Teacher.find({ schoolId, teacherScope: 'SCHOOL' })
        .select('name assignedClasses assignedClassId assignedGrade assignedClassName').lean(),
      CurriculumMilestone.find({
        schoolId,
        grade,
        ...(period ? { periodId: period._id } : {}),
      }).sort({ targetDate: 1 }).lean(),
      TeacherTeachingSession.aggregate<{ _id: Types.ObjectId; total: number }>([
        {
          $match: {
            schoolId: new Types.ObjectId(schoolId),
            grade,
            status: 'completed',
            reportedCoverage: true,
            ...completedSessionDateFilter(period),
          },
        },
        { $group: { _id: '$levelId', total: { $sum: 1 } } },
      ]),
      LearningProgressService.overview({ schoolId }, progressFilters({ grade }, period)),
    ])
    const deliveryByLevel = new Map(deliveryRows.map((item) => [item._id.toString(), item.total]))
    const assignedTeachers = assignments.flatMap((teacher) => {
      const matching: Array<{ grade: number | undefined; sectionName?: string }> = teacher.assignedClasses?.length
        ? teacher.assignedClasses
        : teacher.assignedClassId
          ? [{ grade: teacher.assignedGrade, sectionName: undefined }]
          : []
      return matching
        .filter((assignment) => assignment.grade === grade)
        .map((assignment) => ({
          teacherId: teacher._id.toString(),
          teacherName: teacher.name,
          sectionName: assignment.sectionName || null,
        }))
    })
    const lessonCounts = await Lesson.aggregate<{ _id: Types.ObjectId; lessons: number }>([
      { $match: { levelId: { $in: levels.map((level) => level._id) } } },
      { $group: { _id: '$levelId', lessons: { $sum: 1 } } },
    ])
    const lessonCountByLevel = new Map(lessonCounts.map((item) => [item._id.toString(), item.lessons]))
    return {
      grade,
      classId: klass._id.toString(),
      className: klass.name,
      curriculumStatus: klass.status,
      period: period ? { id: period._id.toString(), label: period.label } : null,
      levels: levels.map((level) => ({
        id: level._id.toString(),
        number: level.number,
        title: level.title,
        term: level.term,
        order: level.order,
        curriculumStatus: level.status,
        availability: level.availability,
        curriculumVersion: level.curriculumVersion,
        lessonCount: lessonCountByLevel.get(level._id.toString()) || 0,
        teacherReportedSessions: deliveryByLevel.get(level._id.toString()) || 0,
        deliveryStatus: deliveryByLevel.has(level._id.toString()) ? 'teacher_reported' as const : 'not_tracked' as const,
      })),
      classrooms: sections.map((section) => ({
        className: section._id,
        studentCount: section.total,
        activeStudentCount: section.active,
        teachers: assignedTeachers.filter((teacher) =>
          teacher.sectionName === null || teacher.sectionName === section._id),
      })),
      milestones: milestones.map((milestone) => ({
        id: milestone._id.toString(),
        title: milestone.title,
        description: milestone.description || '',
        levelId: milestone.levelId?.toString() || null,
        lessonId: milestone.lessonId?.toString() || null,
        sectionName: milestone.sectionName || null,
        targetDate: milestone.targetDate.toISOString().slice(0, 10),
        status: milestone.status,
      })),
      metrics: progress?.metrics || null,
      definitions: progress?.definitions || LearningProgressService.metricDefinitions,
      deliveryTracking: {
        available: [...deliveryByLevel.values()].reduce((total, count) => total + count, 0) > 0,
        reportedSessions: [...deliveryByLevel.values()].reduce((total, count) => total + count, 0),
        metric: 'Completed classroom sessions explicitly reported by teachers; this is not independently verified student progression.',
      },
    }
  },

  async classroomReport(schoolId: string, grade: number, className: string, periodId?: string) {
    const period = await selectedPeriod(schoolId, periodId)
    const exists = await Student.exists({ schoolId, grade, className })
    if (!exists) throw ApiError.notFound('Classroom not found in this school roster')
    const [students, progress, reportedSessions] = await Promise.all([
      Student.countDocuments({ schoolId, grade, className, status: 'active' }),
      LearningProgressService.overview(
        { schoolId },
        progressFilters({ grade, className }, period),
      ),
      TeacherTeachingSession.countDocuments({
        schoolId,
        grade,
        sectionName: className,
        status: 'completed',
        reportedCoverage: true,
        ...completedSessionDateFilter(period),
      }),
    ])
    return {
      grade,
      className,
      activeStudents: students,
      period: period ? { id: period._id.toString(), label: period.label } : null,
      metrics: progress.metrics,
      definitions: progress?.definitions || LearningProgressService.metricDefinitions,
      deliveryTracking: {
        available: reportedSessions > 0,
        reportedSessions,
        metric: 'Completed classroom sessions explicitly reported by teachers; this is not independently verified student progression.',
      },
    }
  },

  async levelDetail(schoolId: string, levelId: string, className?: string, periodId?: string) {
    const period = await selectedPeriod(schoolId, periodId)
    const level = await Level.findById(levelId)
      .select('_id classId number title term order status availability curriculumVersion description')
      .lean()
    if (!level) throw ApiError.notFound('Curriculum level not found')
    const klass = await CurriculumClass.findById(level.classId).select('grade name').lean()
    if (!klass) throw ApiError.notFound('Curriculum grade not found')
    if (className && !await Student.exists({ schoolId, grade: klass.grade, className })) {
      throw ApiError.notFound('Classroom not found in this school roster')
    }
    const [lessons, progress, milestones, reportedSessions] = await Promise.all([
      Lesson.find({ levelId: level._id }).select('_id title subtitle order estimatedMinutes xpReward status').sort({ order: 1 }).lean(),
      klass.grade === 0
        ? Promise.resolve(null)
        : LearningProgressService.levelReport(
            { schoolId },
            levelId,
            progressFilters({ grade: klass.grade, className }, period),
          ),
      CurriculumMilestone.find({
        schoolId,
        levelId: level._id,
        ...(className ? { sectionName: className } : {}),
        ...(period ? { periodId: period._id } : {}),
      }).select('title targetDate status sectionName lessonId').sort({ targetDate: 1 }).lean(),
      TeacherTeachingSession.countDocuments({
        schoolId,
        grade: klass.grade,
        levelId: level._id,
        status: 'completed',
        reportedCoverage: true,
        ...(className ? { sectionName: className } : {}),
        ...completedSessionDateFilter(period),
      }),
    ])
    const activityCounts = await Activity.aggregate<{
      _id: Types.ObjectId
      total: number
      active: number
      draft: number
      core: number
      required: number
    }>([
      { $match: { lessonId: { $in: lessons.map((lesson) => lesson._id) } } },
      {
        $group: {
          _id: '$lessonId',
          total: { $sum: 1 },
          active: { $sum: { $cond: [{ $eq: ['$status', 'active'] }, 1, 0] } },
          draft: { $sum: { $cond: [{ $eq: ['$status', 'draft'] }, 1, 0] } },
          core: { $sum: { $cond: ['$core', 1, 0] } },
          required: { $sum: { $cond: ['$required', 1, 0] } },
        },
      },
    ])
    const countsByLesson = new Map(activityCounts.map((count) => [count._id.toString(), count]))
    return {
      level: {
        id: level._id.toString(),
        grade: klass.grade,
        className: klass.name,
        number: level.number,
        title: level.title,
        term: level.term,
        curriculumStatus: level.status,
        availability: level.availability,
        curriculumVersion: level.curriculumVersion,
        description: level.description || '',
      },
      period: period ? { id: period._id.toString(), label: period.label } : null,
      lessons: lessons.map((lesson) => {
        const counts = countsByLesson.get(lesson._id.toString())
        return {
          id: lesson._id.toString(),
          title: lesson.title,
          subtitle: lesson.subtitle || '',
          order: lesson.order,
          estimatedMinutes: lesson.estimatedMinutes,
          xpReward: lesson.xpReward,
          curriculumStatus: lesson.status,
          activities: {
            total: counts?.total || 0,
            active: counts?.active || 0,
            draft: counts?.draft || 0,
            core: counts?.core || 0,
            required: counts?.required || 0,
          },
        }
      }),
      progress: progress?.summary || null,
      progressEvidence: klass.grade === 0
        ? {
            available: false,
            source: 'separate_kg_tracks' as const,
            message: 'Kindergarten progress is stored in separate KG tracks and is not mapped to this curriculum level.',
          }
        : {
            available: true,
            source: 'verified_curriculum_progress' as const,
            message: 'Completion uses persisted Progress and ActivityAttempt evidence for this curriculum level.',
          },
      definitions: progress?.definitions || LearningProgressService.metricDefinitions,
      milestones: milestones.map((milestone) => ({
        id: milestone._id.toString(),
        title: milestone.title,
        targetDate: milestone.targetDate.toISOString().slice(0, 10),
        status: milestone.status,
        sectionName: milestone.sectionName || null,
        lessonId: milestone.lessonId?.toString() || null,
      })),
      deliveryTracking: {
        available: reportedSessions > 0,
        reportedSessions,
        metric: 'Completed classroom sessions explicitly reported by teachers; this is not independently verified student progression.',
        message: `${reportedSessions} completed session${reportedSessions === 1 ? '' : 's'} reported by teachers. This is not independently verified student progression.`,
      },
    }
  },
}
