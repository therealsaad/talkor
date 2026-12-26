import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import vm from 'node:vm'
import ts from 'typescript'
const exports={}
const source=await readFile(new URL('../../features/lessons/adaptive-revision-session.ts',import.meta.url),'utf8')
vm.runInNewContext(ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS}}).outputText,{exports,Error,Set})
const {runRevisionSession,buildRevisionQueue}=exports
const item=(stepId,unit='hello')=>({stepId,unit,question:'Reviewed prompt',cue:'book',reviews:0,dueAt:'2026-01-01'})
const prompt={ticket:'prompt-signed',question:'Reviewed prompt',cue:'book',audioBase64:'test',contentType:'audio/wav',provider:'priya-v7'}
const feedback={audioBase64:'test',contentType:'audio/wav',provider:'azure',message:'Good try',language:'en-IN'}
const plain=x=>JSON.parse(JSON.stringify(x))
test('mixes the two authorized queues, never invents or duplicates a step, caps to five',()=>{
 const queue=buildRevisionQueue({units:[{unit:'hello',due:[item('a'),item('b'),item('c'),item('d')]},{unit:'colours',due:[item('e'),item('f'),item('g')]}]})
 assert.deepEqual(plain(queue.map(x=>[x.stepId,x.unit])),[['a','hello'],['e','colours'],['b','hello'],['f','colours'],['c','hello']])
})
test('hands-free prompt, microphone, grading, playback, and only then signed ACK',async()=>{
 const calls=[];let attempt=0
 const result=await runRevisionSession([item('a')],{
  phase:p=>calls.push(p),prompt:async()=>prompt,play:async a=>calls.push(a.provider),
  record:async()=>{calls.push('record');return {audio:{},durationMs:500}},
  turn:async(_item,ticket)=>{assert.equal(ticket,prompt.ticket);calls.push('turn');attempt++;return {...feedback,accepted:attempt===2,retry:attempt!==2,...(attempt===2?{ticket:'accepted-signed'}:{})}},
  ack:async(_item,ticket)=>{assert.equal(ticket,'accepted-signed');calls.push('ack')}
 },new AbortController().signal)
 assert.deepEqual(plain(result),{reviewed:1,stillDue:0})
 assert.deepEqual(calls,['preparing','speaking','priya-v7','listening','record','thinking','turn','feedback','azure','speaking','priya-v7','listening','record','thinking','turn','feedback','azure','saving','ack'])
})
test('bounded incorrect retries, cancellation during feedback, missing receipt never ACK',async()=>{
 let acks=0,turns=0
 const io={phase:()=>{},prompt:async()=>prompt,play:async()=>{},record:async()=>({audio:{},durationMs:500}),turn:async()=>{turns++;return {...feedback,accepted:false,retry:true}},ack:async()=>{acks++}}
 assert.deepEqual(plain(await runRevisionSession([item('a')],io,new AbortController().signal)),{reviewed:0,stillDue:1})
 assert.equal(turns,2);assert.equal(acks,0)
 const controller=new AbortController()
 await assert.rejects(runRevisionSession([item('a')],{...io,turn:async()=>({...feedback,accepted:true,retry:false,ticket:'accepted'}),play:async a=>{if(a.provider==='azure')controller.abort()}},controller.signal))
 assert.equal(acks,0)
 await assert.rejects(runRevisionSession([item('a')],{...io,turn:async()=>({...feedback,accepted:true,retry:false})},new AbortController().signal))
 assert.equal(acks,0)
})
