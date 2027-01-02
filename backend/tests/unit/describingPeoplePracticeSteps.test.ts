import { describe, expect, it } from '@jest/globals'
import data from '../../src/curriculum/spoken-v2/describing-people.json'
import {
  CLASS5_ASSESSMENT_STAGE, class5StageTopics, class5PracticeStep, class5CheckPractice,
  class5PracticeMessage,
} from '../../src/curriculum/spoken-v2/describing-people-practice-steps'

const samples = [
  ['Helpful', 'Riya and Kabir are friends.'],
  ['Has', 'Sam has glasses.'],
  ['Quiet', 'Sam is creative.'],
  ['Honest', 'Sam is helpful because he carries a bag.'],
  ['And', 'Sam is kind and cheerful.'],
  ['Painting', 'Sam is creative and likes painting.'],
  ['Than', 'A pencil is shorter than a ruler.'],
  ['Funnier', 'The drawing is more colourful than the sketch.'],
  ['Think, three', 'This, they'],
  ['Friendly, helpful', 'Creative, polite'],
  ['Pencil', 'I choose the umbrella because it is raining.'],
  ['Hello, nice to meet you', 'Do you like drawing?'],
  ['Because', 'A plant needs water because it needs to grow.'],
  ['Both pens can write.', 'The red pen is red but the blue pen is blue.'],
  ['A bicycle is slower than a train.', 'Both a pencil and a crayon can draw.'],
  ['I read books because I enjoy stories.', 'The small notebook is smaller than the large notebook.'],
]

describe('Class 5 three-stage classroom', () => {
  it.each(data.sessions)('requires two localized practice steps before the canonical session $order', session => {
    const topics = class5StageTopics(session.id)
    expect(new Set(topics).size).toBe(3)
    expect(class5PracticeStep(session, CLASS5_ASSESSMENT_STAGE)).toBeUndefined()
    for (const stage of [0, 1]) {
      const step = class5PracticeStep(session, stage)!
      for (const locale of ['en', 'hi', 'mr'] as const) {
        expect(step.prompt[locale].length).toBeGreaterThan(20)
        expect(class5PracticeMessage(session, stage, false, locale)).toContain(step.prompt[locale])
      }
      expect(class5CheckPractice(session, stage, samples[session.order - 1][stage])).toBe(true)
      expect(class5CheckPractice(session, stage, '')).toBe(false)
      expect(class5CheckPractice(session, stage, 'I do not know')).toBe(false)
    }
    expect(class5PracticeMessage(session, 1, true, 'en')).toContain(session.teacherPrompt.en)
    expect(class5CheckPractice(session, 2, samples[session.order - 1][1])).toBe(false)
  })
  it('rejects embedded target words, negation and disconnected target lists', () => {
    expect(class5CheckPractice(data.sessions[0], 0, 'unhelpful')).toBe(false)
    expect(class5CheckPractice(data.sessions[0], 0, 'not helpful')).toBe(false)
    expect(class5CheckPractice(data.sessions[4], 1, 'Sam kind cheerful and')).toBe(false)
    expect(class5CheckPractice(data.sessions[6], 0, 'rather thanish')).toBe(false)
  })
})
