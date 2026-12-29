import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { test } from 'node:test'
import ts from 'typescript'

const lessonPage=await readFile(new URL('../app/student/lesson/[id]/page.tsx',import.meta.url),'utf8')
const resumePage=await readFile(new URL('../app/student/continue/page.tsx',import.meta.url),'utf8')

const source=await readFile(new URL('../services/classroom-runtime.ts',import.meta.url),'utf8')
const compiled=ts.transpileModule(source,{
  compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022},
}).outputText
const runtime={}
new Function('exports',compiled)(runtime)

test('server descriptor selects the shared ActivityEngine and Class 1 visual wrapper',()=>{
  assert.deepEqual(runtime.resolveStudentLessonRuntime({
    grade:0,experienceId:'g00-l01',
    runtime:{version:1,kind:'activity-engine',presentation:'standard',experienceId:'g00-l01'},
  }),{version:1,kind:'activity-engine',presentation:'standard',experienceId:'g00-l01'})
  assert.deepEqual(runtime.resolveStudentLessonRuntime({
    grade:1,experienceId:'g01-l01',
    runtime:{version:1,kind:'activity-engine',presentation:'class1-first-day',experienceId:'g01-l01'},
  }),{version:1,kind:'activity-engine',presentation:'class1-first-day',experienceId:'g01-l01'})
})

test('spoken Hello and Colours keep their existing dedicated student experiences',()=>{
  assert.equal(runtime.resolveStudentLessonRuntime({
    experienceId:'spoken-v2-g01-l01',
    runtime:{version:1,kind:'spoken-story',experienceId:'spoken-v2-g01-l01'},
  }).kind,'spoken-story')
  assert.deepEqual(runtime.resolveStudentLessonRuntime({
    experienceId:'spoken-v2-g01-l02',
    runtime:{version:1,kind:'dedicated-page',page:'class1-colours',experienceId:'spoken-v2-g01-l02'},
  }),{version:1,kind:'dedicated-page',page:'class1-colours',experienceId:'spoken-v2-g01-l02'})
})

test('the approved legacy Class 4 redirect is represented by an exact descriptor',()=>{
  assert.deepEqual(runtime.resolveStudentLessonRuntime({
    grade:4,studentRoute:'/student/likes-and-dislikes',
    runtime:{version:1,kind:'redirect',path:'/student/likes-and-dislikes',experienceId:'spoken-v2-g04-l01'},
  }),{version:1,kind:'redirect',path:'/student/likes-and-dislikes',experienceId:'spoken-v2-g04-l01'})
})

test('older backend responses remain compatible without inventing new release paths',()=>{
  assert.deepEqual(runtime.resolveStudentLessonRuntime({experienceId:'g02-l01'}),{
    version:1,kind:'activity-engine',presentation:'standard',experienceId:'g02-l01',
  })
  assert.deepEqual(runtime.resolveStudentLessonRuntime({experienceId:'g01-l01'}),{
    version:1,kind:'activity-engine',presentation:'class1-first-day',experienceId:'g01-l01',
  })
  assert.equal(runtime.resolveStudentLessonRuntime({experienceId:'spoken-v2-g01-l01'}).kind,'spoken-story')
  assert.equal(runtime.resolveStudentLessonRuntime({studentRoute:'/student/likes-and-dislikes'}).kind,'redirect')
})

test('resume descriptor chooses only backend-provided lesson, activity, route, blocked or complete',()=>{
  assert.deepEqual(runtime.resolveStudentResumeRuntime({
    lessonId:'lesson-1',activityId:'activity-2',complete:false,
    runtime:{version:1,kind:'lesson',lessonId:'lesson-1',activityId:'activity-2'},
  }),{version:1,kind:'lesson',lessonId:'lesson-1',activityId:'activity-2'})
  assert.deepEqual(runtime.resolveStudentResumeRuntime({
    lessonId:null,activityId:null,complete:false,studentRoute:'/student/greetings',
    runtime:{version:1,kind:'route',path:'/student/greetings'},
  }),{version:1,kind:'route',path:'/student/greetings'})
  assert.deepEqual(runtime.resolveStudentResumeRuntime({
    lessonId:null,activityId:null,complete:false,blocked:true,
    runtime:{version:1,kind:'blocked',reason:'awaiting-approved-content'},
  }),{version:1,kind:'blocked',reason:'awaiting-approved-content'})
  assert.deepEqual(runtime.resolveStudentResumeRuntime({
    lessonId:null,activityId:null,complete:true,
    runtime:{version:1,kind:'complete'},
  }),{version:1,kind:'complete'})
})

