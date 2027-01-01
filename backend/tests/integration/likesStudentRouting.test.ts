import { Activity } from '../../src/models/Activity'
import { likesPrompts } from '../../src/curriculum/spoken-v2/likes'
import intro from '../../src/curriculum/spoken-v2/likes-intro.json'
import { likesPractice, marketPractice } from '../../src/services/likes-practice'
import { marketId } from '../../src/curriculum/spoken-v2/market'
import { Progress } from '../../src/models/Progress'
import { CurriculumClass } from '../../src/models/CurriculumClass'
import { Lesson } from '../../src/models/Lesson'
import { Level } from '../../src/models/Level'
import { School } from '../../src/models/School'
import { Student } from '../../src/models/Student'
import { ProgressService } from '../../src/services/progress.service'
import { StudentLessonFastService } from '../../src/services/student-lesson-fast.service'
import { likesId } from '../../src/curriculum/spoken-v2/likes'
import { connectTestDatabase, disconnectTestDatabase, clearTestDatabase } from './dbTestUtils'
import { Types } from 'mongoose'
import { CurriculumAccessService } from '../../src/services/curriculum-access.service'
import { StudentCurriculumService } from '../../src/services/student-curriculum.service'
import * as hello from '../../src/services/spoken-v2-release'

describe('Class 4 original curriculum routing', () => {
  afterEach(() => jest.restoreAllMocks())

  function fixture(review: 'approved' | 'pending' | 'missing', parallel = true,
    status: 'unlocked' | 'in-progress' | 'completed' = 'unlocked') {
    const id = () => new Types.ObjectId()
    const studentId = String(id())
    const student = { grade: 4, schoolId: id() }
    const curriculumClass = { _id: id(), grade: 4, name: 'Class 4', order: 4 }
    const level = { _id: id(), classId: curriculumClass._id, number: 1, order: 1,
      title: parallel ? 'My Favourite Things' : 'Likes and Dislikes', curriculumVersion: 'class4-term1-v1', status: 'active', availability: 'PUBLISHED' }
    const legacy = { _id: id(), levelId: level._id, title: level.title, order: 1, status: 'active' }
    const speaking = { ...legacy, _id: id(), title: 'Likes and Dislikes', order: 2,
      settings: { delivery: parallel ? 'parallel-r1' : undefined, studentPlayable: true, reviewStatus: review,
        experienceId: likesId, spokenV2Release: likesId + '-r1' } }
    const activity = { _id: id(), lessonId: legacy._id, core: true, required: true, status: 'active' }
    const marketLevel = { ...level, _id: id(), number: 2, order: 2, title: 'All About My Partner' }
    const market = { ...speaking, _id: id(), levelId: marketLevel._id, title: 'Market and Money',
      settings: { ...speaking.settings, experienceId: marketId, spokenV2Release: marketId + '-r1' } }
    const lessons = status === 'unlocked' ? [] : [{
      lessonId: legacy._id, completed: status === 'completed', completedActivityIds: [activity._id],
    }]
    const progress = { levels: [{ levelId: level._id, status, lessons }] }
    function query(value: unknown) {
      const chain = { select: () => chain, sort: () => chain, limit: () => chain, lean: async () => value }
      return chain as never
    }
    jest.spyOn(hello, 'publishedHelloForStudent').mockResolvedValue(null)
    jest.spyOn(hello, 'resolveHelloBookmark').mockResolvedValue(null)
    jest.spyOn(CurriculumAccessService, 'context').mockResolvedValue({ student, curriculumClass } as never)
    jest.spyOn(CurriculumAccessService, 'assertLesson').mockResolvedValue({ level, lesson: legacy } as never)
    jest.spyOn(ProgressService, 'getForStudent').mockResolvedValue(progress as never)
    jest.spyOn(ProgressService, 'ensureProgress').mockResolvedValue(progress as never)
    jest.spyOn(Student, 'exists').mockResolvedValue({ _id: new Types.ObjectId(studentId) })
    jest.spyOn(School, 'exists').mockResolvedValue({ _id: student.schoolId })
    jest.spyOn(CurriculumClass, 'findOne').mockReturnValue(query(curriculumClass))
    jest.spyOn(Level, 'findOne').mockImplementation(filter =>
      query(filter && 'number' in filter && filter.number === 2 ? marketLevel : level))
    jest.spyOn(Level, 'find').mockReturnValue(query([level]))
    jest.spyOn(Activity, 'find').mockReturnValue(query(status === 'in-progress'
      ? [activity, { ...activity, _id: id() }] : [activity]))
    jest.spyOn(Lesson, 'find').mockImplementation((filter?: Record<string, unknown> & { levelId?: { $in?: unknown } }) => {
      if (filter?.levelId?.$in) return query(review === 'missing' ? [legacy] : [legacy, speaking])
      if (!filter?.['settings.experienceId']) return query([legacy])
      const release = filter['settings.experienceId'] === marketId ? market : speaking
      expect(filter).toMatchObject({ levelId: release.levelId, status: 'active', 'settings.studentPlayable': true,
        'settings.reviewStatus': 'approved', 'settings.experienceId': release.settings.experienceId,
        'settings.spokenV2Release': release.settings.spokenV2Release })
      return query(review === filter['settings.reviewStatus'] ? [release] : [])
    })
    jest.spyOn(likesPractice, 'readState').mockResolvedValue({ complete: false } as never)
    return { studentId, legacyId: String(legacy._id), speakingId: String(speaking._id), market, progress, activity }
  }

  it.each(['missing', 'pending'] as const)('keeps completed history when release is %s', async review => {
    const { studentId, legacyId } = fixture(review, true, 'completed')
    const map = await StudentCurriculumService.get(studentId)
    expect(map.units[0]).toMatchObject({
      status: 'COMPLETED', progress: 100, lessonCount: 1,
      lessons: [{ id: legacyId, title: 'My Favourite Things', completed: true }],
    })
  })

  it('rejects direct replay of a completed lesson without a release', async () => {
    const { studentId, legacyId } = fixture('missing', true, 'completed')
    await expect(StudentLessonFastService.lesson(studentId, legacyId)).rejects.toMatchObject({
      code: 'ACTIVITY_NOT_AVAILABLE', message: expect.stringContaining('approved Likes and Dislikes lesson'),
    })
  })

  it('hides unfinished work without clearing saved activity IDs when the release is missing', async () => {
    const { studentId, progress, activity } = fixture('missing', true, 'in-progress')
    const map = await StudentCurriculumService.get(studentId)
    expect(map.units[0]).toMatchObject({ status: 'UPCOMING', lessons: [] })
    await expect(StudentLessonFastService.next(studentId)).resolves.toMatchObject({ blocked: true, lessonId: null })
    expect(progress.levels[0]).toMatchObject({
      status: 'in-progress', lessons: [{ completed: false, completedActivityIds: [activity._id] }],
    })
  })

  it('routes completed Likes to approved Market and Money', async () => {
    const { studentId, speakingId, market } = fixture('approved', true, 'completed')
    jest.mocked(likesPractice.readState).mockResolvedValue({ complete: true } as never)
    jest.spyOn(marketPractice, 'readState').mockResolvedValue({ complete: false } as never)
    const prior = jest.spyOn(Progress, 'exists').mockResolvedValue({ _id: new Types.ObjectId() })
    await expect(StudentLessonFastService.next(studentId)).resolves.toMatchObject({
      lessonId: String(market._id), studentRoute: '/student/market-and-money', unitTitle: 'Market and Money',
    })
    expect(prior).toHaveBeenCalledWith(expect.objectContaining({
      studentId, 'likesPractice.lessonId': new Types.ObjectId(speakingId),
      'likesPractice.watched': true, 'likesPractice.cursor': likesPrompts.length,
    }))
  })

  it('keeps replacement releases on the speaking route for legacy links', async () => {
    const { studentId, legacyId, speakingId } = fixture('approved', false)
    const map = await StudentCurriculumService.get(studentId)
    expect(map.units[0]).toMatchObject({ status: 'CURRENT', lessons: [{ id: speakingId }] })
    await expect(StudentLessonFastService.lesson(studentId, legacyId)).resolves.toMatchObject({
      studentRoute: '/student/likes-and-dislikes', activities: [],
    })
  })

  it('keeps the legacy map and prioritizes the approved parallel lesson', async () => {
    const { studentId, legacyId, speakingId } = fixture('approved')
    const map = await StudentCurriculumService.get(studentId)
    expect(map.units[0]).toMatchObject({ status: 'CURRENT', lessons: [{ id: legacyId }] })
    await expect(StudentLessonFastService.next(studentId)).resolves.toMatchObject({
      lessonId: speakingId, studentRoute: '/student/likes-and-dislikes',
    })
  })

  it('serves a legacy URL as an activity with an approved parallel release', async () => {
    const { studentId, legacyId } = fixture('approved')
    await expect(StudentLessonFastService.lesson(studentId, legacyId)).resolves.toMatchObject({
      lesson: { id: legacyId }, activities: [{ lessonId: legacyId }],
    })
  })

  it.each(['missing', 'pending'] as const)('blocks map, next and legacy URL when release is %s', async review => {
    const { studentId, legacyId } = fixture(review)
    const map = await StudentCurriculumService.get(studentId)
    expect(map.currentUnitId).toBeNull()
    expect(map.units[0]).toMatchObject({ status: 'UPCOMING', lessons: [] })
    await expect(StudentLessonFastService.next(studentId)).resolves.toMatchObject({
      blocked: true, complete: false, lessonId: null, activityId: null,
    })
    await expect(StudentLessonFastService.lesson(studentId, legacyId)).rejects.toMatchObject({
      code: 'ACTIVITY_NOT_AVAILABLE', message: expect.stringContaining('approved Likes and Dislikes lesson'),
    })
  })
})

describe('Class 4 database routing', () => {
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
  await expect(StudentLessonFastService.next(student.id)).resolves.toMatchObject({complete:false,studentRoute:'/student/likes-and-dislikes',lessonId:expect.any(String)})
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
  await expect(StudentLessonFastService.next(student.id)).resolves.toMatchObject({studentRoute:'/student/likes-and-dislikes',activityId:null,complete:false})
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
})
