import {
  activityEngineRuntime,
  blockedResumeRuntime,
  class1ColoursRuntime,
  completeResumeRuntime,
  lessonResumeRuntime,
  likesRedirectRuntime,
  routeResumeRuntime,
  spokenStoryRuntime,
  STUDENT_CLASSROOM_RUNTIME_VERSION,
} from '../../src/services/student-classroom-runtime'

describe('versioned student classroom runtime contract',()=>{
  it('keeps the existing KG and ordinary published lesson path on the shared ActivityEngine',()=>{
    expect(activityEngineRuntime()).toEqual({
      version:STUDENT_CLASSROOM_RUNTIME_VERSION,kind:'activity-engine',presentation:'standard',
    })
    expect(activityEngineRuntime('g00-l01')).toMatchObject({
      kind:'activity-engine',presentation:'standard',experienceId:'g00-l01',
    })
  })

  it('selects the current Class 1 First Day ActivityEngine presentation without changing its renderer',()=>{
    expect(activityEngineRuntime('g01-l01')).toEqual({
      version:1,kind:'activity-engine',presentation:'class1-first-day',experienceId:'g01-l01',
    })
  })

  it('describes the separately authorized Hello and Colours student adapters',()=>{
    expect(spokenStoryRuntime()).toEqual({
      version:1,kind:'spoken-story',experienceId:'spoken-v2-g01-l01',
    })
    expect(class1ColoursRuntime()).toEqual({
      version:1,kind:'dedicated-page',page:'class1-colours',experienceId:'spoken-v2-g01-l02',
    })
  })

  it('keeps the approved Class 4 redirect explicit and exact',()=>{
    expect(likesRedirectRuntime()).toEqual({
      version:1,kind:'redirect',path:'/student/likes-and-dislikes',experienceId:'spoken-v2-g04-l01',
    })
  })

  it('resumes only to server-returned lesson/activity, approved route, blocked, or complete state',()=>{
    expect(lessonResumeRuntime('lesson-id','activity-id')).toEqual({
      version:1,kind:'lesson',lessonId:'lesson-id',activityId:'activity-id',
    })
    expect(routeResumeRuntime('/student/greetings')).toEqual({
      version:1,kind:'route',path:'/student/greetings',
    })
    expect(blockedResumeRuntime()).toEqual({
      version:1,kind:'blocked',reason:'awaiting-approved-content',
    })
    expect(completeResumeRuntime()).toEqual({version:1,kind:'complete'})
  })
})
