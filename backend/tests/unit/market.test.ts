import cards from '../../src/curriculum/spoken-v2/market.json'
import { marketFeedback, marketId, marketNarration, marketPrompts } from '../../src/curriculum/spoken-v2/market'
import { findSpokenLevel, sessionBlueprint } from '../../src/curriculum/spoken-v2/contract'
import { spokenTeachingRegistry } from '../../src/curriculum/spoken-v2/teaching-registry'
import { resolveTeachingAccess, recordTeachingPractice } from '../../src/services/spoken-v2-teaching-access'
import { getTeacherPortalContext } from '../../src/services/teacher-portal.service'

jest.mock('../../src/services/teacher-portal.service',()=>({getTeacherPortalContext:jest.fn()}))

test('Market and Money covers page 6, in sequence, across all twelve sessions',()=>{
  expect(cards.slice(0,10).map(c=>c.title.toLowerCase())).toEqual(findSpokenLevel(marketId)!.vocabulary)
  expect(marketPrompts.map(p=>p.id)).toEqual(sessionBlueprint(marketId)!.map(s=>s.id))
  expect(new Set(cards.map(c=>c.id)).size).toBe(cards.length)
  expect(cards.slice(10,12).map(c=>c.model)).toEqual(['How much is one kilo?','Can I have half a kilo?'])
  for(const card of cards){
    const session=sessionBlueprint(marketId)!.find(s=>s.id===card.id.split('-t')[0])!
    expect(card.phase.toLowerCase()).toBe(session.phase)
    for(const lang of ['en','hi','mr'] as const){
      const spoken=marketNarration(card,lang)
      expect(spoken.text).toContain(card[lang])
      if(card.model){
        expect(spoken.text+spoken.englishReturn).toContain(card.model)
        expect(marketFeedback(card,card.model,lang).advance).toBe(true)
      }else expect(spoken.englishReturn).toBe('')
      expect(marketFeedback(card,'',lang).advance).toBe(false)
      expect(marketFeedback(card,'carrots',lang).advance).toBe(false)
    }
  }
})

test('independent questions, purchases and unit check cannot be passed by repeating another turn',()=>{
  const answers=['How much is one kilo of tomatoes?', 'Where can I find carrots?', 'Which vegetables are fresh today?',
    'I would like one kilo of tomatoes.', 'Can I have half a kilo of carrots?', 'What is the price of one kilo of carrots?']
  const tasks=cards.filter(c=>c.task)
  expect(tasks.map(c=>c.task)).toEqual(['price','where','fresh','tomato','carrot','check'])
  tasks.forEach((card,index)=>{
    expect(card.model).toBeNull()
    for(const [i,answer] of answers.entries()) expect(marketFeedback(card,answer,'en').advance).toBe(i===index)
    expect(marketFeedback(card,'I like potatoes','hi').englishReturn).toBe('')
  })
  expect(marketFeedback(tasks[3],'Please give me 1 kg of tomatoes','en').advance).toBe(true)
  expect(marketFeedback(tasks[4],'Can I have one kilo of carrots?','en').advance).toBe(false)
})

test('only school admins and assigned teachers can rehearse, staff never record practice',async()=>{
  const session=spokenTeachingRegistry.getSession(marketId+'-s09')!
  const actor={id:'teacher',schoolId:'school',role:'TEACHER'}
  await expect(resolveTeachingAccess(session,{...actor,role:'STUDENT'})).rejects.toThrow()
  await expect(resolveTeachingAccess(session,undefined)).rejects.toThrow()
  jest.mocked(getTeacherPortalContext).mockResolvedValueOnce({classrooms:[{grade:2}]} as never)
  await expect(resolveTeachingAccess(session,actor)).rejects.toThrow()
  jest.mocked(getTeacherPortalContext).mockResolvedValueOnce({classrooms:[{grade:4}]} as never)
  for(const role of ['TEACHER','SCHOOL_ADMIN']){
    const access=await resolveTeachingAccess(session,{...actor,role})
    expect(access.audience).toBe('staff')
    await expect(recordTeachingPractice(access)).resolves.toBeUndefined()
  }
})
