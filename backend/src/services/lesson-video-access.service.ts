import { KGAlphabetProgress } from '../models/KGAlphabetProgress'
import { KGContinuationProgress } from '../models/KGContinuationProgress'
import { KGLevel2Progress } from '../models/KGLevel2Progress'
import { Student } from '../models/Student'
import { continuationLesson, type KGContinuationLevel } from '../kg/student-continuation-catalog'
import { isAuthorizedKGAlphabetStudent } from './kg-pilot-access'
import { ApiError } from '../utils/ApiError'
import type { LessonVideoActor } from './lesson-video.types'

interface KGVideoStudent {
  id: string
  grade: number
  status: string
  kgAlphabetPilotEnabled?: boolean
  kgLevel6ReleaseApproved?: boolean
}

interface ContinuationProgress {
  currentIndex: number
  completedAt?: Date
}

export interface KGLevelVideoAccessStore {
  findStudent(studentId: string, schoolId: string): Promise<KGVideoStudent | null>
  getKG1CurrentIndex(studentId: string, schoolId: string): Promise<number | null>
  getKG2CurrentIndex(studentId: string, schoolId: string): Promise<number | null>
  getContinuationProgress(
    studentId: string,
    schoolId: string,
    level: KGContinuationLevel,
  ): Promise<ContinuationProgress | null>
}

const accessStore: KGLevelVideoAccessStore = {
  async findStudent(studentId, schoolId) {
    const student = await Student.findOne({
      _id: studentId,
      schoolId,
      status: 'active',
    })    .select('_id grade status kgAlphabetPilotEnabled kgLevel6ReleaseApproved').lean()
    return student ? {
      id: student._id.toString(),
      grade: student.grade,
      status: student.status,
      kgAlphabetPilotEnabled: student.kgAlphabetPilotEnabled,
      kgLevel6ReleaseApproved: student.kgLevel6ReleaseApproved,
    } : null
  },
  async getKG1CurrentIndex(studentId, schoolId) {
    const progress = await KGAlphabetProgress.findOne({ studentId, schoolId })
      .select('currentIndex').lean()
    return progress?.currentIndex ?? null
  },
  async getKG2CurrentIndex(studentId, schoolId) {
    const progress = await KGLevel2Progress.findOne({ studentId, schoolId })
      .select('currentIndex').lean()
    return progress?.currentIndex ?? null
  },
  async getContinuationProgress(studentId, schoolId, level) {
    const progress = await KGContinuationProgress.findOne({ studentId, schoolId, level })
      .select('currentIndex completedAt').lean()
    return progress ? {
      currentIndex: progress.currentIndex,
      completedAt: progress.completedAt,
    } : null
  },
}

export function createKGLevelVideoAuthorizer(
  level: number,
  store: KGLevelVideoAccessStore = accessStore,
) {
  if (!Number.isInteger(level) || level < 1 || level > 6) {
    throw new RangeError('KG video access supports levels 1 through 6')
  }

  return async (actor: LessonVideoActor): Promise<void> => {
    if (actor.role !== 'STUDENT') throw ApiError.forbidden('Student login required')

    const student = await store.findStudent(actor.id, actor.schoolId)
    if (!student || !isAuthorizedKGAlphabetStudent(student)) {
      throw ApiError.forbidden('KG student pilot not enabled')
    }

    if (level === 1) return

    const kg1Index = await store.getKG1CurrentIndex(actor.id, actor.schoolId)
    if (kg1Index !== 8) {
      throw ApiError.forbidden('Complete Kindergarten Level 1 before opening this video')
    }
    if (level === 2) return

    const kg2Index = await store.getKG2CurrentIndex(actor.id, actor.schoolId)
    if (kg2Index !== 6) {
      throw ApiError.forbidden('Complete Kindergarten Level 2 before opening this video')
    }
    if (level === 3) return

    const previousLevel = (level - 1) as KGContinuationLevel
    const previousProgress = await store.getContinuationProgress(
      actor.id,
      actor.schoolId,
      previousLevel,
    )
    const requiredIndex = continuationLesson(previousLevel).letters.length
    if (!previousProgress?.completedAt || previousProgress.currentIndex !== requiredIndex) {
      throw ApiError.forbidden(`Complete Kindergarten Level ${previousLevel} before opening this video`)
    }
    if (level === 6 && !student.kgLevel6ReleaseApproved) {
      throw ApiError.forbidden('Kindergarten Level 6 has not been released for this student')
    }
  }
}
