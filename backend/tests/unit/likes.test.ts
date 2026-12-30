import { likesId, likesPrompts, acceptsOpinion, likesFeedback, LIKES_SEMANTIC_REVISION } from '../../src/curriculum/spoken-v2/likes'
import { likesPractice } from '../../src/services/likes-practice'
import { spokenTeachingRegistry } from '../../src/curriculum/spoken-v2/teaching-registry'
import { resolveTeachingAccess } from '../../src/services/spoken-v2-teaching-access'
import { registeredValidationRubric, evaluateUniversalAnswer, boundedRubricCandidate } from '../../src/services/universal-semantic-answer'
import { qwenFirstApplies, resolveQwenFirstDecision } from '../../src/services/qwen-first-validation'

test('syllabus order, multilingual guidance and independent recall',()=>{
  expect(likesPrompts.slice(0,8).flatMap(p=>p.words)).toEqual(
    'favourite enjoy hate sport cricket music cartoon subject colour hobby'.split(' '))
  expect(likesPrompts.every(p=>p.locale.hi && p.locale.mr)).toBe(true)
  for(const p of likesPrompts.slice(0,8))expect(acceptsOpinion(p,p.model!)).toBe(true)
  expect(likesPrompts.filter(p=>p.independent)).toHaveLength(4)
  const answers=['I do not like football because it is tiring','I like maths because I love numbers',
    'My favorite color is purple because it looks bright','I enjoy reading because I learn new things']
  likesPrompts.slice(8).forEach((p,i)=>{
    expect(p.model).toBeNull()
    expect(acceptsOpinion(p,answers[i])).toBe(true)
    expect(acceptsOpinion(p,answers[i].split(' because')[0])).toBe(false)
    expect(acceptsOpinion(p,answers[i].split(' because')[0]+' because it is')).toBe(false)
    expect(likesFeedback(p,'','mr')).toMatchObject({advance:false,heard:false,englishReturn:''})
  })
  expect(acceptsOpinion(likesPrompts[8],answers[1])).toBe(false)
  expect(acceptsOpinion(likesPrompts[8],'My favourite sport is blue because it is bright')).toBe(false)
  expect(acceptsOpinion(likesPrompts[3],'I like pizza because it is tasty')).toBe(false)
  expect(acceptsOpinion(likesPrompts[4],'I enjoy football')).toBe(false)
  expect(acceptsOpinion(likesPrompts[6],'My favourite subject is cricket')).toBe(false)
})
test('pending introduction denies student entry and acknowledgement',async()=>{
  const actor={role:'STUDENT',id:'abc',schoolId:'school'}
  await expect(likesPractice.readState(actor,'start')).rejects.toMatchObject({code:'FORBIDDEN'})
  await expect(likesPractice.acknowledge(actor,'',likesPrompts[0].id,'')).rejects.toMatchObject({code:'FORBIDDEN'})
  const session=spokenTeachingRegistry.getSession(likesPrompts[0].id)!
  await expect(resolveTeachingAccess(session,actor)).rejects.toMatchObject({code:'FORBIDDEN'})
  await expect(resolveTeachingAccess(session,{role:'TEACHER',id:'abc'})).rejects.toMatchObject({code:'FORBIDDEN'})
})

