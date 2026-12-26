import assert from 'node:assert/strict'
import { readFile, stat } from 'node:fs/promises'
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

test('Grade 3 Level 1 follows the supplied A1 About Me specification and remains unpublished', async () => {
  const { config } = await loadTypeScript('features/lessons/grades/class-03/level-01/config.ts')

  assert.equal(config.id, 'g03-l01')
  assert.equal(config.title, 'About Me')
  assert.equal(config.editorialStatus, 'draft')
  assert.equal(config.studentPlayable, false)
  assert.equal(config.syllabus.syllabusVerified, false)
  assert.match(config.syllabus.sourceBook, /User-supplied English Speaking Syllabus/)
  assert.deepEqual(config.learningPolicy.marathiSupport, {
    language: 'mr-IN',
    level: 'medium',
    trigger: 'when-stuck',
  })
})

test('the unit plan includes the four weeks, target words, and unit-check progression rule', async () => {
  const { ABOUT_ME_UNIT_PLAN, activities } = await loadTypeScript('features/lessons/grades/class-03/level-01/activities.ts')

  assert.deepEqual(ABOUT_ME_UNIT_PLAN.vocabulary, [
    'age', 'class', 'hobby', 'favourite', 'live',
    'school', 'friend', 'birthday', 'village', 'city',
  ])
  assert.deepEqual(ABOUT_ME_UNIT_PLAN.vocabularyCards.map(({ word }) => word), ABOUT_ME_UNIT_PLAN.vocabulary)
  assert.ok(ABOUT_ME_UNIT_PLAN.vocabularyCards.every(({ meaning, example }) => meaning && example))
  assert.ok(ABOUT_ME_UNIT_PLAN.vocabularyCards.every(({ pronunciation }) => pronunciation))
  assert.equal(ABOUT_ME_UNIT_PLAN.sentencePatterns.length, 5)
  assert.equal(ABOUT_ME_UNIT_PLAN.guidedPractice.length, 3)
  assert.equal(ABOUT_ME_UNIT_PLAN.modelIntroduction.length, 5)
  assert.equal(ABOUT_ME_UNIT_PLAN.pronunciationTargets.clusters.length, 3)
  assert.equal(ABOUT_ME_UNIT_PLAN.pronunciationTargets.endings.length, 3)
  assert.deepEqual(ABOUT_ME_UNIT_PLAN.weeks.map(({ stage }) => stage), ['Learn', 'Use', 'Perform', 'Review'])
  assert.ok(ABOUT_ME_UNIT_PLAN.reviewActivity)
  assert.equal(ABOUT_ME_UNIT_PLAN.unitCheck.task, 'Say five target words and introduce yourself in five simple sentences.')
  assert.match(ABOUT_ME_UNIT_PLAN.unitCheck.successCriteria, /transcript evaluator/)
  assert.match(ABOUT_ME_UNIT_PLAN.unitCheck.successCriteria, /not scored/)
  assert.match(ABOUT_ME_UNIT_PLAN.unitCheck.progressionRule, /evaluator verifies/)
  assert.equal(ABOUT_ME_UNIT_PLAN.unitCheck.scoringStatus, 'Evidence only. No numeric pronunciation score or acoustic pronunciation analysis.')
  const { PERFORM_PROMPTS } = await loadTypeScript('features/lessons/grades/class-03/level-01/activities.ts')
  assert.equal(PERFORM_PROMPTS.length, 7)
  assert.equal(activities.length, 5)
  assert.ok(activities.every(({ approved }) => approved === false))
})

test('the student route uses the Class 2 scene backgrounds for Grade 3', async () => {
  const [level1Assets, level2Assets, route, preview, world] = await Promise.all([
    readFile(new URL('features/lessons/grades/class-03/level-01/assets.json', root), 'utf8'),
    readFile(new URL('features/lessons/grades/class-03/level-02/assets.json', root), 'utf8'),
    readFile(new URL('app/student/lesson/[id]/page.tsx', root), 'utf8'),
    readFile(new URL('features/lessons/LevelDraftPreview.tsx', root), 'utf8'),
    readFile(new URL('features/lessons/grades/class-03/level-01/Grade3AboutMeWorld.tsx', root), 'utf8'),
  ])
  const manifests = [JSON.parse(level1Assets), JSON.parse(level2Assets)]
  const imagePaths = manifests.flatMap(({ images }) => images.map(({ path }) => path))
  const imageStats = await Promise.all(imagePaths.map(path => stat(new URL(`public${path}`, root))))

  assert.deepEqual(manifests.map(({ levelId }) => levelId), ['g03-l01', 'g03-l02'])
  assert.ok(imagePaths.every(path => path.startsWith('/lessons/class-02/level-01/backgrounds/')))
  assert.ok(imageStats.every(({ size }) => size > 0))
  assert.doesNotMatch(route, /lesson\.grade === 3[\s\S]*classroom-background\.webp/)
  assert.match(preview, /config\.grade === 3[\s\S]*classroom-background\.webp/)
  assert.match(world, /class2SceneEnvironments/)
  assert.match(world, /data-environment=\{environment\.id\}/)
  assert.match(world, /sceneByActivity/)
  assert.match(world, /gsap\.timeline\(\)/)
  assert.match(world, /useReducedMotion/)
  assert.match(world, /grade3Background/)
})

