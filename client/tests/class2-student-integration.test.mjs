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
  assert.match(world, /localDraftAcceptance && !props.audioEnabled && <form/)
  assert.match(engine, /NEXT_PUBLIC_CLASS2_LOCAL_REAL_VOICE === 'true'/)
  assert.match(engine, /localRealVoice \|\| \(\(/)
  assert.match(engine, /const receiptRequired = firstDayV3 \|\| experienceId === 'g02-l01' && !localDraftAcceptance/)
})
