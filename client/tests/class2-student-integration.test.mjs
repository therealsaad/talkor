import assert from 'node:assert/strict'
import { test } from 'node:test'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

function read(relativePath) {
  return readFileSync(fileURLToPath(new URL(relativePath, import.meta.url)), 'utf8')
}

test('canonical Class 2 lesson route renders the immersive student world and contract homework', () => {
  const stage = read('../components/student/lesson/immersive-lesson-stage.tsx')
  const page = read('../app/student/lesson/[id]/page.tsx')
  const curriculum = read('../services/curriculum-service.ts')

  assert.match(stage, /Class2StudentWorld/)
  assert.match(stage, /experienceId === 'g02-l01'/)
  assert.match(page, /chapterIntroduction=\{lesson\.experienceId === 'g02-l01' \? lesson\.class2ChapterIntroduction : undefined\}/)
  assert.match(page, /localDraftAcceptance=\{lesson\.localDraftAcceptance === true\}/)
  assert.match(page, /lesson\.class2Homework\?\.length/)
  assert.match(curriculum, /class2ChapterIntroduction\?: string/)
  assert.match(curriculum, /class2Homework\?: string\[\]/)
  assert.match(curriculum, /localDraftAcceptance\?: boolean/)
})

test('Class 2 never uses device speech; explicit local real voice reuses the authenticated lesson engine', () => {
  const world = read('../features/lessons/grades/class-02/level-01/Class2StudentWorld.tsx')
  const engine = read('../components/lessons/lesson-experience.tsx')
  assert.doesNotMatch(world, /speechSynthesis|SpeechSynthesisUtterance/)
  assert.match(world, /typing \|\| props\.localDraftAcceptance && !props\.audioEnabled/)
  assert.match(world, /if \(!answer \|\| !canType \|\| submittedRef\.current\) return/)
  assert.match(world, /props\.onSubmitText\(answer, inputLanguage\)/)
  assert.match(engine, /NEXT_PUBLIC_CLASS2_LOCAL_REAL_VOICE === 'true'/)
  assert.match(engine, /localRealVoice \|\| \(\(/)
  assert.match(engine, /const receiptRequired = firstDayV3 \|\| experienceId === 'g02-l01' && !localDraftAcceptance/)
})

test('canonical scene uses all twelve activity-specific pictures and never exposes listening answers', () => {
  const world = read('../features/lessons/grades/class-02/level-01/Class2StudentWorld.tsx')
  const props = read('../features/lessons/grades/class-02/level-01/Class2SceneProp.tsx')
  const css = read('../features/lessons/grades/class-02/level-01/class2-student-world.module.css')
  const contract = JSON.parse(read('../../artifacts/class2-education-quality/g02-l01-contract-draft.json'))
  const keys = [...props.matchAll(/'(class2-l01-v1-[^']+)': \{/g)].map(match => match[1])
  assert.deepEqual(keys.sort(), contract.activities.map(activity => activity.key).sort())
  for (const activity of contract.activities.filter(activity => activity.type === 'LISTENING')) {
    assert.ok(props.includes(`'${activity.key}': { kind: 'sound', label: 'Listen carefully', interactive: false }`))
  }
  assert.match(props, /independent-feeling': \{ kind: 'postcard',[^\n]+interactive: false/)
  assert.doesNotMatch(props, /voiceService|progressService|submitAttempt|onAdvance|onSubmitText/)
  assert.match(world, /<Class2SceneProp key=\{props.activity.id\}/)
  assert.match(world, /props.isRecording \? 'listening' : props.isJulieSpeaking \? 'speaking' : props.isProcessing \? 'thinking'/)
  assert.match(world, /props.isCompleted \? \(props.localDraftAcceptance \? 'encouraging' : 'celebrating'\)/)
  assert.match(css, /prefers-reduced-motion:reduce/)
  assert.match(css, /orientation:portrait/)
  assert.match(css, /voiceBars/)
})

test('published Class 2 uses the existing grade-authorized package and reviewed audio before the shared microphone loop', () => {
  const service = read('../../backend/src/services/student-lesson-fast.service.ts')
  const engine = read('../components/lessons/lesson-experience.tsx')
  assert.match(service, /const class2Contract = resolveClass2StudentContract\(/)
  assert.match(service, /experienceId: class2Contract \? 'g02-l01'/)
  assert.match(service, /class2Homework: class2Contract.homework/)
  assert.match(service, /class2Contract \? \{ settings: omitClass2LessonContract\(lesson.settings\)/)
  assert.match(engine, /const initialLine = reviewedClass2Line \|\|/)
  assert.match(engine, /!interrupted && !spokenTurnIds\.current\.has\(currentTurn\.id\)/)
  assert.match(engine, /interruptedTurn\.current\?\.id === currentTurn\?\.id/)
  assert.match(engine, /currentTurn\?\.validatedSupport === true/)
  assert.match(engine, /spokenTurnIds.current.add\(lastTurn.id\)/)
})

test('voice dock distinguishes listening, speaking, processing and optional keyboard without bypassing teacher readiness', () => {
  const world = read('../features/lessons/grades/class-02/level-01/Class2StudentWorld.tsx')
  const css = read('../features/lessons/grades/class-02/level-01/class2-student-world.module.css')
  assert.match(world, /Your turn — tap to speak/)
  assert.match(world, /Speak now — I am listening/)
  assert.match(world, /Miss Julie is thinking/)
  assert.match(world, /Type instead/)
  assert.ok(world.includes("const canType = props.teacherReady && !busy && !props.isRecording && !props.isCompleted"))
  assert.match(css, /turnInvite/)
  assert.match(css, /prefers-reduced-motion:reduce/)
})

test('adventure illustration mapping covers every canonical activity without disclosing listening answers', () => {
  const art = read('../features/lessons/grades/class-02/level-01/Class2AdventureArt.tsx')
  const world = read('../features/lessons/grades/class-02/level-01/Class2StudentWorld.tsx')
  const prop = read('../features/lessons/grades/class-02/level-01/Class2SceneProp.tsx')
  const css = read('../features/lessons/grades/class-02/level-01/class2-student-world.module.css')
  const contract = JSON.parse(read('../../artifacts/class2-education-quality/g02-l01-contract-draft.json'))
  const entries = [...art.matchAll(/'(class2-l01-v1-[^']+)': '([^']+)'/g)].map(m => [m[1], m[2]])
  const byKey = new Map(entries)
  assert.equal(entries.length, contract.activities.length)
  assert.deepEqual([...byKey.keys()].sort(), contract.activities.map(a => a.key).sort())
  for (const a of contract.activities.filter(a => a.type === 'LISTENING')) assert.equal(byKey.get(a.key), 'listening')
  assert.equal(byKey.get('class2-l01-v1-independent-feeling'), 'courtyard')
  assert.ok(prop.includes('<Class2AdventureArt kind={art}/>'))
  assert.ok(art.includes('/miss-julie/teaching.webp'))
  assert.doesNotMatch(art, /onSubmitText|onAdvance|submitAttempt|voiceService/)
  assert.match(world, /ambientMotion/)
  assert.match(css, /prefers-reduced-motion:reduce/)
})
