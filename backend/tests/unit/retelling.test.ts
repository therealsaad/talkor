import { retellingFeedback, retellingPrompts } from '../../src/curriculum/spoken-v2/retelling'

test('guided models, silence and independent river sequence', () => {
  for (const prompt of retellingPrompts) {
    expect(retellingFeedback(prompt,'','en').heard).toBe(false)
    if (prompt.model) expect(retellingFeedback(prompt,prompt.model,'en').advance).toBe(true)
  }
  const assess = (text:string) => retellingFeedback(retellingPrompts[11],text,'en').advance
  expect(assess('First he walked to the river. Then he noticed a fish. Finally he freed it.')).toBe(true)
  expect(assess('First river then fish finally net')).toBe(false)
  expect(assess('Finally he freed it then he saw a fish first he went to the river')).toBe(false)
})
