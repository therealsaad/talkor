import test from 'node:test'
import assert from 'node:assert/strict'
import {boundedVoiceFinal,supportedVoiceMime,monitorMicrophoneLoss,canReopenReviewMic} from '../lib/voice-turn-safety.ts'
import {readFile} from 'node:fs/promises'

test('timely final wins without cancellation',async()=>{
 let cancelled=0
 assert.equal(await boundedVoiceFinal({finish:async()=>({receipt:'synthetic'}),cancel:()=>cancelled++},100).then(v=>v.receipt),'synthetic')
 assert.equal(cancelled,0)
})
test('late streaming final is ignored and cancelled exactly once',async()=>{
 let resolve, cancelled=0
 const pending=new Promise(r=>resolve=r)
 assert.equal(await boundedVoiceFinal({finish:()=>pending,cancel:()=>cancelled++},5),null)
 resolve('late');await pending;assert.equal(cancelled,1)
})
test('abort, rejected or unavailable recognition returns REST fallback',async()=>{
 for(const finish of [async()=>null,async()=>{throw Error('synthetic')}]) {
  let cancelled=0;assert.equal(await boundedVoiceFinal({finish,cancel:()=>cancelled++},100),null);assert.equal(cancelled,1)
 }
 const abort=new AbortController();let cancelled=0
 const result=boundedVoiceFinal({finish:()=>new Promise(()=>{}),cancel:()=>cancelled++},1000,abort.signal)
 abort.abort();assert.equal(await result,null);assert.equal(cancelled,1)
})
test('browser MIME negotiation preserves Safari and unsupported browsers',()=>{
 assert.equal(supportedVoiceMime(v=>v==='audio/mp4'),'audio/mp4')
 assert.equal(supportedVoiceMime(()=>false),'')
})
test('microphone disconnect notified once; intentional cleanup stays silent',()=>{
 const track=new EventTarget();track.readyState='live';let lost=0
 const stream={getAudioTracks:()=>[track]}
 const clear=monitorMicrophoneLoss(stream,()=>lost++)
 track.dispatchEvent(new Event('ended'));track.dispatchEvent(new Event('ended'));clear()
 assert.equal(lost,1)
 monitorMicrophoneLoss(stream,()=>lost++)()
 track.dispatchEvent(new Event('ended'));assert.equal(lost,1)
})
test('reopening is bounded, visible, online and never after advancement',()=>{
 const good={enabled:true,attempts:1,heard:true,retry:true,advanced:false,visible:true,online:true}
 assert.equal(canReopenReviewMic(good),true)
 for(const patch of [{enabled:false},{attempts:3},{heard:false},{retry:false},{advanced:true},{visible:false},{online:false}])
  assert.equal(canReopenReviewMic({...good,...patch}),false)
})
test('shared story, generic lesson and recorder use the runtime; KG untouched',async()=>{
 for(const path of ['../features/lessons/use-story-voice.ts','../components/lessons/lesson-experience.tsx','../hooks/use-audio-recorder.ts','../components/lessons/conversation-engine.tsx']){
  const source=await readFile(new URL(path,import.meta.url),'utf8')
  assert.match(source,/monitorMicrophoneLoss/)
  assert.match(source,/requestKGMicrophone/)
 }
})
