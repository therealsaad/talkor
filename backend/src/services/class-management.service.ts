import { Types } from 'mongoose'
import { Student } from '../models/Student'
import { Teacher } from '../models/Teacher'
import { TeacherTeachingPlan } from '../models/TeacherTeachingPlan'
import type { ClassDivision } from '../constants/class-division'

export const ClassManagementService = {
  async schedule(schoolId: string, filters: { grade: number; division?: ClassDivision; from?: string; to?: string }) {
    const plannedAt = filters.from || filters.to
      ? {
          ...(filters.from ? { $gte: new Date(filters.from) } : {}),
          ...(filters.to ? { $lte: new Date(filters.to) } : {}),
        }
      : undefined
    const plans = await TeacherTeachingPlan.find({
      schoolId,
      grade: filters.grade,
      ...(filters.division ? { division: { $in: [filters.division, null] } } : {}),
      status: 'scheduled',
      ...(plannedAt ? { plannedAt } : {}),
    }).select('_id teacherId classId grade className sectionName division title objective plannedAt durationMinutes status')
      .sort({ plannedAt: 1 }).lean()
    const teacherIds = [...new Set(plans.map((plan) => plan.teacherId.toString()))]
    const teachers = await Teacher.find({ _id: { $in: teacherIds }, schoolId }).select('_id name').lean()
    const teacherNames = new Map(teachers.map((teacher) => [teacher._id.toString(), teacher.name]))
    return plans.map((plan) => ({
      id: plan._id.toString(),
      teacherId: plan.teacherId.toString(),
      teacherName: teacherNames.get(plan.teacherId.toString()) || 'Unknown teacher',
      classId: plan.classId.toString(),
      grade: plan.grade,
      className: plan.className,
      sectionName: plan.sectionName || null,
      division: plan.division || null,
      title: plan.title,
      objective: plan.objective || '',
      plannedAt: plan.plannedAt.toISOString(),
      durationMinutes: plan.durationMinutes,
      status: plan.status,
    }))
  },

  async rosterSummary(schoolId: string) {
    const schoolObjectId = new Types.ObjectId(schoolId)
    const scope = {
      schoolId: schoolObjectId,
      $or: [{ grade: { $ne: 0 } }, { grade: 0, className: 'KG-A' }],
    }
    const [totalStudents, rows] = await Promise.all([
      Student.countDocuments(scope),
      Student.aggregate([
        { $match: scope },
        {
          $group: {
            _id: '$grade',
            totalStudents: { $sum: 1 },
            activeStudents: { $sum: { $cond: [{ $eq: ['$status', 'active'] }, 1, 0] } },
            inactiveStudents: { $sum: { $cond: [{ $eq: ['$status', 'inactive'] }, 1, 0] } },
          },
        },
        { $sort: { _id: 1 } },
      ]),
    ])
    return {
      totalStudents,
      classes: rows.map((row) => ({
        grade: Number(row._id),
        totalStudents: Number(row.totalStudents),
        activeStudents: Number(row.activeStudents),
        inactiveStudents: Number(row.inactiveStudents),
      })),
    }
  },
}