test('the curriculum teaching preview selects the dedicated Grade 3 Level 1 view', async () => {
  const [dispatcher, experience] = await Promise.all([
    readFile(new URL('features/curriculum-explorer/TeachingPreview.tsx', root), 'utf8'),
    readFile(new URL('features/lessons/grades/class-03/level-01/LevelExperience.tsx', root), 'utf8'),
  ])

  assert.match(dispatcher, /Class3Level1StaffPreview[\s\S]*class-03\/level-01\/LevelExperience/)
  assert.match(dispatcher, /props\.plan\.config\.id === 'g03-l01'[\s\S]*Class3Level1StaffPreview/)
  assert.match(experience, /ActivityEngine/)
  assert.match(experience, /Opening About Me/)
})

test('Grade 3 student world is driven by shared lesson-engine callbacks and Miss Julie assets', async () => {
  const [preview, experience, world] = await Promise.all([
    readFile(new URL('features/lessons/grades/class-03/level-01/AboutMeStaffPreview.tsx', root), 'utf8'),
    readFile(new URL('features/lessons/grades/class-03/level-01/LevelExperience.tsx', root), 'utf8'),
    readFile(new URL('features/lessons/grades/class-03/level-01/Grade3AboutMeWorld.tsx', root), 'utf8'),
  ])

  assert.match(preview, /Start Lesson/)
  assert.match(experience, /ActivityEngine/)
  assert.match(experience, /experienceId=\{config\.id\}/)
  assert.match(experience, /localDraftAcceptance/)
  assert.match(experience, /Welcome to About Me/)
  assert.match(world, /data-grade3-student-world/)
  assert.match(world, /Level7MissJulie/)
  assert.match(world, /const julieState: MissJulieState/)
  assert.match(world, /grade3Background/)
  assert.match(world, /onClick=\{props\.isRecording \? props\.onStopMic/)
  assert.doesNotMatch(world, /SpeechRecognition|SpeechSynthesis|<input|speechSynthesis/)
})

test('the staff preview includes all word, sentence, role-play and review steps without student progress', async () => {
  const [world, staffWorld, plan] = await Promise.all([
    readFile(new URL('features/lessons/grades/class-03/level-01/Grade3AboutMeWorld.tsx', root), 'utf8'),
    readFile(new URL('features/lessons/grades/class-03/level-01/Grade3AboutMeStaffWorld.tsx', root), 'utf8'),
    loadTypeScript('features/lessons/grades/class-03/level-01/activities.ts'),
  ])

  assert.equal(plan.ABOUT_ME_UNIT_PLAN.vocabularyCards.length, 10)
  assert.equal(plan.ABOUT_ME_UNIT_PLAN.sentencePatterns.length, 5)
  assert.equal(plan.PERFORM_PROMPTS.length, 7)
  assert.deepEqual(plan.PERFORM_PROMPTS.map(({ label }) => label), [
    'Age', 'Class', 'Hobby', 'Favourite colour', 'Place', 'School', 'Friend',
  ])
  assert.match(staffWorld, /getLearningLines/)
  assert.match(staffWorld, /currentLearnPart === 'word'[\s\S]*runStep\(currentStage, index, 0, sequenceId, 'sentence'\)/)
  assert.match(staffWorld, /Continue to Unit Check preview/)
  assert.match(staffWorld, /Answers are not evaluated and no pronunciation score or lesson completion is generated/)
  assert.match(staffWorld, /lesson completion is generated/)
})

test('Grade 3 does not use browser speech APIs or a typed-answer fallback', async () => {
  const [staffWorld, studentWorld] = await Promise.all([
    readFile(new URL('features/lessons/grades/class-03/level-01/Grade3AboutMeStaffWorld.tsx', root), 'utf8'),
    readFile(new URL('features/lessons/grades/class-03/level-01/Grade3AboutMeWorld.tsx', root), 'utf8'),
  ])
  assert.doesNotMatch(staffWorld + studentWorld, /SpeechRecognition|SpeechSynthesis|speechSynthesis|<input|Type your answer/)
  assert.match(staffWorld, /voiceService\.speakStaffPreview/)
  assert.match(staffWorld, /voiceService\.transcribeStaffPreviewAudio/)
})

test('Grade 3 reuses the KG Miss Julie animation system and drives it from lesson and playback events', async () => {
  const [experience, world, class2Assets, character] = await Promise.all([
    readFile(new URL('features/lessons/grades/class-03/level-01/AboutMeStaffPreview.tsx', root), 'utf8'),
    readFile(new URL('features/lessons/grades/class-03/level-01/Grade3AboutMeStaffWorld.tsx', root), 'utf8'),
    readFile(new URL('features/lessons/grades/class-02/level-01/class2-animation-assets.ts', root), 'utf8'),
    readFile(new URL('components/student/lesson/miss-julie-character.tsx', root), 'utf8'),
  ])

  assert.match(experience, /MissJulieCharacter/)
  assert.match(experience, /const teacherStates: Record<PreviewSection, JulieVisualState>/)
  assert.doesNotMatch(experience, /isSpeaking=\{true\}/)
  assert.match(world, /Level7MissJulie/)
  assert.match(world, /const julieState: MissJulieState/)
  assert.match(world, /characterState === 'speaking'/)
  assert.match(world, /voiceService\.speakStaffPreview/)
  assert.match(class2Assets, /listening/)
  assert.match(class2Assets, /thinking: \{ src: `\$\{root\}thinking\.webm`/)
  assert.match(class2Assets, /'gentle-correction': \{ src: `\$\{root\}encouraging\.webm`/)
  assert.match(character, /<JulieFaceRig speaking=\{isSpeaking\}/)
  assert.match(world, /if \(isListening\) return 'listening'[\s\S]*if \(voiceState === 'speaking'\) return 'speaking'[\s\S]*return teacherState/)
  assert.match(world, /Good try! Let us practise together/)
  assert.doesNotMatch(world, /setTeacherState\('celebrating'\)|setTeacherState\('proud'\)|Star size/)
})

test('the student renderer uses responsive shared classroom styling and the lesson-engine activity lifecycle', async () => {
  const [world, dispatcher, styles] = await Promise.all([
    readFile(new URL('features/lessons/grades/class-03/level-01/Grade3AboutMeWorld.tsx', root), 'utf8'),
    readFile(new URL('components/student/lesson/immersive-lesson-stage.tsx', root), 'utf8'),
    readFile(new URL('features/lessons/grades/class-03/level-01/grade3-about-me-world.module.css', root), 'utf8'),
  ])

  assert.match(dispatcher, /experienceId === 'g03-l01' \|\| experienceId === 'g03-l02'[\s\S]*Grade3AboutMeWorld/)
  assert.match(world, /data-grade3-student-world/)
  assert.match(world, /onStartMic/)
  assert.match(world, /onStopMic/)
  assert.match(world, /activity\.stage === 'LISTEN_REPEAT' && \/\^\[a-z\]\+\$\/i\.test\(props\.modelSentence/)
  assert.match(world, /props\.isCompleted && <button/)
  assert.match(styles, /\.wordHighlight/)
  assert.match(styles, /@media \(orientation: portrait\)/)
  assert.match(styles, /prefers-reduced-motion: reduce/)
})

test('the staff classroom uses Talkora voice services and never offers a typing fallback', async () => {
  const [world, dispatcher, previewStyles, styles] = await Promise.all([
    readFile(new URL('features/lessons/grades/class-03/level-01/Grade3AboutMeStaffWorld.tsx', root), 'utf8'),
    readFile(new URL('components/student/lesson/immersive-lesson-stage.tsx', root), 'utf8'),
    readFile(new URL('features/lessons/grades/class-03/level-01/about-me-staff-preview.module.css', root), 'utf8'),
    readFile(new URL('features/lessons/grades/class-03/level-01/grade3-about-me-world.module.css', root), 'utf8'),
  ])

  assert.match(dispatcher, /experienceId === 'g03-l01' && props\.localDraftAcceptance[\s\S]*Grade3AboutMeStaffWorld/)
  assert.match(world, /voiceService\.speakStaffPreview/)
  assert.match(world, /voiceService\.transcribeStaffPreviewAudio\(capture\.audio, capture\.durationMs\)/)
  assert.match(world, /Level7MissJulie/)
  assert.match(world, /const julieState: MissJulieState/)
  assert.match(world, /Opening Miss Julie’s classroom/)
  assert.match(world, /Continue to Unit Check preview/)
  assert.match(world, /grade3AboutMeVocabulary/)
  assert.match(world, /grade3SentencePatterns/)
  assert.match(world, /grade3PerformPrompts/)
  assert.match(world, /getUserMedia\(\{ audio: true \}\)/)
  assert.match(world, /Retry microphone permission/)
  assert.doesNotMatch(world, /Continue without a response|continueWithoutResponse|grade3World__skipButton/)
  assert.match(world, /Unit Check is unavailable/)
  assert.match(world, /Answers are not evaluated; no stars or completion are awarded/)
  assert.match(world, /configured voice service/)
  assert.match(world, /data-word-speaking=\{activeBoardCue === 'word' && voiceState === 'speaking'\}/)
  assert.match(world, /data-sentence-speaking=\{activeBoardCue === 'sentence' && voiceState === 'speaking'\}/)
  assert.match(styles, /grade3World__teacherSpeech/)
  assert.match(styles, /grade3World__teacherPanel\[data-teacher-state="listening"\]/)
  assert.match(styles, /data-word-speaking="true"\] svg/)
  assert.match(styles, /prefers-reduced-motion: reduce/)
  assert.match(styles, /grade3World__wordLetter/)
  assert.match(styles, /data-word-speaking="true"/)
  assert.doesNotMatch(world, /SpeechSynthesis|speechSynthesis|<input|Type your answer/)
  assert.doesNotMatch(world, /miss-julie-welcome\.mp3|Start microphone/)
  assert.match(previewStyles, /\.demoExperience :global\(\.tk-world-overlay\)/)
  assert.match(styles, /grade3World__smartboard/)
  assert.match(styles, /@media \(max-width: 680px\)/)
})

test('the staff teaching flow waits for completed playback, then records and recognizes before advancing', async () => {
  const world = await readFile(new URL('features/lessons/grades/class-03/level-01/Grade3AboutMeStaffWorld.tsx', root), 'utf8')
  const runStep = world.slice(world.indexOf('const runStep = useCallback'), world.indexOf('const startLesson = useCallback'))

  assert.match(runStep, /for \(const \[lineIndex, line\] of speechLines\.entries\(\)\)[\s\S]*if \(!lineSpoken\) return/)
  assert.match(runStep, /capture = await captureStudentAnswer/)
  assert.match(runStep, /voiceService\.transcribeStaffPreviewAudio\(capture\.audio, capture\.durationMs\)/)
  assert.match(runStep, /getResponseFeedback\(transcript\)[\s\S]*await speakTeacherLine\(feedback, `\$\{key\}:feedback`, sequenceId, 'encouraging'\)/)
  assert.match(runStep, /await runStep\(currentStage, index, 0, sequenceId, 'sentence'\)/)
  assert.match(runStep, /await runStep\(currentStage, nextIndex, 0, sequenceId, 'word'\)/)
  assert.doesNotMatch(runStep, /celebrat|complete.*lesson/i)
  assert.match(world, /captureAbortRef\.current\?\.abort\(\)/)
})

test('Grade 3 staff voice endpoints are teacher-only and pass no student or session identity to STT', async () => {
  const [routes, controller, schemas, voiceService] = await Promise.all([
    readFile(new URL('../backend/src/routes/voice.routes.ts', root), 'utf8'),
    readFile(new URL('../backend/src/controllers/voice.controller.ts', root), 'utf8'),
    readFile(new URL('../backend/src/schemas/voice.schema.ts', root), 'utf8'),
    readFile(new URL('../backend/src/services/voice.service.ts', root), 'utf8'),
  ])
  const staffTranscribe = controller.slice(
    controller.indexOf('grade3StaffPreviewTranscribe:'),
    controller.indexOf('transcribe: catchAsync'),
  )

  assert.match(routes, /\/staff-preview\/synthesize'[\s\S]*requireRole\('TEACHER', 'SCHOOL_ADMIN'\)/)
  assert.match(routes, /\/staff-preview\/transcribe'[\s\S]*requireRole\('TEACHER', 'SCHOOL_ADMIN'\)/)
  assert.match(schemas, /experienceId: z\.enum\(\['g03-l01', 'g03-l02'\]\)/)
  assert.match(schemas, /durationMs: z\.coerce\.number\(\)\.int\(\)\.min\(250\)\.max\(12_000\)/)
  assert.match(staffTranscribe, /VoiceService\.transcribeAudio\(\{[\s\S]*?mode: 'fast',[\s\S]*?\}\)/)
  assert.doesNotMatch(staffTranscribe, /VoiceService\.transcribeAudio\([\s\S]*,\s*req\.auth\.id/)
  assert.match(voiceService, /if \(studentId\) \{\s*await CurriculumAccessService\.context\(studentId\)/)
  assert.match(voiceService, /const session = input\.sessionId && studentId/)
})

test('the student package loader exposes Grade 3 only after contract validation', async () => {
  const [packageLoader, contractLoader] = await Promise.all([
    readFile(new URL('../backend/src/services/student-lesson-fast.service.ts', root), 'utf8'),
    readFile(new URL('../backend/src/services/grade3-student-lesson-contract.ts', root), 'utf8'),
  ])
  assert.match(packageLoader, /resolveGrade3StudentExperience/)
  assert.match(packageLoader, /lessonSettings: lesson\.settings,[\s\S]*activities,/)
  assert.match(packageLoader, /grade3ExperienceId/)
  assert.match(contractLoader, /levelAvailability === 'PUBLISHED'/)
  assert.match(contractLoader, /lessonSettings\?\.studentPlayable === true/)
  assert.match(contractLoader, /activities\.length === completeContract\.length/)
  assert.match(contractLoader, /record\.status === 'active'/)
})

test('Grade 3 microphone stays locked until Miss Julie finishes the current turn', async () => {
  const { isGrade3MicrophoneReady } = await loadTypeScript(
    'features/lessons/grades/class-03/level-01/microphone-readiness.ts',
  )
  const readiness = {
    phase: 'waiting_for_student',
    teacherTurnEnded: false,
    isJulieSpeaking: false,
    julieLoading: false,
    audioBlocked: false,
    audioEnabled: true,
  }

  assert.equal(isGrade3MicrophoneReady(readiness), false)
  assert.equal(isGrade3MicrophoneReady({ ...readiness, teacherTurnEnded: true, isJulieSpeaking: true }), false)
  assert.equal(isGrade3MicrophoneReady({ ...readiness, teacherTurnEnded: true }), true)
  assert.equal(isGrade3MicrophoneReady({ ...readiness, phase: 'retry_required', teacherTurnEnded: true }), true)
  assert.equal(isGrade3MicrophoneReady({ ...readiness, teacherTurnEnded: true, julieLoading: true }), false)
  assert.equal(isGrade3MicrophoneReady({ ...readiness, teacherTurnEnded: true, audioBlocked: true }), false)
})

test('Grade 3 manual start uses the shared microphone callback only when ready', async () => {
  const [engine, world] = await Promise.all([
    readFile(new URL('components/lessons/lesson-experience.tsx', root), 'utf8'),
    readFile(new URL('features/lessons/grades/class-03/level-01/Grade3AboutMeWorld.tsx', root), 'utf8'),
  ])

  assert.match(engine, /isGrade3Experience && !isGrade3MicReady\(\)/)
  assert.match(engine, /teacherReady=\{isGrade3Experience \? grade3TeacherReady/)
  assert.match(engine, /spokenTurnIds\.current\.has\(currentTurn\.id\)/)
  assert.match(engine, /isGrade3Experience\) spokenTurnIds\.current\.delete\(lastTurn\.id\)/)
  assert.match(world, /onStartMic/)
  assert.match(world, /onStopMic/)
})

test('Grade 3 microphone permission denial leaves a manual retry available', async () => {
  const [engine, { isGrade3MicrophoneReady }] = await Promise.all([
    readFile(new URL('components/lessons/lesson-experience.tsx', root), 'utf8'),
    loadTypeScript('features/lessons/grades/class-03/level-01/microphone-readiness.ts'),
  ])
  const startMic = engine.slice(engine.indexOf('async function startMic()'), engine.indexOf('// Voice-first lab UX'))

  assert.match(startMic, /error\.name === 'NotAllowedError'/)
  assert.match(startMic, /setExperience\('recoverable_error'\)/)
  assert.equal(isGrade3MicrophoneReady({
    phase: 'recoverable_error',
    teacherTurnEnded: false,
    isJulieSpeaking: false,
    julieLoading: false,
    audioBlocked: false,
    audioEnabled: true,
  }), false)
  assert.equal(isGrade3MicrophoneReady({
    phase: 'recoverable_error',
    teacherTurnEnded: true,
    isJulieSpeaking: false,
    julieLoading: false,
    audioBlocked: false,
    audioEnabled: true,
  }), true)
})