test('Grade 4 semantic evaluation requires a model verdict and never auto-accepts unavailable AI',async()=>{
  const keys=['TALKORA_GUIDED_QWEN_ENABLED','TALKORA_UNIVERSAL_SEMANTIC_ENABLED','TALKORA_QWEN_FIRST_VALIDATION_ENABLED','TALKORA_GRADE4_SEMANTIC_ENABLED','TALKORA_SEMANTIC_RECALL_ENABLED','TALKORA_SEMANTIC_EVALUATION_MODE','TALKORA_SERVICE_KEY'] as const
  const previous=Object.fromEntries(keys.map(key=>[key,process.env[key]]))
  try{
    Object.assign(process.env,{
      TALKORA_GUIDED_QWEN_ENABLED:'true',TALKORA_UNIVERSAL_SEMANTIC_ENABLED:'true',
      TALKORA_QWEN_FIRST_VALIDATION_ENABLED:'true',TALKORA_GRADE4_SEMANTIC_ENABLED:'true',
      TALKORA_SEMANTIC_RECALL_ENABLED:'true',TALKORA_SEMANTIC_EVALUATION_MODE:'approve',
      TALKORA_SERVICE_KEY:'synthetic-semantic-bridge-key-000000',
    })
    const prompt=likesPrompts[8]
    const step={id:prompt.id,text:prompt.question,targets:prompt.words,listenAfter:true,independent:prompt.independent}
    expect(registeredValidationRubric(likesId,LIKES_SEMANTIC_REVISION,step)).toBeDefined()
    expect(qwenFirstApplies(likesId,LIKES_SEMANTIC_REVISION,step,true,true)).toBe(true)
    const fetcher=jest.spyOn(global,'fetch').mockImplementation(async(_url,options)=>{
      const {phrase,...scope}=JSON.parse(String(options?.body))
      expect(phrase).toBe('cricket is exciting because i enjoy it')
      return new Response(JSON.stringify({...scope,verdict:'match'}),{status:200})
    })
    const equivalent=await evaluateUniversalAnswer(likesId,LIKES_SEMANTIC_REVISION,step,
      'Cricket is exciting because I enjoy it',new AbortController().signal)
    expect(equivalent).toEqual({verdict:'match',source:'QWEN_SEMANTIC'})
    expect(resolveQwenFirstDecision(false,equivalent,'approve',true).accepted).toBe(true)
    expect(likesFeedback(prompt,'Cricket is exciting because I enjoy it','en',true).advance).toBe(true)

    fetcher.mockRejectedValueOnce(Error('offline'))
    const unavailable=await evaluateUniversalAnswer(likesId,LIKES_SEMANTIC_REVISION,step,
      'Cricket is exciting because I enjoy it',new AbortController().signal)
    expect(unavailable).toEqual({verdict:'uncertain',source:'RULE'})
    expect(resolveQwenFirstDecision(false,unavailable,'approve',true).accepted).toBe(false)
    expect(likesFeedback(prompt,'Cricket is exciting because I enjoy it','en',false).advance).toBe(false)

    const partial=await evaluateUniversalAnswer(likesId,LIKES_SEMANTIC_REVISION,step,
      'I like cricket',new AbortController().signal)
    expect(partial).toEqual({verdict:'partial',source:'RULE'})
    expect(resolveQwenFirstDecision(false,partial,'approve',true).accepted).toBe(false)
    const offTopic=await evaluateUniversalAnswer(likesId,LIKES_SEMANTIC_REVISION,step,
      'I like pizza because it is tasty',new AbortController().signal)
    expect(offTopic).toEqual({verdict:'retry',source:'RULE'})
    expect(resolveQwenFirstDecision(false,offTopic,'approve',true).accepted).toBe(false)
  } finally {
    jest.restoreAllMocks()
    for(const key of keys){if(previous[key]===undefined)delete process.env[key];else process.env[key]=previous[key]}
  }
})

test('guided speech accepts Sarvam spelling variants but respects negative verdicts and independent assessment', () => {
  for (const locale of ['en', 'hi', 'mr'] as const) {
    expect(likesFeedback(likesPrompts[0], 'My favorite color is blue.', locale).advance).toBe(true)
    expect(likesFeedback(likesPrompts[0], 'My favorite color is blue.', locale, false).advance).toBe(false)
    expect(likesFeedback(likesPrompts[0], 'I enjoy singing.', locale).advance).toBe(false)
    expect(likesFeedback(likesPrompts[10], 'My favorite color is blue because it is calm.', locale).advance).toBe(false)
  }
})


test('novel Qwen paraphrases require the reviewed Grade 4 scope and intelligence gate',async()=>{
 const keys=['TALKORA_GUIDED_QWEN_ENABLED','TALKORA_UNIVERSAL_SEMANTIC_ENABLED',
  'TALKORA_QWEN_FIRST_VALIDATION_ENABLED','TALKORA_GRADE4_SEMANTIC_ENABLED',
  'TALKORA_SEMANTIC_INTELLIGENCE_V2_ENABLED','TALKORA_SEMANTIC_MULTILINGUAL_ENABLED',
  'TALKORA_SEMANTIC_EVALUATION_MODE','TALKORA_SERVICE_KEY'] as const
 const previous=Object.fromEntries(keys.map(key=>[key,process.env[key]]))
 try{
  Object.assign(process.env,{
   TALKORA_GUIDED_QWEN_ENABLED:'true',TALKORA_UNIVERSAL_SEMANTIC_ENABLED:'true',
   TALKORA_QWEN_FIRST_VALIDATION_ENABLED:'true',TALKORA_GRADE4_SEMANTIC_ENABLED:'true',
   TALKORA_SEMANTIC_INTELLIGENCE_V2_ENABLED:'true',TALKORA_SEMANTIC_MULTILINGUAL_ENABLED:'true',
   TALKORA_SEMANTIC_EVALUATION_MODE:'approve',TALKORA_SERVICE_KEY:'synthetic-semantic-bridge-key-000000',
  })
  const prompt=likesPrompts[0]
  const step={id:prompt.id,text:prompt.question,targets:prompt.words,listenAfter:true,independent:false}
  const rubric=registeredValidationRubric(likesId,LIKES_SEMANTIC_REVISION,step)!
  expect(boundedRubricCandidate(rubric,'I enjoy blue the most',true)).toEqual({
   phrase:'i enjoy blue the most',local:'uncertain'
  })
  expect(boundedRubricCandidate(rubric,'my name is alice',true)).toBeNull()
  expect(boundedRubricCandidate(rubric,'my favourite colour is alex',true)).toBeNull()
  expect(boundedRubricCandidate(rubric,'i like my friend alex',true)).toBeNull()
  expect(boundedRubricCandidate({...rubric,stepId:'spoken-v2-g04-l01-s13'},'i enjoy blue the most',true)).toBeNull()

  const fetcher=jest.spyOn(global,'fetch').mockImplementation(async(_url,options)=>{
   const {phrase,...scope}=JSON.parse(String(options?.body))
   expect(phrase).toBe('i enjoy blue the most')
   return new Response(JSON.stringify({...scope,verdict:'match'}),{status:200})
  })
  const semantic=await evaluateUniversalAnswer(likesId,LIKES_SEMANTIC_REVISION,step,
   'I enjoy blue the most',new AbortController().signal)
  expect(semantic).toEqual({verdict:'match',source:'QWEN_SEMANTIC'})
  expect(resolveQwenFirstDecision(false,semantic,'approve',true).accepted).toBe(true)
  expect(fetcher).toHaveBeenCalledTimes(1)

  fetcher.mockRejectedValueOnce(Error('offline'))
  const unavailable=await evaluateUniversalAnswer(likesId,LIKES_SEMANTIC_REVISION,step,
   'I enjoy blue the most',new AbortController().signal)
  expect(unavailable).toEqual({verdict:'uncertain',source:'RULE'})
  expect(resolveQwenFirstDecision(false,unavailable,'approve',true).accepted).toBe(false)
  expect(fetcher).toHaveBeenCalledTimes(2)
 }finally{
  jest.restoreAllMocks()
  for(const key of keys){if(previous[key]===undefined)delete process.env[key];else process.env[key]=previous[key]}
 }
})

