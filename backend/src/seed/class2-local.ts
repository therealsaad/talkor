import mongoose from 'mongoose'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { assertClass2LocalSeedTarget } from './class2-local-guard'
import { School } from '../models/School'
import { Teacher } from '../models/Teacher'
import { Student } from '../models/Student'
import { CurriculumClass } from '../models/CurriculumClass'
import { Level } from '../models/Level'
import { Lesson } from '../models/Lesson'
import { Activity } from '../models/Activity'
import { class2LessonContractSchema } from '../schemas/class2-lesson.schema'
import { buildClass2DraftActivity, CLASS2_DRAFT_CURRICULUM_VERSION } from '../services/class2-draft-curriculum'
import { hashPassword } from '../utils/password'
import { pinLookup } from '../utils/student-pin'

export const CLASS2_LOCAL_STUDENT_ID = 'c20000000000000000000001'

export async function seedClass2Local() {
  // No connection or write may precede this guard. Never fall back to .env.
  assertClass2LocalSeedTarget(process.env.MONGODB_URI, process.env.NODE_ENV)
  const contract = class2LessonContractSchema.parse(JSON.parse(readFileSync(
    resolve(__dirname, '../../../artifacts/class2-education-quality/g02-l01-contract-draft.json'), 'utf8',
  )))
  if (contract.activities.length !== 12 || contract.objectives.length !== 7 || contract.homework.length !== 3) {
    throw new Error('Unexpected Class 2 contract counts')
  }
  await mongoose.connect(process.env.MONGODB_URI!)
  try {
    if (mongoose.connection.host !== '127.0.0.1' || mongoose.connection.port !== 27018 || mongoose.connection.name !== 'talkora_class2_draft') {
      throw new Error('Connected database failed isolation verification')
    }
    const school = await School.findOneAndUpdate({ code: 'C2LOCAL' }, { $setOnInsert: {
      name: 'Synthetic Class 2 Review School', code: 'C2LOCAL', status: 'active',
      passwordHash: await hashPassword('Class2LocalReview!'),
    } }, { upsert: true, new: true, runValidators: true })
    await Teacher.findOneAndUpdate({ schoolId: school._id, email: 'reviewer@class2.example.test' }, { $setOnInsert: {
      schoolId: school._id, email: 'reviewer@class2.example.test', name: 'Synthetic Curriculum Reviewer',
      passwordHash: await hashPassword('Class2LocalReview!'), role: 'TEACHER', status: 'active',
    } }, { upsert: true, runValidators: true })
    for (const [id, pin, name, roll] of [
      [CLASS2_LOCAL_STUDENT_ID, '22001', 'Synthetic Class 2 Learner', 'LOCAL-1'],
      ['c20000000000000000000002', '22002', 'Synthetic Unlisted Learner', 'LOCAL-2'],
    ]) {
      await Student.findOneAndUpdate({ _id: id }, { $setOnInsert: {
        schoolId: school._id, fullName: name, rollNumber: roll, grade: 2, className: '2 Local',
        passwordHash: await hashPassword(pin), pinLookup: pinLookup(pin), avatarType: 'GIRL', status: 'active',
      } }, { upsert: true, runValidators: true })
    }
    const classroom = await CurriculumClass.findOneAndUpdate({ grade: 2 }, { $setOnInsert: {
      grade: 2, name: 'Class 2', order: 2, status: 'active',
    } }, { upsert: true, new: true, runValidators: true })
    const level = await Level.findOneAndUpdate({ classId: classroom._id, number: 1 }, { $set: {
      term: 1, unitNumber: 1, unitType: 'CONVERSATION', visualTheme: 'Postcard Garden',
      learningObjectives: contract.objectives, speakingGoals: ['listening', 'speaking'], sourcePages: [1],
      sourceBook: contract.source.book, curriculumVersion: CLASS2_DRAFT_CURRICULUM_VERSION,
      availability: 'UPCOMING', title: 'Holidays Are Over (draft)', place: 'Postcard Garden', order: 1, status: 'draft',
    } }, { upsert: true, new: true, runValidators: true })
    const lesson = await Lesson.findOneAndUpdate({ levelId: level._id, order: 1 }, { $set: {
      title: 'Holidays Are Over', xpReward: 0, teacherIntroduction: contract.chapterIntroduction, status: 'draft',
      settings: { experienceId: 'g02-l01', class2DraftImport: 'class2-draft-import-v1', studentPlayable: false,
        homeworkRequired: true, class2LessonContract: contract },
    } }, { upsert: true, new: true, runValidators: true })
    for (const [index, activity] of contract.activities.entries()) {
      await Activity.findOneAndUpdate({ lessonId: lesson._id, activityKey: activity.key }, {
        $set: buildClass2DraftActivity(activity, lesson._id.toString(), index + 1),
      }, { upsert: true, runValidators: true })
    }
    return { studentId: CLASS2_LOCAL_STUDENT_ID, lessonId: lesson._id.toString(), levelId: level._id.toString(),
      activities: await Activity.countDocuments({ lessonId: lesson._id }), objectives: contract.objectives.length,
      homework: contract.homework.length, database: mongoose.connection.name }
  } finally { await mongoose.disconnect() }
}

if (require.main === module) {
  seedClass2Local().then(result => console.log(JSON.stringify(result))).catch(error => {
    console.error(error instanceof Error ? error.message : 'Class 2 seed failed')
    process.exitCode = 1
  })
}
