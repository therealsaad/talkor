import { homePrompts, homeFeedback, homeNarration, describesRoom, homeId } from '../../src/curriculum/spoken-v2/my-home'
import { spokenTeachingRegistry } from '../../src/curriculum/spoken-v2/teaching-registry'
import { resolveTeachingAccess, recordTeachingPractice } from '../../src/services/spoken-v2-teaching-access'
import { issueTeacherContext, readTeacherContext } from '../../src/services/teacher-turn-context'

const targets = ['house','room','kitchen','bed','table','door','window','fan','light','garden']
test('My Home follows the approved sequence and models complete sentences', () => {
  expect(homePrompts).toHaveLength(16)
  targets.forEach((word,i) => {
    const p = homePrompts[i]
    expect(p.words).toEqual([word])
    expect(p.model).toBe((i<4 || i===9 ? 'This is my ' : 'There is a ') + word + '.')
    expect(homeFeedback(p,word,'en').advance).toBe(false)
    expect(homeFeedback(p,'not '+p.model,'en').advance).toBe(false)
  })
  expect(homePrompts[10].model).toBe('There are two windows.')
  expect(homePrompts.slice(11,15).map(p=>p.question).join(' ')).toMatch(/short.*long.*last d.*clear t/)
})

test.each(['en','hi','mr'] as const)('keeps English speech and safe feedback in %s',locale=>{
  for(const p of homePrompts){
    const line=homeNarration(p,locale)
    expect(line.text.length).toBeGreaterThan(8)
    expect(homeFeedback(p,' ',locale)).toMatchObject({heard:false,advance:false,retry:true})
    if(!p.model) {
      expect(line.englishReturn).toBe('')
      expect(homeFeedback(p,'bed',locale).englishReturn).toBe('')
      continue
    }
    expect(line.text+line.englishReturn).toContain(p.model)
    expect(homeFeedback(p,p.model.toUpperCase(),locale)).toEqual({
      message:'Perfect! Well done!',englishReturn:'',heard:true,retry:false,advance:true
    })
    expect(homeFeedback(p,'I do not know',locale)).toMatchObject({retry:true,advance:false,englishReturn:p.model})
  }
})

test('independent recall observes four distinct objects without grading pronunciation',()=>{
  expect(describesRoom('There is a bed. There is a table, a fan and a light.')).toBe(true)
  expect(describesRoom('There are two beds, a chair, a clock and a desk.')).toBe(true)
  for(const text of ['bed table door fan','There is a fan, a bed and two fans.','There is no bed, table, door or fan.'])
    expect(describesRoom(text)).toBe(false)
  expect(homePrompts[15]).toMatchObject({independent:true,model:null})
})

test('generic preview access cannot write student progress or issue a release',async()=>{
  expect(spokenTeachingRegistry.getUnit(homeId)?.staffNarration?.()).toEqual([])
  for(const p of homePrompts){
    const session=spokenTeachingRegistry.getSession(p.id)!
    for(const role of ['SCHOOL_ADMIN','TEACHER']){
      const access=await resolveTeachingAccess(session,{role,id:'staff'})
      expect(access.audience).toBe('staff')
      expect(await recordTeachingPractice(access)).toBeUndefined()
    }
    await expect(resolveTeachingAccess(session,{role:'STUDENT',id:'student'})).rejects.toThrow()
    await expect(resolveTeachingAccess(session,undefined)).rejects.toThrow()
  }
})

test('spoken attempts are scoped to a prompt, locale and login',()=>{
  const step=homePrompts[0].id
  const scope={step,activity:homeId,authorization:'test session',promptTicket:'hi'}
  const ticket=issueTeacherContext(scope,{kind:'practice',attempts:0,topic:step},[step])
  expect(readTeacherContext(scope,ticket,[step])).toBeTruthy()
  for(const change of [{step:homePrompts[1].id},{promptTicket:'en'},{authorization:'different'},{activity:'spoken-v2-g02-l01'}])
    expect(readTeacherContext({...scope,...change},ticket,[step])).toBeNull()
})
