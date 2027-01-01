import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
const read=p=>readFile(new URL('../../'+p,import.meta.url),'utf8')
test('Colours live rehearsal is staff-only and explicitly enabled, never writes student progress',async()=>{
 const [staff,student,route,view,hook]=await Promise.all(['backend/src/routes/spoken-v2-staff-voice.routes.ts','backend/src/routes/spoken-v2-student.routes.ts','backend/src/routes/spoken-v2-colours-review.routes.ts','client/features/lessons/grades/class-01/level-02/ColoursVoiceRehearsal.tsx','client/features/lessons/use-story-voice.ts'].map(read))
 assert.match(staff,/router.use\('\/colours',coloursReview\)/)
 assert.doesNotMatch(student,/colours-review|coloursReview/)
 assert.match(route,/requireRole\('TEACHER','SCHOOL_ADMIN'\)/)
 assert.match(route,/TALKORA_COLOURS_STAFF_REHEARSAL_ENABLED/)
 assert.match(route,/detectLanguage:true/)
 assert.match(route,/classifyColoursAttempt/)
 assert.doesNotMatch(route,/recordTeachingPractice|GuidedClassroomProgress|recordHelloPractice/)
 assert.match(view,/JulieGardenActor/)
 assert.match(view,/step.listenAfter\?'practice':'listen'/)
 assert.match(hook,/if\(coloursReview\)await play\(prompt,'live'\);else await play\(prompt,'fixed'\)/)
})

test('student Colours uses the shared guided player only after the authenticated grant',async()=>{
 const [student,route,progress,view,hook]=await Promise.all(['backend/src/routes/spoken-v2-student.routes.ts','backend/src/routes/spoken-v2-colours-guided.routes.ts','backend/src/services/colours-guided-progress.ts','client/features/lessons/grades/class-01/level-02/StudentColours.tsx','client/features/lessons/use-story-voice.ts'].map(read))
 assert.match(student,/router.use\('\/colours',guidedColours\)/)
 assert.match(route,/verifyGuidedTicket/)
 assert.match(route,/acknowledgeColours/)
 assert.match(progress,/TALKORA_COLOURS_STUDENT_ENABLED/)
 assert.match(progress,/studentConsentApproved/)
 assert.match(progress,/advanceGuidedCursor/)
 assert.match(view,/Class1AdventurePlayer/)
 assert.match(view,/eligible&&state==='ready'/)
 assert.match(hook,/\/spoken-v2-student\/colours/)
})

test('canonical student lesson route selects Colours only after a grade-authorized package',async()=>{
 const lesson=await read('client/app/student/lesson/[id]/page.tsx')
 assert.match(lesson,/curriculumService.getLessonPackage\(lessonId\)/)
 assert.match(lesson,/student\?\.grade===1 && lesson\.grade===1 && lesson\.lesson\.id===lessonId && lesson\.experienceId==='spoken-v2-g01-l02'\) return <StudentColours/)
 assert.ok(lesson.indexOf('return <StudentColours')<lesson.indexOf('if (!lesson.activities.length)'))
 assert.match(lesson,/return <StoryPlayer/)
})

test('completion offers a server-resolved next lesson and colours choreography remains scoped',async()=>{
 const [player,actor,css,studentView,art]=await Promise.all([
  'client/features/lessons/Class1AdventurePlayer.tsx',
  'client/features/lessons/JulieGardenActor.tsx',
  'client/features/lessons/julie-garden-actor.module.css',
  'client/features/lessons/grades/class-01/level-02/StudentColours.tsx',
  'client/features/lessons/grades/class-01/level-02/ColourObjectArt.tsx',
 ].map(read))
 assert.match(player,/guidedState&&guidedState.cursor===guidedState.total/)
 assert.match(player,/\['spoken-v2-g01-l01','spoken-v2-g01-l02'\]\.includes\(plan\.levelId\)/)
 assert.match(player,/data-next-approved-level/)
 assert.match(player,/coloursChoreography=\{plan.levelId==='spoken-v2-g01-l02'\}/)
 assert.match(player,/!hidePictureLabels&&pictureWords\.length===1\?presentation\.wordAccent\?\.\(pictureWords\[0\]\):undefined/)
 assert.match(actor,/data-julie-theme/)
 assert.match(actor,/celebratingPose/)
 assert.match(actor,/\(coloursChoreography\|\|campusChoreography\)&&phase==='feedback'\?celebratingPose/)
 assert.match(css,/prefers-reduced-motion:reduce/)
 assert.match(css,/\.activeColourHalo\{display:none\}/)
 assert.match(studentView,/initialGuidedState=\{initialGuidedState\}/)
 assert.match(studentView,/autoStart=\{autoStart\}/)
 for(const colour of ['red','blue','green','yellow','black','white','pink','orange','brown','purple']){
  assert.match(art,new RegExp(`colour === '${colour}'`))
 }
 assert.doesNotMatch(art,/<text\b/i)
})
