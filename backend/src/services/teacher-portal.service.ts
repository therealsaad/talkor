import { Types } from 'mongoose'
import { Activity } from '../models/Activity'
import { CurriculumClass } from '../models/CurriculumClass'
import { KGClassAssignment } from '../models/KGClassAssignment'
import { Lesson } from '../models/Lesson'
import { Level } from '../models/Level'
import { Student } from '../models/Student'
import { Teacher } from '../models/Teacher'
import { ApiError } from '../utils/ApiError'
import type { ClassDivision } from '../constants/class-division'

export type TeacherPortalClassroom = {
  classId: string
  grade: number
  className: string
  sectionName: string | null
  division: ClassDivision | null
  sectionOptions: string[]
}

export type TeacherPortalContext = {
  schoolId: string
  teacherId: string
  teacherScope: 'SCHOOL' | 'KG_A'
  classrooms: TeacherPortalClassroom[]
}

export type SafeTeachingActivity = {
  id: string
  type: string
  stage: string
  title: string
  prompt: string
  instruction: string
  teacherPrompt: string
  order: number
}

export type PublishedLesson = {
  id: string
  levelId: string
  title: string
  subtitle: string
  order: number
  estimatedMinutes: number
  teacherIntroduction: string
  activityCount: number
  activities?: SafeTeachingActivity[]
}

export type PublishedCurriculumLevel = {
  id: string
  classId: string
  grade: number
  number: number
  term: number
  title: string
  description: string
  order: number
  learningObjectives: string[]
  lessons: PublishedLesson[]
}

function normalizedAssignments(teacher: {
  assignedClasses?: Array<{ classId: Types.ObjectId; grade: number; sectionName?: string; division?: ClassDivision }>
  assignedClassId?: Types.ObjectId
  assignedGrade?: number
  assignedClassName?: string
}) {
  if (teacher.assignedClasses?.length) {
    return teacher.assignedClasses.map((assignment) => ({
      classId: assignment.classId,
      grade: assignment.grade,
      sectionName: assignment.sectionName?.trim() || undefined,
      division: assignment.division,
    }))
  }
  if (teacher.assignedClassId && teacher.assignedGrade !== undefined && teacher.assignedClassName) {
    return [{
      classId: teacher.assignedClassId,
      grade: teacher.assignedGrade,
      sectionName: undefined,
      division: undefined,
    }]
  }
  return []
}

export async function getTeacherPortalContext(schoolId: string, teacherId: string): Promise<TeacherPortalContext> {
  if (!Types.ObjectId.isValid(schoolId) || !Types.ObjectId.isValid(teacherId)) {
    throw ApiError.forbidden('Teacher account is not available')
  }
  const teacher = await Teacher.findOne({ _id: teacherId, schoolId, status: 'active' })
    .select('teacherScope assignedClasses assignedClassId assignedGrade assignedClassName')
    .lean()
  if (!teacher) throw ApiError.forbidden('Teacher account is not active in this school')

  if (teacher.teacherScope === 'KG_A') {
    const assignment = await KGClassAssignment.findOne({
      schoolId,
      grade: 0,
      className: 'KG-A',
      primaryTeacherId: teacherId,
    }).select('_id').lean()
    if (!assignment) {
      return { schoolId, teacherId, teacherScope: 'KG_A', classrooms: [] }
    }
    const kindergarten = await CurriculumClass.findOne({ grade: 0, status: 'active' })
      .select('_id grade name')
      .lean()
    if (!kindergarten) return { schoolId, teacherId, teacherScope: 'KG_A', classrooms: [] }
    return {
      schoolId,
      teacherId,
      teacherScope: 'KG_A',
      classrooms: [{
        classId: kindergarten._id.toString(),
        grade: 0,
        className: kindergarten.name,
        sectionName: 'KG-A',
        division: null,
        sectionOptions: ['KG-A'],
      }],
    }
  }

  const assignments = normalizedAssignments(teacher)
    .filter((assignment) => assignment.grade > 0)
  if (!assignments.length) return { schoolId, teacherId, teacherScope: 'SCHOOL', classrooms: [] }

  const classes = await CurriculumClass.find({
    _id: { $in: assignments.map((assignment) => assignment.classId) },
    status: 'active',
  }).select('_id grade name').lean()
  const classroomRows = await Promise.all(assignments.map(async (assignment) => {
    const curriculumClass = classes.find((item) =>
      item._id.equals(assignment.classId) && item.grade === assignment.grade,
    )
    if (!curriculumClass) return null
    const sectionOptions = assignment.sectionName
      ? [assignment.sectionName]
      : (await Student.distinct('className', {
          schoolId,
          grade: assignment.grade,
          ...(assignment.division ? { division: assignment.division } : {}),
          status: 'active',
          className: { $type: 'string', $ne: '' },
        })).filter((value): value is string => typeof value === 'string' && Boolean(value.trim())).sort()
    return {
      classId: curriculumClass._id.toString(),
      grade: curriculumClass.grade,
      className: curriculumClass.name,
      sectionName: assignment.sectionName || null,
      division: assignment.division || null,
      sectionOptions: [...new Set(sectionOptions)],
    }
  }))
  return {
    schoolId,
    teacherId,
    teacherScope: 'SCHOOL',
    classrooms: classroomRows.filter((item): item is TeacherPortalClassroom => item !== null),
  }
}

