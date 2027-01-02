import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { test } from 'node:test'
import ts from 'typescript'

const root = new URL('../../', import.meta.url)

async function loadTypeScript(path) {
  const source = await readFile(new URL(path, root), 'utf8')
  const output = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText
  const loaded = {}
  new Function('exports', output)(loaded)
  return loaded
}

test('Grade 3 Level 2 authors a complete, privacy-safe beginner unit', async () => {
  const [{ config }, { MY_FAMILY_HOME_UNIT_PLAN: plan, activities, suggestedActivities }] = await Promise.all([
    loadTypeScript('features/lessons/grades/class-03/level-02/config.ts'),
    loadTypeScript('features/lessons/grades/class-03/level-02/activities.ts'),
  ])

  assert.equal(config.id, 'g03-l02')
  assert.equal(config.title, 'My Family and Home')
  assert.equal(config.studentPlayable, false)
  assert.deepEqual(suggestedActivities.map(({ label }) => label), [
    'Learn: Family and home words',
    'Use: Sentence patterns',
    'Perform: Visit an imaginary home',
    'Review: Recall and describe',
    'Unit Check: Speak about family and home',
  ])
  assert.equal(plan.vocabularyCards.length, 13)
  assert.ok(plan.vocabularyCards.every(({ meaning, pronunciation, example }) => meaning && pronunciation && example))
  assert.equal(plan.sentencePatterns.length, 5)
  assert.equal(plan.rolePlayPrompts.length, 7)
  assert.match(plan.privacyNote, /imaginary family/)
  assert.match(plan.privacyNote, /Never ask for a full address/)
  assert.match(plan.unitCheck.successCriteria, /not scored/)
  assert.equal(activities.length, 5)
  assert.ok(activities.every(({ approved }) => approved === false))
})

test('Level 2 uses the authenticated Grade 3 student scene, not a separate classroom engine', async () => {
  const [dispatcher, world, registry] = await Promise.all([
    readFile(new URL('components/student/lesson/immersive-lesson-stage.tsx', root), 'utf8'),
    readFile(new URL('features/lessons/grades/class-03/level-01/Grade3AboutMeWorld.tsx', root), 'utf8'),
    readFile(new URL('features/lessons/registry.ts', root), 'utf8'),
  ])

  assert.match(registry, /'g03-l02': \(\) => import\('\.\/grades\/class-03\/level-02'\)/)
  assert.match(dispatcher, /experienceId === 'g03-l01' \|\| experienceId === 'g03-l02'[\s\S]*Grade3AboutMeWorld/)
  assert.match(world, /props\.experienceId === 'g03-l02' \? 'My Family and Home'/)
  assert.match(world, /Level7MissJulie/)
  assert.match(world, /const julieState: MissJulieState/)
  assert.match(world, /props\.onStartMic/)
  assert.match(world, /props\.onAdvance/)
})

test('Grade 3 staff previews do not start student-only voice sessions', async () => {
  const lesson = await readFile(new URL('components/lessons/lesson-experience.tsx', root), 'utf8')

  assert.match(lesson, /grade3StaffPreview = Boolean\(localDraftAcceptance && \(experienceId === 'g03-l01' \|\| experienceId === 'g03-l02'\)\)/)
  assert.match(lesson, /voiceChoiceMode \|\| grade3StaffPreview \? Promise\.resolve\(null\)/)
  assert.match(lesson, /transcribeStaffPreviewAudio\(blob, durationMs, experienceId as 'g03-l01' \| 'g03-l02'\)/)
})
