import assert from 'node:assert/strict'
import {test} from 'node:test'
import {readFile} from 'node:fs/promises'
import vm from 'node:vm'
import ts from 'typescript'

async function load(path){
 const source=await readFile(new URL(path,import.meta.url),'utf8')
 const exports={}
 vm.runInNewContext(ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS}}).outputText,
  {exports,require:()=>({}),setTimeout,clearTimeout})
 return exports
}
const {finishGuidedRecognition,GUIDED_FINAL_WAIT_MS}=await load('../../features/lessons/guided-recognition-deadline.ts')
const {guidedRealtimeTicketEndpoint}=await load('../../services/realtime-stt.ts')
test('guided realtime uses distinct fixed route paths; no arbitrary lesson or URL',()=>{
 assert.equal(guidedRealtimeTicketEndpoint('spoken-v2-g01-l01-s07-t02'),'/spoken-v2-student/guided/realtime-ticket')
 assert.equal(guidedRealtimeTicketEndpoint('spoken-v2-g01-l02-s04-t03'),'/spoken-v2-student/colours/guided/realtime-ticket')
 for(const bad of ['spoken-v2-g02-l01-s01-t01','spoken-v2-g01-l02-s01','https://example.test','kg1'])
  assert.equal(guidedRealtimeTicketEndpoint(bad),null)
})
test('timely opaque receipt wins exactly once without cancelling a valid capture',async()=>{
 assert.equal(GUIDED_FINAL_WAIT_MS,1800)
 let cancelled=0
 const receipt={recognitionReceipt:'a'.repeat(48)}
 assert.equal(await finishGuidedRecognition({finish:async()=>receipt,cancel:()=>cancelled++},50),receipt)
 assert.equal(cancelled,0)
})
test('late final and failed capture cancel before REST fallback and cannot later grant credit',async()=>{
 let late,cancelled=0
 const capture={finish:()=>new Promise(resolve=>{late=resolve}),cancel:()=>cancelled++}
 const result=await finishGuidedRecognition(capture,5)
 assert.equal(result,null);assert.equal(cancelled,1)
 late({recognitionReceipt:'b'.repeat(48)})
 await Promise.resolve();assert.equal(cancelled,1)
 assert.equal(await finishGuidedRecognition({finish:async()=>{throw Error('offline')},cancel:()=>cancelled++},50),null)
 assert.equal(cancelled,2)
})
