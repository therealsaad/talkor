import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { fileURLToPath } from 'node:url'
const read=p=>fs.readFileSync(fileURLToPath(new URL(p,import.meta.url)),'utf8')
const root='../features/lessons/grades/class-05/level-02/'
const classroom=read(root+'HealthDoctorClassroom.tsx')
const route=read('../../backend/src/routes/spoken-v2-health-doctor.routes.ts')
const service=read('../../backend/src/services/health-doctor-practice.ts')
test('both audiences share the guarded real clinic',()=>{
  assert.match(read('../app/school/spoken-v2/story/[id]/page.tsx'), /if \(id === 'spoken-v2-g05-l02'\) return <HealthDoctorPreview division=\{division\}/)
  assert.match(read(root+'LevelExperience.tsx'), /StaffCurriculumPreviewGuard grade=\{5\}/)
  assert.match(read(root+'LevelExperience.tsx'), /<HealthDoctorClassroom audience="staff"/)
  assert.match(read('../app/student/health-and-doctor/page.tsx'), /<HealthDoctorClassroom[\s\S]*audience="student"/)
  assert.match(classroom, /<JulieGardenActor/)
  assert.doesNotMatch(classroom, /new SpeechSynthesisUtterance|setPreviewOverride/)
})
test('feedback playback gates saving; server enforces staged attempts and signed progress',()=>{
  const result=classroom.slice(classroom.indexOf('const handleTurnResult'),classroom.indexOf('const beginListening ='))
  assert.ok(result.indexOf('await playBase64Audio')<result.indexOf('apiClient<{ cursor: number; total: number }>'))
  assert.ok(result.indexOf('saved.cursor !== sessionIndex + 1')<result.indexOf('setCompletedIds'))
  assert.match(result,/res.stage !== 3/)
  assert.match(route,/verifyStages\(scope,sessionId,ticket,teacherContext\)/)
  assert.match(route,/evaluation.accepted\?await healthDoctorPractice.receipt/)
  assert.match(service,/healthDoctorStudentPublicationFilter/)
  assert.match(service,/requiredLevelId: level1Release.levelId/)
  assert.match(service,/hasCompletedDescribingPeople/)
})
test('all 16 sessions contain reviewed guided stages and distinct landscape scenes',()=>{
  const curriculum=JSON.parse(read('../../backend/src/curriculum/spoken-v2/health-and-doctor.json'))
  const steps=JSON.parse(read('../../backend/src/curriculum/spoken-v2/health-and-doctor-practice-steps.json'))
  assert.equal(curriculum.sessions.length,16)
  assert.equal(Object.values(steps).flat().length,48)
  assert.equal(new Set(Object.values(curriculum.scenes).map(s=>s.landscape)).size,6)
  for(const session of curriculum.sessions){
    assert.equal(steps[session.order].length,3)
    assert.ok(session.teacherPrompt.en)
  }
})

test('barge-in is local-only, permission-gated, and clarification cannot grant progress',()=>{
  const monitor=read(root+'clinic-barge-in.ts')
  assert.match(monitor,/state!=='granted'/)
  assert.match(monitor,/echoCancellation===true/)
  assert.match(monitor,/stop\(\)\s+onInterrupt\(\)/)
  assert.doesNotMatch(monitor,/new MediaRecorder|fetch\(|apiClient/)
  assert.match(classroom,/!res.advance && res.retry && !muted/)
  assert.match(classroom,/audio.pause\(\)\s+done\(undefined, true\)/)
  assert.match(classroom,/form.append\('intent', clarifyOnly.current \? 'clarify' : 'answer'\)/)
  assert.match(route,/intent==='clarify'\?healthInterruptionHelp/)
  const help=route.slice(route.indexOf('if(help)'),route.indexOf('if(stage<HEALTH_ASSESSMENT_STAGE)',route.indexOf('if(help)')))
  assert.match(help,/advance:false/)
  assert.doesNotMatch(help,/receipt\(/)
  assert.doesNotMatch(service,/clinicRuntimeCertification/)
  assert.match(read('../../backend/src/config/student-classroom-publication.ts'),/STUDENT_PUBLICATION_AUTHORITY/)
})