export async function requireAssignedClassroom(
  context: TeacherPortalContext,
  classId: string,
  sectionName?: string,
  division?: ClassDivision,
): Promise<TeacherPortalClassroom & { selectedSectionName: string | null; selectedDivision: ClassDivision | null }> {
  if (!Types.ObjectId.isValid(classId)) throw ApiError.forbidden('Classroom is not assigned to this teacher')
  const candidates = context.classrooms.filter((item) => item.classId === classId)
  if (!candidates.length) throw ApiError.forbidden('Classroom is not assigned to this teacher')
  const divisionCandidates = division
    ? candidates.filter((item) => !item.division || item.division === division)
    : candidates
  const requestedSection = sectionName?.trim() || undefined
  const matchingSections = requestedSection
    ? divisionCandidates.filter((item) =>
        item.sectionName === requestedSection ||
        (!item.sectionName && item.sectionOptions.includes(requestedSection)),
      )
    : divisionCandidates
  const eligibleClassrooms = matchingSections.length
    ? matchingSections
    : requestedSection
      ? divisionCandidates.filter((item) => !item.sectionName)
      : divisionCandidates
  if (!eligibleClassrooms.length) throw ApiError.forbidden('Section is not assigned to this teacher')
  const assignedDivisions = new Set(eligibleClassrooms.flatMap((item) => item.division ? [item.division] : []))
  if (!division && assignedDivisions.size > 1) {
    throw ApiError.badRequest('Choose a division assigned to this teacher')
  }
  const selectedDivision = division || [...assignedDivisions][0]
  const classroom = requestedSection
    ? eligibleClassrooms.find((item) => item.sectionName === requestedSection) ||
      eligibleClassrooms.find((item) => !item.sectionName && item.sectionOptions.includes(requestedSection)) ||
      eligibleClassrooms.find((item) => !item.sectionName)
    : eligibleClassrooms.find((item) => item.division === selectedDivision) || eligibleClassrooms[0]
  if (!classroom) throw ApiError.forbidden('Classroom is not assigned to this teacher')

  if (requestedSection && !classroom.sectionName && !classroom.sectionOptions.includes(requestedSection)) {
    const exists = await Student.exists({
      schoolId: context.schoolId,
      grade: classroom.grade,
      className: requestedSection,
      ...(selectedDivision || classroom.division ? { division: selectedDivision || classroom.division } : {}),
      status: 'active',
    })
    if (!exists) throw ApiError.badRequest('Choose a classroom section in your assigned grade')
  }
  return {
    ...classroom,
    selectedSectionName: classroom.sectionName || requestedSection || null,
    selectedDivision: selectedDivision || classroom.division,
  }
}

