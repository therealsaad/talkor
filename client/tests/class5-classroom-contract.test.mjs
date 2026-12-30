import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
const client = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const root = path.join(client, 'features/lessons/grades/class-05/level-01')
const read = p => fs.readFileSync(path.join(root,p),'utf8')
const classroom = read('DescribingPeopleClassroom.tsx')
const scene = read('SceneStageContent.tsx')
const dock = read('SmartMicDock.tsx')
const css = read('describing-people.module.css')
test('Class 5 student and guarded teacher use the real shared classroom, not Hello preview or fake mic states', () => {
  assert.match(fs.readFileSync(path.join(client,'app/school/spoken-v2/story/[id]/page.tsx'),'utf8'), /if \(id === 'spoken-v2-g05-l01'\) return <DescribingPeoplePreview division=\{division\}/)
  assert.match(read('LevelExperience.tsx'), /StaffCurriculumPreviewGuard grade=\{5\}/)
  assert.match(read('LevelExperience.tsx'), /<DescribingPeopleClassroom audience="staff"/)
  assert.match(fs.readFileSync(path.join(client,'app/student/describing-people/page.tsx'),'utf8'), /<DescribingPeopleClassroom[\s\S]*audience="student"/)
  assert.match(classroom, /<JulieGardenActor/)
  assert.doesNotMatch(classroom, /fullBody=\{true\}|setPreviewOverride/)
  assert.doesNotMatch(dock, /showStatePreview|onPreviewState/)
  assert.match(css, /grid-template-areas: "dialogue dialogue" "julie pupils"/)
  assert.match(css, /grid-area: julie/)
  assert.match(css, /grid-area: pupils/)
  assert.match(css, /overflow-y: auto/)
})
test('one capture, real audio feedback before server saved cursor, and no visible independent answers', () => {
  assert.match(classroom, /if \(busyRef.current \|\| pendingAckRef.current\) return/)
  const result = classroom.slice(classroom.indexOf('const handleTurnResult'), classroom.indexOf('const beginListening ='))
  assert.ok(result.indexOf('await playBase64Audio') < result.indexOf('apiClient<{ cursor: number; total: number }>'))
  assert.ok(result.indexOf('saved.cursor !== sessionIndex + 1') < result.indexOf('setCompletedIds'))
  assert.match(classroom, /silenceRetries.current <= 2/)
  assert.match(classroom, /\/word`/)
  assert.doesNotMatch(classroom, /new SpeechSynthesisUtterance/)
  assert.match(scene, /const hideAnswers = isAssessment \|\| session.order === 11/)
  assert.match(dock, /const isAssessment = independent \|\| sentenceMode === 'assessment'/)
  assert.doesNotMatch(dock, /extractBlankFills/)
})
