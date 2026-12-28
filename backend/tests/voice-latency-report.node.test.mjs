import { test } from 'node:test'
import assert from 'node:assert/strict'
import { analyzeVoiceLatency } from '../scripts/report-voice-latency.mjs'
const id='12345678-1234-4abc-8def-123456789abc', second='12345678-1234-4abc-8def-123456789abd'
const line=(timingId,stage,fields)=>'INFO: '+JSON.stringify({message:'Voice latency timing',timingId,stage,success:true,...fields})
test('joins numeric timings and never emits IDs, transcripts or credentials',()=>{
  const browser={turns:[{submissionId:id,level:'g02-l01',complete:false,metrics:{childWait:1200,interruptStop:8,secret:999}},{submissionId:second,level:'g02-l01',complete:true,metrics:{childWait:1700}}]}
  const logs=[line(id,'qwen',{firstContentMs:100,validatedMs:400,student:'secret'}),line(id,'azureSdk',{firstAudioMs:200}),line(id,'azureSdk',{firstAudioMs:999}),line(second,'qwen',{validatedMs:-1}),line('invalid','qwen',{firstContentMs:10})]
  const r=analyzeVoiceLatency(browser,logs,{minSamples:2,budgetMs:1500})
  assert.equal(r.gate,'SLOW_BROWSER_START');assert.equal(r.counts.joined,1);assert.equal(r.counts.duplicates,1)
  assert.equal(r.summary['browser.childWait'].p50Ms,1200);assert.equal(r.summary['browser.childWait'].p95Ms,1700)
  assert.equal(r.summary['azureSdk.firstAudioMs'].p95Ms,200)
  assert.doesNotMatch(JSON.stringify(r),/secret|12345678/)
})
test('insufficient samples or missing browser audio never pass a latency budget',()=>{
  assert.equal(analyzeVoiceLatency({turns:[]},[]).gate,'INSUFFICIENT_BROWSER_SAMPLES')
  const r=analyzeVoiceLatency({turns:[{submissionId:id,level:'g02-l01',metrics:{speechToText:200}}]},[line(id,'qwen',{validatedMs:100})],{minSamples:1})
  assert.equal(r.counts.audibleStarts,0);assert.equal(r.gate,'INSUFFICIENT_BROWSER_SAMPLES')
})


test('Class 1 and Class 2 reports never mix, and realtime finalization joins the same anonymous turn',()=>{
  const browser={turns:[{submissionId:id,level:'g01-l01',metrics:{childWait:2400}},{submissionId:second,level:'g02-l01',metrics:{childWait:1000}}]}
  const logs=[line(id,'sarvamRealtime',{durationMs:4000,finalizationMs:230}),line(id,'qwenBridge',{durationMs:900}),line(id,'azureSdk',{firstAudioMs:220})]
  const r=analyzeVoiceLatency(browser,logs,{level:'g01-l01',minSamples:1})
  assert.equal(r.counts.turns,1);assert.equal(r.counts.joined,1)
  assert.equal(r.summary['sarvamRealtime.finalizationMs'].p95Ms,230)
  assert.equal(r.summary['browser.childWait'].p95Ms,2400)
  assert.equal(analyzeVoiceLatency(browser,logs,{minSamples:1}).summary['browser.childWait'].p95Ms,1000)
})


test('any registered grade-level can be reported independently; invalid level keys rejected',()=>{
  const browser={turns:[{submissionId:id,level:'g10-l10',metrics:{childWait:1300}},{submissionId:second,level:'g01-l01',metrics:{childWait:2500}}]}
  const r=analyzeVoiceLatency(browser,[],{level:'g10-l10',minSamples:1})
  assert.equal(r.counts.turns,1);assert.equal(r.summary['browser.childWait'].p95Ms,1300)
  for(const level of ['*','g11-l01','g00-l00','g03-l11']) assert.throws(()=>analyzeVoiceLatency(browser,[],{level}))
})
