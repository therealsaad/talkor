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