export async function listPublishedCurriculum(
  context: TeacherPortalContext,
  classId?: string,
  includeActivities = false,
  division?: ClassDivision,
) {
  const classrooms = classId
    ? [await requireAssignedClassroom(context, classId, undefined, division)]
    : context.classrooms
  if (!classrooms.length) return []

  const classIds = classrooms.map((classroom) => new Types.ObjectId(classroom.classId))
  const levels = await Level.find({
    classId: { $in: classIds },
    status: 'active',
    availability: 'PUBLISHED',
  }).select('_id classId number term title description order learningObjectives').sort({ classId: 1, order: 1, number: 1 }).lean()
  const lessons = await Lesson.find({
    levelId: { $in: levels.map((level) => level._id) },
    status: 'active',
  }).select('_id levelId title subtitle order estimatedMinutes teacherIntroduction').sort({ levelId: 1, order: 1 }).lean()
  const lessonIds = lessons.map((lesson) => lesson._id)
  const activityCounts = includeActivities
    ? []
    : await Activity.aggregate<{ _id: Types.ObjectId; count: number }>([
        { $match: { lessonId: { $in: lessonIds }, status: 'active' } },
        { $group: { _id: '$lessonId', count: { $sum: 1 } } },
      ])
  const activityRows = includeActivities && lessonIds.length
    ? await Activity.find({ lessonId: { $in: lessonIds }, status: 'active' })
        .select('_id lessonId type stage title prompt instruction teacherPrompt order')
        .sort({ lessonId: 1, order: 1 })
        .lean()
    : []
  const countsByLesson = new Map(activityCounts.map((item) => [item._id.toString(), item.count]))
  const activitiesByLesson = new Map<string, SafeTeachingActivity[]>()
  for (const activity of activityRows) {
    const lessonKey = activity.lessonId.toString()
    const items = activitiesByLesson.get(lessonKey) || []
    items.push({
      id: activity._id.toString(),
      type: activity.type,
      stage: activity.stage,
      title: activity.title,
      prompt: activity.prompt,
      instruction: activity.instruction || '',
      teacherPrompt: activity.teacherPrompt || '',
      order: activity.order,
    })
    activitiesByLesson.set(lessonKey, items)
  }

  return classrooms.map((classroom) => ({
    classroom,
    levels: levels
      .filter((level) => level.classId.toString() === classroom.classId)
      .map((level) => ({
        id: level._id.toString(),
        classId: level.classId.toString(),
        grade: classroom.grade,
        number: level.number,
        term: level.term,
        title: level.title,
        description: level.description || '',
        order: level.order,
        learningObjectives: level.learningObjectives || [],
        lessons: lessons
          .filter((lesson) => lesson.levelId.toString() === level._id.toString())
          .map((lesson) => ({
            id: lesson._id.toString(),
            levelId: lesson.levelId.toString(),
            title: lesson.title,
            subtitle: lesson.subtitle || '',
            order: lesson.order,
            estimatedMinutes: lesson.estimatedMinutes,
            teacherIntroduction: lesson.teacherIntroduction || '',
            activityCount: includeActivities
              ? (activitiesByLesson.get(lesson._id.toString()) || []).length
              : countsByLesson.get(lesson._id.toString()) || 0,
            ...(includeActivities
              ? { activities: activitiesByLesson.get(lesson._id.toString()) || [] }
              : {}),
          })),
      })),
  }))
}

export async function getPublishedLesson(
  context: TeacherPortalContext,
  classId: string,
  lessonId: string,
  division?: ClassDivision,
) {
  if (!Types.ObjectId.isValid(lessonId)) throw ApiError.notFound('Published lesson not found')
  const curriculum = await listPublishedCurriculum(context, classId, true, division)
  for (const classroom of curriculum) {
    for (const level of classroom.levels) {
      const lesson = level.lessons.find((item) => item.id === lessonId)
      if (lesson) return { classroom: classroom.classroom, level, lesson }
    }
  }
  throw ApiError.notFound('Published lesson not found')
}
