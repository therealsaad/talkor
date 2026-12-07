import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import vm from 'node:vm'
import ts from 'typescript'
const code = await readFile(new URL('../../lib/teacher-interruption.ts', import.meta.url), 'utf8')
const exports = {}
vm.runInNewContext(ts.transpileModule(code, { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText, { exports })
const canInterrupt = exports.canInterruptTeacher
const input = { enabled: true, wantsMic: true, protectedFlow: false, pendingAck: false,
  phase: 'julie_speaking', turn: { voicePriority: 'CONVERSATION', requiresStudentResponse: true } }
test('only optional nonfinal live support can be interrupted', () => {
  assert.equal(canInterrupt(input), true)
  assert.equal(canInterrupt({ ...input, phase: 'julie_audio_pending' }), true)
  for (const patch of [{ enabled: false }, { wantsMic: false }, { protectedFlow: true },
    { pendingAck: true }, { phase: 'student_recording' }, { phase: 'julie_thinking' },
    ...[{ activityComplete: true }, { conversationComplete: true }, { teacherAudioSessionId: 'signed' },
      { requiresStudentResponse: false }, { voicePriority: 'LESSON' }].map(p => ({ turn: { ...input.turn, ...p } }))]) {
    assert.equal(canInterrupt({ ...input, ...patch }), false)
  }
})
test('interruption invalidates playback before returning to listening, without an acknowledgement', async () => {
  const engine = await readFile(new URL('../../components/lessons/lesson-experience.tsx', import.meta.url), 'utf8')
  const body = engine.split('function interruptTeacherAndListen()')[1].split('const responsePhase')[0]
  assert.ok(body.indexOf('playbackGeneration.current += 1') < body.indexOf('julie.stop()'))
  assert.ok(body.indexOf('julie.stop()') < body.indexOf("setExperience('waiting_for_student')"))
  assert.doesNotMatch(body, /spokenTurnIds\.current\.add|acknowledgeFirstDayTeacherAudio\(/)
})