test('Hinglish spoken-English variants are bounded transliterations, not native-language translations',async()=>{
 const keys=['TALKORA_GRADE4_SEMANTIC_ENABLED','TALKORA_SEMANTIC_INTELLIGENCE_V2_ENABLED',
  'TALKORA_SEMANTIC_MULTILINGUAL_ENABLED','TALKORA_UNIVERSAL_SEMANTIC_ENABLED',
  'TALKORA_GUIDED_QWEN_ENABLED','TALKORA_SEMANTIC_EVALUATION_MODE','TALKORA_SERVICE_KEY'] as const
 const previous=Object.fromEntries(keys.map(key=>[key,process.env[key]]))
 try{
  Object.assign(process.env,{
   TALKORA_GRADE4_SEMANTIC_ENABLED:'true',TALKORA_SEMANTIC_INTELLIGENCE_V2_ENABLED:'true',
   TALKORA_SEMANTIC_MULTILINGUAL_ENABLED:'true',TALKORA_UNIVERSAL_SEMANTIC_ENABLED:'true',
   TALKORA_GUIDED_QWEN_ENABLED:'true',TALKORA_SEMANTIC_EVALUATION_MODE:'approve',
   TALKORA_SERVICE_KEY:'synthetic-semantic-bridge-key-000000',
  })
  const prompt=likesPrompts[0]
  const step={id:prompt.id,text:prompt.question,targets:prompt.words,listenAfter:true,independent:false}
  const rubric=registeredValidationRubric(likesId,LIKES_SEMANTIC_REVISION,step)
  expect(rubric).toBeDefined()
  const candidate=boundedRubricCandidate(rubric!,'आय एन्जॉय ब्लू द मोस्ट',true)
  expect(candidate).toEqual({phrase:'i enjoy blue the most',local:'uncertain'})
  expect(boundedRubricCandidate(rubric!,'मुझे नीला रंग पसंद है',true)).toBeNull()

  const fetcher=jest.spyOn(global,'fetch').mockImplementation(async(_url,options)=>{
   const {phrase,...scope}=JSON.parse(String(options?.body))
   expect(phrase).toBe('i enjoy blue the most')
   return new Response(JSON.stringify({...scope,verdict:'match'}),{status:200})
  })
  const result=await evaluateUniversalAnswer(likesId,LIKES_SEMANTIC_REVISION,step,
   'आय एन्जॉय ब्लू द मोस्ट',new AbortController().signal)
  expect(result).toEqual({verdict:'match',source:'QWEN_SEMANTIC'})
  const native=await evaluateUniversalAnswer(likesId,LIKES_SEMANTIC_REVISION,step,
   'मुझे नीला रंग पसंद है',new AbortController().signal)
  expect(native).toEqual({verdict:'retry',source:'RULE'})
  expect(fetcher).toHaveBeenCalledTimes(1)
 }finally{
  jest.restoreAllMocks()
  for(const key of keys){if(previous[key]===undefined)delete process.env[key];else process.env[key]=previous[key]}
 }
})

