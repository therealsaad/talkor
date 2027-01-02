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

import { healthPracticeStep, healthCheckPractice, healthClarification, healthInterruptionHelp, healthPracticeMessage, HEALTH_TOTAL_STAGES } from '../../src/curriculum/spoken-v2/health-and-doctor-practice-steps'

const answers = [
['Nurse Kavya', 'patient', 'Dr Arjun is a doctor.', 'A doctor helps a patient.'],
['cough','headache','Riya has a headache and Kabir has a cough.','I have a headache and a cough.'],
['feelings','Kabir feels tired','Hello doctor, I feel tired.', 'Hello doctor, I feel unwell.'],
['have','Riya has a headache.','I have a cough.','I have a fever.'],
['do you','Where is the pain?','Do you have a cough?','Do you have a fever?'],
['yesterday','The cough started yesterday.','Yes, I have a fever.','I have a cough since yesterday and I have a fever.'],
['should','trusted adult','You should tell a trusted adult.','You should tell a trusted adult.'],
['wash hands','because','I wash my hands because clean hands matter.','I wash my hands and cover my cough because hygiene matters.'],
['patient pain','prescription please','Please help the patient.','Please help the patient read the prescription.'],
['take rest','cough clinic','The doctor works at the clinic.','The doctor works at the clinic and the patient answers questions.'],
['headache','patient hospital','I have a cough so I told an adult.','I have a headache, so I told a trusted adult.'],
['hello','I have a cough.','It started yesterday.','Hello doctor, I have a cough. Do you have any questions?'],
['cough headache','Meera has a cough and a headache.','Meera has a cough so she told an adult.','Meera has a cough and a headache. She told an adult because she needed help.'],
['doctor','Can I speak to the doctor please?','Thank you doctor.','Hello doctor. I have a headache. Can I ask a question? Thank you doctor.'],
['headache','Hello doctor can I ask a question?','I am a patient so I visit the clinic.','Hello doctor, I am a patient at the hospital. I have a headache and a cough. You should tell a trusted adult. Thank you for listening.'],
['patient hospital','you should','Thank you doctor.','Hello doctor, I am a patient at the hospital. I have a headache, a fever and a cough. You should tell a trusted adult. Thank you for listening to me.']
]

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

  test('all 64 reviewed teaching turns have reachable correct English evidence', () => {
    for (const [index,session] of HEALTH_DOCTOR_DATA.sessions.entries()) {
      for(let stage=0;stage<3;stage++) {
        expect(healthCheckPractice(session,stage,answers[index][stage])).toBe(true)
      }
      const final=evaluateHealthDoctorDeterministic(session,answers[index][3])
      expect(final.accepted).toBe(true)
      expect(final.rubric.fluency.score).toBeNull()
      expect(final.rubric.pronunciation.score).toBeNull()
    }
  })

  test('responds to contextual vocabulary and language clarification without exposing assessment answers', () => {
    const session=HEALTH_DOCTOR_DATA.sessions[0]
    expect(healthClarification(session,0,'What does patient mean?','en')?.message).toContain('patient')
    expect(healthClarification(session,0,'Explain in Marathi','en')?.locale).toBe('mr')
    expect(healthClarification(session,0,'Explain in Hindi','en')?.locale).toBe('hi')
    expect(healthClarification(session,3,'What does patient mean?','en')).toBeNull()
    expect(healthClarification(session,0,'What does prescription mean?','en')).toBeNull()
    expect(healthClarification(session,0,'What medicine should I take?','en')).toBeNull()
    expect(healthClarification(session,0,'Miss Julie, could you explain the meaning of patient in Marathi please?','en')?.locale).toBe('mr')
    expect(healthClarification(session,0,'Could you pronounce patient for me?','en')?.message).toContain('patient')
    expect(healthClarification(session,2,'I do not understand the grammar','en')?.message).toContain(session.grammarTarget)
    expect(healthInterruptionHelp(session,0,'A doctor helps a patient','en').message).toContain('Listen to the whole question')
    expect(healthInterruptionHelp(session,3,'What does patient mean?','en').message).toContain(session.teacherPrompt.en)
    expect(healthInterruptionHelp(session,0,'What medicine should I take?','en').message).toContain('trusted adult')
    expect(healthPracticeMessage(session,2,false,'en','doctor')).toContain('You used doctor')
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
