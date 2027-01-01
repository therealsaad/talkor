import fs from 'node:fs'
import path from 'node:path'
import {
  SHOPPING_BARGAINING_DATA,
  SHOPPING_BARGAINING_LEVEL_ID,
  SHOPPING_BARGAINING_REVISION,
  buildShoppingAudioKey,
  evaluateShoppingDeterministic,
  getShoppingListeningBudget,
  getShoppingSession,
} from '../../src/curriculum/spoken-v2/shopping-and-bargaining'

describe('Class 5 Level 3 — Shopping and Bargaining curriculum & evaluator', () => {
  test('contains 16 multi-interaction sessions across 4 weeks and all 10 mandatory vocabulary words', () => {
    expect(SHOPPING_BARGAINING_LEVEL_ID).toBe('spoken-v2-g05-l03')
    expect(SHOPPING_BARGAINING_DATA.sessions).toHaveLength(16)
    expect(new Set(SHOPPING_BARGAINING_DATA.sessions.map(s => s.id)).size).toBe(16)
    expect(new Set(SHOPPING_BARGAINING_DATA.sessions.map(s => s.week))).toEqual(new Set([1, 2, 3, 4]))

    for (const s of SHOPPING_BARGAINING_DATA.sessions.slice(0, 15)) {
      expect(s.interactions.length).toBeGreaterThanOrEqual(3)
    }

    const requiredWords = [
      'offer',
      'bill',
      'receipt',
      'expensive',
      'cheaper',
      'quality',
      'exchange',
      'size',
      'discount',
      'customer',
    ]
    const vocabWords = SHOPPING_BARGAINING_DATA.coreVocabulary.map(w => w.word.toLowerCase())
    for (const word of requiredWords) {
      expect(vocabWords).toContain(word)
    }
  })

  test('verifies generated Level 3 WebP assets exist on disk', () => {
    const publicDir = path.resolve(__dirname, '../../../client/public/lessons/class-05/level-03')
    const expectedFiles = [
      'bg-grand-marketplace-landscape.webp',
      'bg-grand-marketplace-portrait.webp',
      'bg-fruit-market-landscape.webp',
      'bg-fruit-market-portrait.webp',
      'bg-vegetable-shop-landscape.webp',
      'bg-vegetable-shop-portrait.webp',
      'bg-clothing-showroom-landscape.webp',
      'bg-clothing-showroom-portrait.webp',
      'bg-footwear-store-landscape.webp',
      'bg-footwear-store-portrait.webp',
      'bg-billing-counter-landscape.webp',
      'bg-billing-counter-portrait.webp',
      'level-thumbnail.webp',
    ]
    for (const file of expectedFiles) {
      const full = path.join(publicDir, file)
      expect(fs.existsSync(full)).toBe(true)
      expect(fs.statSync(full).size).toBeGreaterThan(5000)
    }
  })

  test('builds deterministic content-hashed Priya v7 S3 audio keys', () => {
    const a = buildShoppingAudioKey('spoken-v2-g05-l03-s01', 'Welcome to Bazaar Square!')
    const b = buildShoppingAudioKey('spoken-v2-g05-l03-s01', 'Welcome to Bazaar Square!')
    const c = buildShoppingAudioKey('spoken-v2-g05-l03-s01', 'Different prompt')
    expect(a.s3Key).toBe(b.s3Key)
    expect(a.s3Key).not.toBe(c.s3Key)
    expect(a.s3Key).toContain(`spoken-v2/class-05/level-03/narration/${SHOPPING_BARGAINING_REVISION}/`)
  })

  test('blocks real payment details and coaches polite English', () => {
    const s = getShoppingSession('spoken-v2-g05-l03-s09')!
    const risk = evaluateShoppingDeterministic(s, 'Here is my credit card number and OTP')
    expect(risk.accepted).toBe(false)
    expect(risk.safetyRedirect).toBe(true)
    expect(risk.rubric.pronunciation.status).toBe('unverified')

    const s4 = getShoppingSession('spoken-v2-g05-l03-s04')!
    const rude = evaluateShoppingDeterministic(s4, 'Give me a pen right now')
    expect(rude.accepted).toBe(false)
    expect(rude.verdict).toBe('grammar_improvable')
  })

  test('coaches "more expensive than" instead of "expensiver" and scores assessment safely', () => {
    const s5 = getShoppingSession('spoken-v2-g05-l03-s05')!
    const slip = evaluateShoppingDeterministic(s5, 'This train is expensiver than the car')
    expect(slip.accepted).toBe(false)
    expect(slip.verdict).toBe('grammar_improvable')

    const s16 = getShoppingSession('spoken-v2-g05-l03-s16')!
    const good = evaluateShoppingDeterministic(
      s16,
      'Good morning Mr. Vikram! As a polite customer I checked the quality and size. This jacket is more expensive than the cap, so could you offer a small discount? Thank you, may I please have the bill and receipt for an exchange if needed.',
      'en',
      { durationMs: 9500 },
    )
    expect(good.accepted).toBe(true)
    expect(good.coreWordsUsed.length).toBeGreaterThanOrEqual(5)
    expect(good.rubric.vocabulary.score).toBeGreaterThanOrEqual(3)
    expect(good.rubric.pronunciation.status).toBe('unverified')
    expect(good.rubric.pronunciation.score).toBeNull()
    expect(getShoppingListeningBudget('assessment').silenceAfterSpeechMs).toBeGreaterThanOrEqual(3200)
  })
})
