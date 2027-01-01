import { describe, expect, it } from '@jest/globals'
import fs from 'node:fs'
import path from 'node:path'
import {
  DESCRIBING_PEOPLE_DATA,
  DESCRIBING_PEOPLE_LEVEL_ID,
  buildDescribingPeopleAudioKey,
  evaluateDescribingPeopleDeterministic,
  getDescribingPeopleSession,
  getListeningBudget,
  isDescribingPeopleAnswerHidden,
} from '../../src/curriculum/spoken-v2/describing-people'
import { scopedMeaningQuestion } from '../../src/services/semantic-intelligence'

describe('Class 5 Level 1 — Describing People curriculum & rubric', () => {
  it('defines 16 sequential sessions across 4 Learn/Use/Perform/Review weeks', () => {
    expect(DESCRIBING_PEOPLE_LEVEL_ID).toBe('spoken-v2-g05-l01')
    expect(DESCRIBING_PEOPLE_DATA.cefr).toBe('A2')
    expect(DESCRIBING_PEOPLE_DATA.marathiSupport).toBe('low')
    expect(DESCRIBING_PEOPLE_DATA.sessions).toHaveLength(16)

    const ids = new Set(DESCRIBING_PEOPLE_DATA.sessions.map(s => s.id))
    expect(ids.size).toBe(16)

    DESCRIBING_PEOPLE_DATA.sessions.forEach((s, i) => {
      expect(s.order).toBe(i + 1)
      expect(s.week).toBe(Math.floor(i / 4) + 1)
      expect(s.teacherPrompt.en.length).toBeGreaterThan(10)
      expect(s.teacherPrompt.hi.length).toBeGreaterThan(5)
      expect(s.teacherPrompt.mr.length).toBeGreaterThan(5)
    })
  })

  it('covers all 10 mandatory syllabus vocabulary words and 12 extended words', () => {
    const core = DESCRIBING_PEOPLE_DATA.coreVocabulary.map(w => w.word)
    expect(core).toEqual([
      'tall', 'short', 'kind', 'funny', 'honest',
      'strong', 'shy', 'curly', 'friendly', 'helpful',
    ])
    expect(DESCRIBING_PEOPLE_DATA.extendedVocabulary).toHaveLength(12)
  })

  it('provides longer silence budgets for multi-sentence and assessment turns', () => {
    const short = getListeningBudget('short-sentence')
    const conv = getListeningBudget('conversational')
    const multi = getListeningBudget('multi-sentence')
    const assess = getListeningBudget('assessment')

    expect(conv.silenceAfterSpeechMs).toBeGreaterThan(short.silenceAfterSpeechMs)
    expect(multi.silenceAfterSpeechMs).toBeGreaterThan(conv.silenceAfterSpeechMs)
    expect(assess.silenceAfterSpeechMs).toBeGreaterThanOrEqual(multi.silenceAfterSpeechMs)
    expect(assess.maxDurationMs).toBe(28000)
    expect(multi.maxDurationMs).toBe(24000)
  })

  it('never fabricates pronunciation scores from text-only transcripts', () => {
    const s16 = getDescribingPeopleSession('spoken-v2-g05-l01-s16')!
    const result = evaluateDescribingPeopleDeterministic(
      s16,
      'Aarav is tall and very friendly. Riya has curly hair and is funny. Both Aarav and Riya are kind and helpful. Aarav is taller than Riya. Riya is more talkative because she loves telling stories. I think they are both honest friends.',
      'en',
      { durationMs: 11000 },
    )
    expect(result.accepted).toBe(true)
    expect(result.decisionSource).toBe('DETERMINISTIC_FALLBACK')
    expect(result.rubric.pronunciation.status).toBe('unverified')
    expect(result.rubric.pronunciation.score).toBeNull()
    expect(result.rubric.vocabulary.score).toBeGreaterThanOrEqual(3)
    expect(result.rubric.grammar.score).toBeGreaterThanOrEqual(3)
    expect(result.rubric.fluency.status).toBe('unverified')
    expect(result.rubric.fluency.score).toBeNull()
  })

  it('requires both named classmates in comparative answers', () => {
    const s07 = getDescribingPeopleSession('spoken-v2-g05-l01-s07')!
    expect(evaluateDescribingPeopleDeterministic(s07, 'A building is taller than a tree.').accepted).toBe(false)
    expect(evaluateDescribingPeopleDeterministic(s07, 'Aarav is taller than Meera.').accepted).toBe(true)
    const s08 = getDescribingPeopleSession('spoken-v2-g05-l01-s08')!
    expect(evaluateDescribingPeopleDeterministic(s08, 'A person is more helpful than another.').accepted).toBe(false)
    expect(evaluateDescribingPeopleDeterministic(s08, 'Riya is funnier than Meera.').accepted).toBe(true)
  })

  it('catches "is curly hair" and missing "than" gently', () => {
    const s02 = getDescribingPeopleSession('spoken-v2-g05-l01-s02')!
    const curly = evaluateDescribingPeopleDeterministic(s02, 'Riya is curly hair', 'en')
    expect(curly.verdict).toBe('grammar_improvable')
    expect(curly.accepted).toBe(false)
    expect(curly.focusSkill).toContain('has')

    const s07 = getDescribingPeopleSession('spoken-v2-g05-l01-s07')!
    const comp = evaluateDescribingPeopleDeterministic(s07, 'Aarav is taller Meera', 'en')
    expect(comp.verdict).toBe('grammar_improvable')
    expect(comp.accepted).toBe(false)
    expect(comp.focusSkill).toContain('than')
  })

  it('requires evidence beyond vocabulary in comparison, TH, reason and independent tasks', () => {
    const at = (n: number) => DESCRIBING_PEOPLE_DATA.sessions[n - 1]
    expect(evaluateDescribingPeopleDeterministic(at(7), 'Aarav is very friendly and tall').accepted).toBe(false)
    expect(evaluateDescribingPeopleDeterministic(at(7), 'Aarav is taller than Meera.').accepted).toBe(true)
    expect(evaluateDescribingPeopleDeterministic(at(9), 'I think three.').accepted).toBe(false)
    expect(evaluateDescribingPeopleDeterministic(at(9), 'I think that they are helpful.').accepted).toBe(true)
    expect(evaluateDescribingPeopleDeterministic(at(13), 'Kabir is very helpful and kind.').accepted).toBe(false)
    expect(evaluateDescribingPeopleDeterministic(at(13), 'Kabir is helpful because he carries books.').accepted).toBe(true)
    expect(evaluateDescribingPeopleDeterministic(at(15), 'Riya is funny and helpful.').accepted).toBe(false)
    expect(evaluateDescribingPeopleDeterministic(at(16), 'Aarav is tall. Riya is kind.').accepted).toBe(false)
    expect(evaluateDescribingPeopleDeterministic(at(16), 'Aarav is tall and friendly. Riya has curly hair and is funny. Aarav is taller than Riya. She is kind and helpful. He likes cricket. They are both honest.').accepted).toBe(true)
    for (const step of DESCRIBING_PEOPLE_DATA.sessions.filter(s => s.acceptance.independent)) {
      expect(step.hints).toHaveLength(0)
      expect(evaluateDescribingPeopleDeterministic(step, 'hello').suggestedExample).toBeNull()
    }
  })

  it('checks all 16 authored sessions with positive evidence and rejects empty input', () => {
    const examples = [
      'Kabir is helpful.',
      'Riya has curly hair.',
      'Riya is funny and Meera is quiet.',
      'Anaya is honest because she returns pencils. Kabir is helpful.',
      'Kabir is kind and helpful.',
      'Kabir is helpful. He likes board games.',
      'Aarav is taller than Meera.',
      'Riya is funnier than Meera.',
      'I think that they are helpful.',
      'My friendly classmate is helpful and polite.',
      'It is Riya because she tells funny stories.',
      'Anaya is honest and kind. She enjoys helping friends. Is she in our group?',
      'Kabir is helpful because he carries books.',
      'Aarav is tall and friendly. Meera is short and creative. Aarav is taller than Meera. They are both kind.',
      'Riya is funny and friendly. Aditya is strong and helpful. Riya has curly hair. Aditya is stronger than Riya. They are both kind.',
      'Aarav is tall and friendly. Riya has curly hair and is funny. Aarav is taller than Riya. She is kind and helpful. He likes cricket. They are both honest.',
    ]
    DESCRIBING_PEOPLE_DATA.sessions.forEach((step, index) => {
      expect(evaluateDescribingPeopleDeterministic(step, examples[index]).accepted).toBe(true)
      expect(evaluateDescribingPeopleDeterministic(step, '').accepted).toBe(false)
    })
  })

  it('requires distinct speaking evidence, a role-play question and a real mystery clue', () => {
    const at = (n: number) => DESCRIBING_PEOPLE_DATA.sessions[n - 1]
    expect(evaluateDescribingPeopleDeterministic(at(11), 'Riya is the answer because I said so.').accepted).toBe(false)
    expect(evaluateDescribingPeopleDeterministic(at(11), 'Riya is the friend because she loves storybooks.').accepted).toBe(true)
    expect(evaluateDescribingPeopleDeterministic(at(12), 'Anaya is kind and helpful. She enjoys reading. She is honest.').accepted).toBe(false)
    // Sarvam may omit punctuation, so question intent is recognized without a question mark.
    expect(evaluateDescribingPeopleDeterministic(at(12), 'Anaya is kind and helpful she enjoys reading is she in our group').accepted).toBe(true)
    const repeated = 'Aarav is tall and kind and friendly. Aarav is tall and kind and friendly. Aarav is tall and kind and friendly. Riya is funny and helpful. Riya is funny and helpful. Aarav is taller than Riya.'
    expect(evaluateDescribingPeopleDeterministic(at(16), repeated).accepted).toBe(false)
  })

  it('does not reveal answers through fallback on independent or mystery turns in any language', () => {
    for (const step of DESCRIBING_PEOPLE_DATA.sessions.filter(isDescribingPeopleAnswerHidden)) {
      for (const language of ['en', 'hi', 'mr'] as const) {
        const result = evaluateDescribingPeopleDeterministic(step, 'she is curly hair', language)
        expect(result.accepted).toBe(false)
        expect(result.suggestedExample).toBeNull()
        expect(result.feedbackMessage).not.toMatch(/Riya|Aarav|Meera|रिया|आरव|मीरा/)
        expect(result.focusSkill).not.toContain('Riya')
      }
    }
  })

  it('answers scoped Class 5 meaning questions in EN/HI/MR', () => {
    const helpEn = scopedMeaningQuestion(
      'what does honest mean?',
      { targets: ['honest', 'helpful'], grammar: 'adjectives', independent: false },
      'en',
    )
    expect(helpEn?.kind).toBe('DEFINE_TERM')
    expect(helpEn?.message).toContain('Honest')

    const helpMr = scopedMeaningQuestion(
      'helpful mhanje kay',
      { targets: ['honest', 'helpful'], grammar: 'adjectives', independent: false },
      'mr',
    )
    expect(helpMr?.kind).toBe('DEFINE_TERM')
    expect(helpMr?.message).toContain('मदत')

    const blocked = scopedMeaningQuestion(
      'what does honest mean?',
      { targets: ['honest'], grammar: 'adjectives', independent: true },
      'en',
    )
    expect(blocked?.kind).toBe('REPEAT_QUESTION')
  })

  it('resolves every scene and generated character asset on disk and builds deterministic S3 Priya keys', () => {
    const publicDir = path.resolve(__dirname, '../../../client/public')
    const sceneKeys = Object.keys(DESCRIBING_PEOPLE_DATA.scenes)
    expect(new Set(Object.values(DESCRIBING_PEOPLE_DATA.scenes).map(scene => scene.landscape)).size).toBe(sceneKeys.length)
    for (const s of DESCRIBING_PEOPLE_DATA.sessions) {
      expect(sceneKeys).toContain(s.scene)
      const scene = DESCRIBING_PEOPLE_DATA.scenes[s.scene as keyof typeof DESCRIBING_PEOPLE_DATA.scenes]
      expect(fs.existsSync(path.join(publicDir, scene.landscape))).toBe(true)
      expect(fs.existsSync(path.join(publicDir, scene.portrait))).toBe(true)
      expect(s.hints.length).toBeLessThanOrEqual(4)
    }
    for (const char of DESCRIBING_PEOPLE_DATA.characters) {
      if (char.image) {
        expect(fs.existsSync(path.join(publicDir, char.image))).toBe(true)
      }
    }
    const key1 = buildDescribingPeopleAudioKey('spoken-v2-g05-l01-s01', DESCRIBING_PEOPLE_DATA.sessions[0].teacherPrompt.en)
    const key2 = buildDescribingPeopleAudioKey('spoken-v2-g05-l01-s01', DESCRIBING_PEOPLE_DATA.sessions[0].teacherPrompt.en)
    expect(key1.s3Key).toBe(key2.s3Key)
    expect(key1.s3Key).toContain('spoken-v2/class-05/level-01/narration/')
    expect(key1.s3Key).toContain('talkora-priya-v7-female-teacher')
  })
})
