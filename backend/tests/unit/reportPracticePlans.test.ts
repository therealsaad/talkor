import { createPracticeCatalogueCache, parsePracticeCatalogue, selectPracticePlans } from '../../src/services/report-practice-plans'

const sample = {
  review: 'Model one example and invite a gentle spoken retry.',
  extend: 'Invite a longer answer using this activity.',
  observe: 'Ask for one example without pressure or correction.',
}
test('invalid provider output is rejected and valid output preserves a fixed catalogue', () => {
  expect(parsePracticeCatalogue(sample)).toEqual(sample)
  expect(parsePracticeCatalogue({ ...sample, review: 'Visit https://example.test for help.' })).toBeNull()
  expect(parsePracticeCatalogue({ ...sample, extra: 'Not allowed' })).toBeNull()
  expect(parsePracticeCatalogue({ review: sample.review })).toBeNull()
})
test('local evidence selects distinct plans without inventing mastery or scores', () => {
  expect(selectPracticePlans(sample, [{ title: 'Colours', correct: 1, scored: 3 }], [], [])).toEqual(['Revisit “Colours” (1/3 correct in saved answers): ' + sample.review])
  expect(selectPracticePlans(sample, [], [{ title: 'Greetings', correct: 3, scored: 3 }], [])).toEqual(['Build on “Greetings” (3/3 correct in saved answers): ' + sample.extend])
  expect(selectPracticePlans(sample, [], [], [])).toEqual(['Gather a first spoken practice sample: ' + sample.observe])
  expect(selectPracticePlans(null, [], [], [])).toEqual([])
})
test('catalogue is single-flight, non-blocking and refreshes once daily', async () => {
  let time = 1_000
  const generate = jest.fn(async () => sample)
  const cache = createPracticeCatalogueCache(generate, () => time)
  expect(cache.get()).toBeNull()
  expect(cache.get()).toBeNull()
  await cache.settled()
  expect(generate).toHaveBeenCalledTimes(1)
  expect(cache.get()).toEqual(sample)
  time += 86_400_001
  expect(cache.get()).toEqual(sample)
  await cache.settled()
  expect(generate).toHaveBeenCalledTimes(2)
})
test('provider failure never blocks evidence and retries only after cooldown', async () => {
  let time = 1_000
  const generate = jest.fn(async () => { throw Error('provider unavailable') })
  const cache = createPracticeCatalogueCache(generate, () => time)
  expect(cache.get()).toBeNull()
  await cache.settled()
  expect(cache.get()).toBeNull()
  expect(generate).toHaveBeenCalledTimes(1)
  time += 300_001
  cache.get()
  await cache.settled()
  expect(generate).toHaveBeenCalledTimes(2)
})
