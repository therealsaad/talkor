import { Activity } from '../../src/models/Activity'
import { likesPrompts } from '../../src/curriculum/spoken-v2/likes'
import intro from '../../src/curriculum/spoken-v2/likes-intro.json'
import { likesPractice } from '../../src/services/likes-practice'
import { CurriculumClass } from '../../src/models/CurriculumClass'
import { Lesson } from '../../src/models/Lesson'
import { Level } from '../../src/models/Level'
import { School } from '../../src/models/School'
import { Student } from '../../src/models/Student'
import { ProgressService } from '../../src/services/progress.service'
import { StudentLessonFastService } from '../../src/services/student-lesson-fast.service'
import { likesId } from '../../src/curriculum/spoken-v2/likes'
import { connectTestDatabase, disconnectTestDatabase, clearTestDatabase } from './dbTestUtils'

beforeAll(connectTestDatabase)
afterAll(disconnectTestDatabase)
afterEach(clearTestDatabase)

async function class4Fixture(includeApprovedRelease: boolean) {
  const school = await School.create({
    name: 'Class 4 Routing School', code: 'C4ROUTE', passwordHash: 'fixture', status: 'active',
  })
  const student = await Student.create({
    schoolId: school._id, fullName: 'Class 4 Learner', rollNumber: 'c4-route',
    grade: 4, passwordHash: 'fixture', status: 'active',
  })
  const curriculumClass = await CurriculumClass.create({
    name: 'Class 4', grade: 4, order: 4, status: 'active',
  })
  const level = await Level.create({
    classId: curriculumClass._id, number: 1, order: 1, title: 'Likes and Dislikes',
    place: 'Classroom', status: 'active', availability: 'PUBLISHED',
  })
  const legacyLesson = await Lesson.create({
    levelId: level._id, title: 'Legacy Class 4 Lesson', order: 1, status: 'active',
  })
  if (includeApprovedRelease) {
    await Lesson.create({
      levelId: level._id, title: 'Likes and Dislikes', order: 2, status: 'active', xpReward: 70,
      settings: {
        studentPlayable: true, reviewStatus: 'approved', experienceId: likesId,
        spokenV2Release: likesId + '-r1',
      },
    })
  }
  await ProgressService.getForStudent(student.id, curriculumClass.id)
  return { student, legacyLesson, level, curriculumClass }
}

it('routes a direct legacy Class 4 Level 1 link to the approved spoken lesson', async () => {
  const { student, legacyLesson } = await class4Fixture(true)

  await expect(StudentLessonFastService.lesson(student.id, legacyLesson.id)).resolves.toMatchObject({
    grade: 4,
    experienceId: likesId,
    studentRoute: '/student/likes-and-dislikes',
    runtime:{version:1,kind:'redirect',path:'/student/likes-and-dislikes',experienceId:'spoken-v2-g04-l01'},
    activities: [],
  })
})

it('blocks a direct legacy Class 4 Level 1 link when its approved spoken release is missing', async () => {
  const { student, legacyLesson } = await class4Fixture(false)

  await expect(StudentLessonFastService.lesson(student.id, legacyLesson.id)).rejects.toMatchObject({
    code: 'ACTIVITY_NOT_AVAILABLE',
    message: expect.stringContaining('approved Likes and Dislikes lesson'),
  })
})

it('requires the introduction before voice and rejects early completion and staff writes',async()=>{
  const {student}=await class4Fixture(true)
  const actor={id:student.id,schoolId:String(student.schoolId),role:'STUDENT'}
  const first=await likesPractice.readState(actor,'start')
  expect(first).toMatchObject({watched:false,complete:false,cursor:0})
  await expect(likesPractice.readState(actor,'finish',first.attempt)).rejects.toThrow('Introduction incomplete')
  await expect(likesPractice.checkTurn(actor,first.sessionId!)).rejects.toThrow()
  for(const role of ['SCHOOL_ADMIN','TEACHER']){
    await expect(likesPractice.readState({...actor,role},'start')).rejects.toThrow()
  }
  await expect(likesPractice.readState(actor)).resolves.toMatchObject(first)
  await expect(StudentLessonFastService.next(student.id)).resolves.toMatchObject({
    blocked:undefined,lessonId:null,studentRoute:'/student/likes-and-dislikes',
    runtime:{version:1,kind:'route',path:'/student/likes-and-dislikes'},
  })
})

// This synthetic course runs only in the disposable MongoMemoryServer above.
it('resolves the approved next activity only after completion and preserves rewards during review',async()=>{
  const {student,level,curriculumClass}=await class4Fixture(true)
  const actor={id:student.id,schoolId:String(student.schoolId),role:'STUDENT'}
  const next=await Level.create({classId:curriculumClass._id,number:2,order:2,title:'Test Level 2',
    place:'Classroom',status:'active',availability:'PUBLISHED',requiredLevelId:level._id})
  const lesson=await Lesson.create({levelId:next._id,title:'Test practice',order:1,status:'active',
    settings:{studentPlayable:true,reviewStatus:'approved'}})
  const activity=await Activity.create({lessonId:lesson._id,type:'SPEAKING',stage:'SPEAK',title:'Test',
    prompt:'Test prompt',order:1,status:'active',core:true,required:true})
  const start=await likesPractice.readState(actor,'start')
  await expect(StudentLessonFastService.lesson(student.id,lesson.id)).rejects.toThrow()
  const clock=jest.spyOn(Date,'now').mockReturnValue(Date.now()+intro.durationSeconds*1000+1000)
  try{await likesPractice.readState(actor,'finish',start.attempt)}finally{clock.mockRestore()}
  const answer=async(id:string)=>likesPractice.acknowledge(actor,'',id,await likesPractice.receipt(actor,id))
  await answer(likesPrompts[0].id)
  await expect(likesPractice.readState(actor,'start')).resolves.toMatchObject({cursor:1,watched:true})
  await expect(StudentLessonFastService.next(student.id)).resolves.toMatchObject({
    lessonId:null,studentRoute:'/student/likes-and-dislikes',
    runtime:{version:1,kind:'route',path:'/student/likes-and-dislikes'},
  })
  for(const prompt of likesPrompts.slice(1))await answer(prompt.id)
  const result=await ProgressService.getForStudent(student.id,curriculumClass.id)
  expect(result.xp).toBe(70)
  await expect(StudentLessonFastService.next(student.id)).resolves.toMatchObject({lessonId:lesson.id,activityId:activity.id})
  await expect(StudentLessonFastService.lesson(student.id,lesson.id)).resolves.toMatchObject({previousLessonId:String(result.likesPractice?.lessonId)})
  await expect(likesPractice.readState(actor,'start')).resolves.toMatchObject({complete:true,watched:true,cursor:0})
  for(const prompt of likesPrompts)await answer(prompt.id)
  const after=await ProgressService.getForStudent(student.id,curriculumClass.id)
  expect(after.xp).toBe(result.xp)
  expect(after.toObject().likesPractice).toEqual(result.toObject().likesPractice)
  await Lesson.updateOne({_id:lesson._id},{$set:{'settings.reviewStatus':'pending'}})
  await expect(StudentLessonFastService.next(student.id)).resolves.toMatchObject({blocked:true})
  await expect(StudentLessonFastService.lesson(student.id,lesson.id)).rejects.toThrow()
},60000)
