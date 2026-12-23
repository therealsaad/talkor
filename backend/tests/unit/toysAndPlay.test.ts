import { toyPrompts, toyFeedback, describesFavouriteToy } from '../../src/curriculum/spoken-v2/toys-and-play'
import { homeNarration } from '../../src/curriculum/spoken-v2/my-home'
import { spokenTeachingRegistry } from '../../src/curriculum/spoken-v2/teaching-registry'
import { classTwoPractice } from '../../src/services/class-two-practice'
import intro from '../../src/curriculum/spoken-v2/toys-intro.json'

const expected = [
  'I have a ball.', 'I have a doll.', 'I have a kite.', 'I have a toy car.', 'I have a top.',
  'I play with a bat.', 'I play a game.', 'I play on the swing.', 'I play on the slide.', 'I have a balloon.',
]

it('matches the catalog and keeps independent speech unmodeled', () => {
  expect(toyPrompts).toHaveLength(16)
  expect(toyPrompts.slice(0,10).map(p=>p.model)).toEqual(expected)
  expect(toyPrompts.slice(10,15).map(p=>p.question).join(' ')).toMatch(/short a.*short o.*final t.*l sound.*last m/)
  expect(toyPrompts[15]).toMatchObject({independent:true,model:null})
})

it.each(['en','hi','mr'] as const)('keeps an English target with %s teaching',locale=>{
  for (const prompt of toyPrompts) {
    expect(spokenTeachingRegistry.getSession(prompt.id)?.unit.level).toBe(3)
    const line = homeNarration(prompt,locale)
    expect(line.text.length).toBeGreaterThan(10)
    expect(toyFeedback(prompt,' ',locale)).toMatchObject({heard:false,retry:true,advance:false})
    if (!prompt.model) {
      expect(line.englishReturn).toBe('')
      expect(toyFeedback(prompt,'ball',locale).englishReturn).toBe('')
      continue
    }
    expect(line.text+' '+line.englishReturn).toContain(prompt.model)
    expect(toyFeedback(prompt,prompt.model.toUpperCase(),locale)).toMatchObject({
      advance:true,message:'Perfect! Well done!',retry:false,
    })
    expect(toyFeedback(prompt,'I have a toy.',locale)).toMatchObject({advance:false,englishReturn:prompt.model})
  }
})

it.each([
  ['My favourite toy is a kite. It is red. I fly it.',true],
  ['i have a ball it is blue i play with it',true],
  ['My favorite toy is a car. It has wheels. It moves.',true],
  ['I have a ball. I have a ball. I have a ball.',false],
  ['It is red. It is big. I play with it.',false],
  ['Ball. Red. Big.',false],
  ['I have a ball. It is blue.',false],
  ['I have no ball. It is blue. I play with it.',false],
] as const)('assesses connected speech: %s',(speech,expected)=>{
  expect(describesFavouriteToy(speech)).toBe(expected)
})

it('refuses any student action before acceptance without consulting progress',async()=>{
  expect(intro).toMatchObject({accepted:true,durationSeconds:80})
  const toysPractice = classTwoPractice({
    number:3, title:'toys and play', field:'toysPractice', prefix:'toys',
    prompts:toyPrompts, accepted:false, duration:intro.durationSeconds,
  })
  const actor={role:'STUDENT',id:'untrusted',schoolId:'untrusted'}
  for(const action of ['read','start','finish'] as const){
    await expect(toysPractice.readState(actor,action,'fake')).rejects.toMatchObject({statusCode:403})
  }
  await expect(toysPractice.checkTurn(actor,toyPrompts[0].id)).rejects.toMatchObject({statusCode:403})
  await expect(toysPractice.acknowledge(actor,'token',toyPrompts[0].id,'fake')).rejects.toMatchObject({statusCode:403})
})
