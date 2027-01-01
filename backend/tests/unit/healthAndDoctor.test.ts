import fs from 'node:fs'
import path from 'node:path'
import {
  HEALTH_DOCTOR_DATA,
  HEALTH_DOCTOR_LEVEL_ID,
  HEALTH_DOCTOR_REVISION,
  buildHealthDoctorAudioKey,
  evaluateHealthDoctorDeterministic,
  getHealthDoctorListeningBudget,
  getHealthDoctorSession,
} from '../../src/curriculum/spoken-v2/health-and-doctor'

import { healthPracticeStep, healthCheckPractice, HEALTH_TOTAL_STAGES } from '../../src/curriculum/spoken-v2/health-and-doctor-practice-steps'

describe('Class 5 Level 2 — Health and the Doctor curriculum & evaluator', () => {
  test('every session has three localized guided turns and one independent response', () => {
    expect(HEALTH_TOTAL_STAGES).toBe(4)
    for (const session of HEALTH_DOCTOR_DATA.sessions) {
      for (let stage=0; stage<3; stage++) {
        const step=healthPracticeStep(session,stage)
        expect(step).toBeDefined()
        expect(step!.prompt.en.length).toBeGreaterThan(10)
        expect(step!.prompt.hi.length).toBeGreaterThan(10)
        expect(step!.prompt.mr.length).toBeGreaterThan(10)
        expect(healthCheckPractice(session,stage,'unrelated nonsense')).toBe(false)
      }
      expect(healthPracticeStep(session,3)).toBeUndefined()
    }
    const first=HEALTH_DOCTOR_DATA.sessions[0]
    expect(healthCheckPractice(first,0,'Nurse Kavya')).toBe(true)
    expect(healthCheckPractice(first,1,'patient')).toBe(true)
    expect(healthCheckPractice(first,2,'Dr Arjun is a doctor.')).toBe(true)
    expect(healthCheckPractice(first,2,'doctor arjun patient')).toBe(false)
  })

  test('rejects unrelated and list-only final answers', () => {
    for (const session of HEALTH_DOCTOR_DATA.sessions) {
      expect(evaluateHealthDoctorDeterministic(session,'hello random unrelated words').accepted).toBe(false)
      expect(evaluateHealthDoctorDeterministic(session,'doctor hospital patient fever cough pain').accepted).toBe(false)
    }
  })

  test('contains all 16 sessions across 4 weeks and all 10 mandatory vocabulary words', () => {
    expect(HEALTH_DOCTOR_LEVEL_ID).toBe('spoken-v2-g05-l02')
    expect(HEALTH_DOCTOR_DATA.sessions).toHaveLength(16)
    expect(new Set(HEALTH_DOCTOR_DATA.sessions.map(s => s.id)).size).toBe(16)
    expect(new Set(HEALTH_DOCTOR_DATA.sessions.map(s => s.week))).toEqual(new Set([1, 2, 3, 4]))

    const requiredWords = [
      'headache',
      'cough',
      'fever',
      'pain',
      'medicine',
      'prescription',
      'patient',
      'rest',
      'injection',
      'hospital',
    ]
    const vocabWords = HEALTH_DOCTOR_DATA.coreVocabulary.map(w => w.word.toLowerCase())
    for (const word of requiredWords) {
      expect(vocabWords).toContain(word)
    }
  })

  test('provides verified generated WebP assets on disk in client/public/lessons/class-05/level-02', () => {
    const publicDir = path.resolve(__dirname, '../../../client/public/lessons/class-05/level-02')
    const expectedFiles = [
      'bg-health-entrance-landscape.webp',
      'bg-health-entrance-portrait.webp',
      'bg-reception-landscape.webp',
      'bg-reception-portrait.webp',
      'bg-consultation-landscape.webp',
      'bg-consultation-portrait.webp',
      'bg-health-classroom-landscape.webp',
      'bg-health-classroom-portrait.webp',
      'level-thumbnail.webp',
      'char-dr-arjun.webp',
      'char-nurse-kavya.webp',
      'nurse-kavya-welcome.gif',
      'bg-pronunciation-studio-landscape.webp',
      'bg-pronunciation-studio-portrait.webp',
      'bg-celebration-landscape.webp',
      'bg-celebration-portrait.webp',
    ]
    for (const file of expectedFiles) {
      const full = path.join(publicDir, file)
      expect(fs.existsSync(full)).toBe(true)
      expect(fs.statSync(full).size).toBeGreaterThan(5000)
    }
  })

  test('builds deterministic content-hashed Priya v7 S3 audio keys', () => {
    const first = buildHealthDoctorAudioKey('spoken-v2-g05-l02-s01', 'Welcome to our Health Centre!')
    const second = buildHealthDoctorAudioKey('spoken-v2-g05-l02-s01', 'Welcome to our Health Centre!')
    const changed = buildHealthDoctorAudioKey('spoken-v2-g05-l02-s01', 'Welcome to the Wellness Clinic!')

    expect(first.s3Key).toBe(second.s3Key)
    expect(first.s3Key).not.toBe(changed.s3Key)
    expect(first.s3Key).toContain(`spoken-v2/class-05/level-02/narration/${HEALTH_DOCTOR_REVISION}/`)
  })

  test('uses generous multi-sentence listening budgets for role-play and final assessment', () => {
    expect(getHealthDoctorListeningBudget('short-sentence').silenceAfterSpeechMs).toBeLessThan(
      getHealthDoctorListeningBudget('multi-sentence').silenceAfterSpeechMs,
    )
    expect(getHealthDoctorListeningBudget('assessment').silenceAfterSpeechMs).toBeGreaterThanOrEqual(3200)
  })

  test('blocks real medication dosage or diagnosis requests with a safe fictional reminder', () => {
    const s = getHealthDoctorSession('spoken-v2-g05-l02-s07')!
    const result = evaluateHealthDoctorDeterministic(s, 'You should take 500 mg paracetamol twice a day')
    expect(result.accepted).toBe(false)
    expect(result.safetyRedirect).toBe(true)
    expect(result.grammarSignals.hasSafetyBoundary).toBe(true)
    expect(result.rubric.pronunciation.status).toBe('unverified')
    expect(result.rubric.pronunciation.score).toBeNull()
  })

  test('gently coaches "I have a ..." instead of "I am headache"', () => {
    const s = getHealthDoctorSession('spoken-v2-g05-l02-s04')!
    const result = evaluateHealthDoctorDeterministic(s, 'I am headache today')
    expect(result.accepted).toBe(false)
    expect(result.verdict).toBe('grammar_improvable')
    expect(result.feedbackMessage.toLowerCase()).toContain('i have')
  })

  test('accepts valid clinic sentences and never fabricates pronunciation scores', () => {
    const s = getHealthDoctorSession('spoken-v2-g05-l02-s16')!
    const transcript =
      'Hello doctor, I am a patient at the hospital. I have a headache, a fever and a cough. You should tell a trusted adult. Thank you for listening to me.'
    const result = evaluateHealthDoctorDeterministic(s, transcript, 'en', { durationMs: 9200 })
    expect(result.accepted).toBe(true)
    expect(result.coreWordsUsed.length).toBeGreaterThanOrEqual(5)
    expect(result.rubric.vocabulary.score).toBeGreaterThanOrEqual(3)
    expect(result.rubric.grammar.score).toBeGreaterThanOrEqual(3)
    expect(result.rubric.fluency.status).toBe('unverified')
    expect(result.rubric.fluency.score).toBeNull()
    expect(result.rubric.pronunciation.status).toBe('unverified')
    expect(result.rubric.pronunciation.score).toBeNull()
  })
})
