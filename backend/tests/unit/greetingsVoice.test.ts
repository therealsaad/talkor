import { greetingTurn, greetingFeedback, greetingsId } from '../../src/curriculum/spoken-v2/greetings'
import { spokenTeachingRegistry, buildTeachingCoachRequest } from '../../src/curriculum/spoken-v2/teaching-registry'
import { resolveTeachingAccess, recordTeachingPractice } from '../../src/services/spoken-v2-teaching-access'
import { issueTeacherContext, readTeacherContext } from '../../src/services/teacher-turn-context'
import sessions from '../../src/curriculum/spoken-v2/greetings-turns.json'

const turn = (session:number, part=0) => greetingTurn(sessions[session-1].id,part)!
test('all sixteen sessions have complete localized, bounded turns',()=>{
  expect(sessions).toHaveLength(16)
  sessions.forEach((session,i)=>{
    expect(spokenTeachingRegistry.getSession(session.id)?.unit.grade).toBe(2)
    session.turns.forEach((cue,j)=>{
      const t=turn(i+1,j)
      expect(t.hi && t.mr && t.question).toBeTruthy()
      if(session.independent) expect(t.model).toBeNull()
      else expect(t.accepts(cue.model!.replace(/ • /g,' '))).toBe(true)
      expect(t.accepts('not really '+cue.model)).toBe(false)
    })
    expect(greetingTurn(session.id,session.turns.length)).toBeNull()
  })
})
test('match complete responses, not individual tokens or opposite choices',()=>{
  for(const answer of ['THANK YOU!','Thank you, Miss Julie.','Thanks so much.']) expect(turn(4).accepts(answer)).toBe(true)
  for(const answer of ['thank','you','welcome','no thank you','thank you welcome','']) expect(turn(4).accepts(answer)).toBe(false)
  expect(turn(4,1).accepts('You’re welcome!')).toBe(true)
  expect(turn(8).accepts('no thank you')).toBe(false)
  expect(turn(9,1).accepts('good night')).toBe(true)
  expect(turn(9,2).accepts('bye')).toBe(true)
  expect(turn(15).accepts('May I come in?')).toBe(false)
  expect(turn(16,5).accepts('Good morning, teacher. May I come in?')).toBe(true)
})
test('silence retries, independent recall never discloses a model or calls the coach',()=>{
  for(const lang of ['en','hi','mr'] as const){
    expect(greetingFeedback(turn(4),' ',lang)).toMatchObject({heard:false,retry:true,advance:false})
    expect(greetingFeedback(turn(4),'thank you',lang)).toMatchObject({advance:true,retry:false})
    expect(greetingFeedback(turn(16),'welcome',lang)).toMatchObject({advance:false,englishReturn:''})
  }
  expect(buildTeachingCoachRequest(spokenTeachingRegistry.getSession(sessions[15].id)!,'en',true,'staff')).toBeNull()
})
test('no student adapter, no staff writes, tickets tied to login, locale and question',async()=>{
  const session=spokenTeachingRegistry.getSession(sessions[0].id)!
  for(const role of ['STUDENT','OTHER']) await expect(resolveTeachingAccess(session,{role,id:'x'})).rejects.toThrow()
  for(const role of ['TEACHER','SCHOOL_ADMIN']){
    const access=await resolveTeachingAccess(session,{role,id:'x'})
    expect(access.audience).toBe('staff')
    expect(await recordTeachingPractice(access)).toBeUndefined()
  }
  const scope={activity:greetingsId,authorization:'test',step:sessions[0].id,promptTicket:'en'}
  const token=issueTeacherContext(scope,{topic:scope.step,kind:'practice',attempts:0},[scope.step])
  expect(readTeacherContext(scope,token,[scope.step])).toBeTruthy()
  for(const change of [{step:scope.step+'-t1'},{authorization:'other'},{promptTicket:'mr'}])
    expect(readTeacherContext({...scope,...change},token,[scope.step])).toBeNull()
})

test('morning teaching precedes the situation and morning variations earn exact praise',()=>{
  const first=turn(1)
  expect(first.text).toBe('Good morning! We say Good morning when we meet someone in the morning. You enter your classroom in the morning. What will you say to your teacher?')
  for(const answer of ['Good morning.',"Good morning, Ma'am!",'Good morning, teacher.']){
    expect(greetingFeedback(first,answer,'en')).toMatchObject({advance:true,message:'Perfect! Well done!'})
  }
  expect(greetingFeedback(first,"Good afternoon, Ma'am!",'en')).toMatchObject({advance:false,retry:true})
})
test('two choices with exactly one match per guided cue and none during independent work',()=>{
  sessions.forEach((session,i)=>session.turns.forEach((cue,j)=>{
    if(session.independent) {
      expect(cue).not.toHaveProperty('options')
      expect(cue).not.toHaveProperty('teach')
    } else {
      if(!('options' in cue))throw Error('Missing options')
      expect(cue.options).toHaveLength(2)
      expect(cue.options.filter(turn(i+1,j).accepts)).toHaveLength(1)
      for(const lang of ['en','mr','hi'] as const) expect(cue.teach[lang].trim()).toBeTruthy()
    }
  }))
})
