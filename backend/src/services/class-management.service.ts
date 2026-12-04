import { Types } from 'mongoose'
import { Student } from '../models/Student'

export const ClassManagementService = {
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
