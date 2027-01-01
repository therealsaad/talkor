import { directionsFeedback, directionsPrompts } from '../../src/curriculum/spoken-v2/directions'

const prompt = (word: string) => directionsPrompts.find(item => item.words.includes(word))

test('teaches and practises all ten syllabus vocabulary words', () => {
  const required = ['straight', 'left', 'right', 'turn', 'cross', 'corner', 'opposite', 'landmark', 'distance', 'junction']
  expect([...new Set(directionsPrompts.flatMap(item => item.words))].sort()).toEqual([...required].sort())

  for (const [word, explanation] of [
    ['straight', 'straight means'],
    ['left', 'left is'],
    ['right', 'right is'],
    ['turn', 'turn means'],
    ['cross', 'cross means'],
    ['corner', 'corner is'],
    ['opposite', 'opposite means'],
    ['landmark', 'landmark is'],
    ['distance', 'distance means'],
    ['junction', 'junction is'],
  ]) {
    expect(prompt(word)?.question.toLowerCase()).toContain(explanation)
  }
})

test('accepts recognized route directions with natural filler and requires each route word', () => {
  const route = directionsPrompts.find(item => item.words.includes('left') && item.words.includes('right'))
  if (!route) throw new Error('The guided route prompt is missing')

  expect(directionsFeedback(route,
    'Go straight ahead, turn left at the clock tower, then turn right at the bakery and cross to the post office.',
    'en').advance).toBe(true)
  expect(directionsFeedback(route,
    'Go straight ahead, turn left at the clock tower and cross to the post office.',
    'en').advance).toBe(false)
})
