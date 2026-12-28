import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'

const read = (p) => readFile(new URL('../../' + p, import.meta.url), 'utf8')

test('Class 1 journey map renders adventure path, five distinct states and replay modal without touching KG', async () => {
  const [map, modal, modalCss] = await Promise.all([
    read('client/app/student/levels/page.tsx'),
    read('client/features/lessons/grades/class-01/Class1JourneyModal.tsx'),
    read('client/features/lessons/grades/class-01/class1-journey-modal.module.css'),
  ])

  assert.match(map, /tk-class1-path/)
  assert.match(map, /data-level-state=\{completed \? 'COMPLETED' : inProgress \? 'IN_PROGRESS' : unlockedFresh \? 'UNLOCKED' : upcoming \? 'UPCOMING' : 'LOCKED'\}/)
  assert.match(map, /Coming soon/)
  assert.match(map, /Completed · Replay/)
  assert.match(map, /Class1JourneyModal/)
  assert.match(map, /\/spoken-v2-student\/guided\/replay\/start/)
  assert.match(map, /\/spoken-v2-student\/colours\/guided\/replay\/start/)
  assert.match(map, /\?mode=replay/)
  assert.match(map, /if \(student\?\.grade === 0\) return <KGAlphabetMap \/>/)

  assert.match(modal, /data-continue-level-action/)
  assert.match(modal, /data-replay-level-action/)
  assert.match(modal, /data-achievements-action/)
  assert.match(modal, /data-return-map-action/)
  assert.match(modal, /role="dialog"/)
  assert.match(modal, /aria-modal="true"/)
  assert.match(modalCss, /prefers-reduced-motion: reduce/)
})

test('replay mode uses the same classroom player and isolates tickets on the backend', async () => {
  const [player, hook, lessonPage, helloPreview, helloStudent, coloursStudent, replaySvc] = await Promise.all([
    read('client/features/lessons/Class1AdventurePlayer.tsx'),
    read('client/features/lessons/use-story-voice.ts'),
    read('client/app/student/lesson/[id]/page.tsx'),
    read('client/features/lessons/grades/class-01/level-01/HelloAndMePreview.tsx'),
    read('client/features/lessons/grades/class-01/level-01/StudentHelloCinematic.tsx'),
    read('client/features/lessons/grades/class-01/level-02/StudentColours.tsx'),
    read('backend/src/services/guided-replay-progress.ts'),
  ])

  assert.match(player, /data-run-mode=\{replayMode\?'replay':'learning'\}/)
  assert.match(player, /data-replay-level/)
  assert.match(player, /Practice Replay · Saved progress safe/)
  assert.match(player, /restartReplay/)
  assert.match(hook, /\/replay\/start/)
  assert.match(hook, /if\(replayMode\)form\.append\('mode','replay'\)/)
  assert.match(lessonPage, /query\.get\('mode'\) === 'replay' \? 'replay' : 'learning'/)
  assert.match(helloPreview, /runMode/)
  assert.match(helloStudent, /runMode/)
  assert.match(coloursStudent, /runMode/)

  assert.match(replaySvc, /scope: 'guided-replay'/)
  assert.match(replaySvc, /data\.scope !== 'guided-replay'/)
  assert.doesNotMatch(replaySvc, /advanceGuidedCursor|\bProgress\.updateOne|\bGuidedClassroomProgress\.updateOne|ioredis|createClient/i)
  assert.doesNotMatch(replaySvc, /from 'redis'|require\('redis'\)/i)
})
