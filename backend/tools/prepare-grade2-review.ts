// OFFLINE ONLY. Uses the existing Class 2 builder; never invokes its local seed.
import fs from 'node:fs'
import path from 'node:path'
import { Types } from 'mongoose'
import { class2LessonContractSchema } from '../src/schemas/class2-lesson.schema'
import { buildClass2DraftActivity, CLASS2_DRAFT_CURRICULUM_VERSION } from '../src/services/class2-draft-curriculum'
import { CurriculumClass } from '../src/models/CurriculumClass'
import { Level } from '../src/models/Level'
import { Lesson } from '../src/models/Lesson'
import { Activity } from '../src/models/Activity'
const output = path.resolve(__dirname, '../../docs/database-audit')
const contract = class2LessonContractSchema.parse(JSON.parse(fs.readFileSync(path.resolve(__dirname, '../../artifacts/class2-education-quality/g02-l01-contract-draft.json'), 'utf8')))
const classId = new Types.ObjectId(), levelId = new Types.ObjectId(), lessonId = new Types.ObjectId()
const klass = { grade: 2, name: 'Class 2', order: 2, status: 'draft' }
const level = { number: 1, term: 1, unitNumber: 1, unitType: 'CONVERSATION', visualTheme: 'Postcard Garden', learningObjectives: contract.objectives, speakingGoals: ['listening', 'speaking'], sourcePages: [1], sourceBook: contract.source.book, curriculumVersion: CLASS2_DRAFT_CURRICULUM_VERSION, availability: 'UPCOMING', title: 'Holidays Are Over (draft)', place: 'Postcard Garden', order: 1, status: 'draft' }
const lesson = { title: 'Holidays Are Over', order: 1, xpReward: 0, teacherIntroduction: contract.chapterIntroduction, status: 'draft', settings: { experienceId: 'g02-l01', class2DraftImport: 'class2-draft-import-v1', studentPlayable: false, homeworkRequired: true, class2LessonContract: contract } }
const activities = contract.activities.map((a, i) => buildClass2DraftActivity(a, String(lessonId), i + 1))
const errors: string[] = []
for (const document of [new CurriculumClass({ ...klass, _id: classId }), new Level({ ...level, _id: levelId, classId }), new Lesson({ ...lesson, _id: lessonId, levelId }), ...activities.map(a => new Activity(a))]) {
  const e = document.validateSync(); if (e) errors.push(e.message)
}
const draft = { mode: 'OFFLINE_DRAFT_ONLY', sourceReviewStatus: contract.reviewStatus, sourceVerification: contract.source.status, persistentIdsAssigned: false, class: { key: 'g02', ...klass }, level: { key: 'g02-l01', classKey: 'g02', ...level }, lesson: { key: 'g02-l01-lesson', levelKey: 'g02-l01', ...lesson }, activities: activities.map(({ lessonId: _temporaryId, ...a }) => ({ ...a, lessonKey: 'g02-l01-lesson' })), validation: { checked: 3 + activities.length, errors }, publication: 'BLOCKED_PENDING_EDUCATOR_SOURCE_AND_RUNTIME_APPROVAL', syntheticAccountsIncluded: false }
fs.writeFileSync(path.join(output, 'grade2-publication-draft.json'), JSON.stringify(draft, null, 2))
console.log(JSON.stringify({ grade: 2, activities: activities.length, validation: draft.validation, publication: draft.publication, syntheticAccountsIncluded: false }))
process.exitCode = errors.length ? 1 : 0