test('legacy resume fields remain compatible while blocked and complete states stay distinct',()=>{
  assert.equal(runtime.resolveStudentResumeRuntime({
    lessonId:'lesson-1',activityId:null,complete:false,
  }).kind,'lesson')
  assert.equal(runtime.resolveStudentResumeRuntime({
    lessonId:null,activityId:null,studentRoute:'/student/toys-and-play',complete:false,
  }).path,'/student/toys-and-play')
  assert.equal(runtime.resolveStudentResumeRuntime({
    lessonId:null,activityId:null,complete:false,blocked:true,
  }).kind,'blocked')
  assert.equal(runtime.resolveStudentResumeRuntime({
    lessonId:null,activityId:null,complete:true,
  }).kind,'complete')
})

test('an unsupported descriptor version falls back to the existing safe package fields',()=>{
  assert.deepEqual(runtime.resolveStudentLessonRuntime({
    experienceId:'g02-l01',runtime:{version:99,kind:'future-renderer'},
  }),{version:1,kind:'activity-engine',presentation:'standard',experienceId:'g02-l01'})
})

test('student lesson UI dispatches from the API contract while preserving approved visuals',()=>{
  assert.match(lessonPage,/resolveStudentLessonRuntime\(data\)/)
  assert.match(lessonPage,/runtime\.kind==='spoken-story'/)
  assert.match(lessonPage,/runtime\.kind==='dedicated-page'/)
  assert.match(lessonPage,/runtime\.kind!=='activity-engine'/)
  assert.match(lessonPage,/runtime\.presentation === 'class1-first-day'/)
  assert.match(lessonPage,/<Class1Immersion voiceOnly=\{firstDayReady\}>/)
  assert.match(lessonPage,/<ActivityEngine/)
  assert.match(lessonPage,/<StudentColours key=\{lessonId\}\/>/)
  assert.doesNotMatch(lessonPage,/student\.grade===4&&data\.grade===4&&data\.studentRoute/)
})

test('student resume uses server runtime descriptors and retains KG-specific resume',()=>{
  assert.match(resumePage,/resolveStudentResumeRuntime\(current\)/)
  assert.match(resumePage,/runtime\.kind==='route'/)
  assert.match(resumePage,/runtime\.kind==='lesson'/)
  assert.match(resumePage,/runtime\.kind==='blocked'/)
  assert.match(resumePage,/nextKGStudentRoute\(\)/)
  assert.doesNotMatch(resumePage,/spoken-v2-student\/likes/)
  assert.doesNotMatch(resumePage,/student\?\.grade===4/)
})

test('malformed lesson descriptors cannot introduce an external or unapproved redirect',()=>{
  assert.deepEqual(runtime.resolveStudentLessonRuntime({
    experienceId:'g02-l01',
    runtime:{version:1,kind:'redirect',path:'//evil.example',experienceId:'spoken-v2-g04-l01'},
  }),{version:1,kind:'activity-engine',presentation:'standard',experienceId:'g02-l01'})
  assert.equal(runtime.resolveStudentLessonRuntime({
    studentRoute:'/student/likes-and-dislikes',
    runtime:{version:1,kind:'redirect',path:'https://evil.example',experienceId:'spoken-v2-g04-l01'},
  }).path,'/student/likes-and-dislikes')
})

test('malformed resume descriptors fall back to safe server lesson fields',()=>{
  assert.deepEqual(runtime.resolveStudentResumeRuntime({
    lessonId:'lesson-1',activityId:'activity-2',complete:false,
    runtime:{version:1,kind:'route',path:'https://evil.example'},
  }),{version:1,kind:'lesson',lessonId:'lesson-1',activityId:'activity-2'})
  assert.equal(runtime.resolveStudentResumeRuntime({
    lessonId:null,activityId:null,complete:false,
    runtime:{version:1,kind:'route',path:'//evil.example'},
  }).kind,'complete')
})
