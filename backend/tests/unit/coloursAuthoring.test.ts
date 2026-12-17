import {COLOURS_LEVEL,coloursDraft,coloursNarrationDraft,coloursMicroturnNarrationDraft,classifyColoursAttempt,validateColoursDraft} from '../../src/curriculum/spoken-v2/colours-authoring'
import {spokenTeachingRegistry} from '../../src/curriculum/spoken-v2/teaching-registry'
describe('Class 1 Colours authoring',()=>{
 it('covers all sixteen canonical sessions without exposing a new student route',()=>{
   expect(validateColoursDraft().getUnit(COLOURS_LEVEL)?.prompts).toHaveLength(16)
   expect(spokenTeachingRegistry.getUnit(COLOURS_LEVEL)).toBeUndefined()
   expect(coloursDraft.sessions.flatMap(s=>s.turns).length).toBeGreaterThan(80)
 })
 it('keeps independent practice answer-free and checks two full sentences at the end',()=>{
   const last=coloursDraft.sessions[15]
   expect(last.turns.filter(t=>t.kind==='model')).toHaveLength(0)
   expect(last.turns.filter(t=>t.pattern==='colour-sentence'&&t.listenAfter)).toHaveLength(2)
 })
 it('plans distinct immutable Priya keys, without claiming audio exists',()=>{
   const lines=coloursNarrationDraft()
   expect(lines).toHaveLength(16)
   expect(new Set(lines.map(l=>l.s3Key)).size).toBe(16)
   expect(lines.every(l=>l.tempo===0.85&&l.s3Key.includes('/level-02/'))).toBe(true)
 })
})

it('keeps all 133 English microturn narration keys distinct and all four language scripts present',()=>{
 const turns=coloursDraft.sessions.flatMap(s=>s.turns)
 const lines=coloursMicroturnNarrationDraft()
 expect(lines).toHaveLength(turns.length)
 expect(new Set(lines.map(l=>l.s3Key)).size).toBe(turns.length)
 expect(turns.every(t=>['en','hi','mr','hinglish'].every(k=>!!t.localized[k as keyof typeof t.localized]))).toBe(true)
})
it('checks the current card and full sentence without treating a keyword or a tap as evidence',()=>{
 const turn=coloursDraft.sessions[15].turns.find(t=>t.pattern==='colour-sentence')!
 expect(classifyColoursAttempt(turn,'It is red.')).toBe('accepted')
 expect(classifyColoursAttempt(turn,'I see red')).toBe('accepted')
 for(const input of ['red','It is blue','I do not see red','red and blue','मुझे लाल दिखता है'])expect(classifyColoursAttempt(turn,input)).toBe('retry')
 expect(classifyColoursAttempt(turn,null)).toBe('silence')
 expect(classifyColoursAttempt(coloursDraft.sessions[15].turns[0],'red')).toBe('not-requested')
})
