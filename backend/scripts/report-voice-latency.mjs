import { readFile, writeFile, stat } from 'node:fs/promises'
import { pathToFileURL } from 'node:url'

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/
const browserKeys = ['silenceWait','speechToText','aiTeaching','toAudioStart','childWait','recorderToAudio','ackWait','interruptStop','interruptMicReady','acousticDetect','acousticStop','acousticMicReady']
const stages = {
  sttRequest: ['durationMs'], teachingRequest: ['durationMs'], audioRequest: ['durationMs'],
  qwen: ['firstContentMs','doneMs','validatedMs','loadMs','promptMs','generationMs'],
  azureSdk: ['firstAudioMs','durationMs'], azureFramed: ['firstAudioMs','durationMs'],
  azureHandoff: ['durationMs'], sarvamRealtime: ['durationMs','finalizationMs'], qwenBridge: ['durationMs'],
}
const valid = x => typeof x === 'number' && Number.isFinite(x) && x >= 0 && x <= 120000
const percentile = (values,p) => values[Math.ceil(values.length*p)-1]
const stats = samples => {
  if (!samples.length) return null
  const v = samples.map(Math.round).sort((a,b)=>a-b)
  return { count:v.length, p50Ms:percentile(v,.5), p95Ms:percentile(v,.95), maxMs:v.at(-1) }
}
export function analyzeVoiceLatency(browser, lines, { minSamples=30, budgetMs=1500, level='g02-l01' }={}) {
  if (typeof level !== 'string' || !/^g(?:0[0-9]|10)-l(?:0[1-9]|10)$/.test(level)) throw Error('Unsupported level')
  if (!Number.isInteger(minSamples)||minSamples<1||minSamples>2000||!Number.isInteger(budgetMs)||budgetMs<100||budgetMs>120000)
    throw Error('Invalid sample threshold or budget')
  if (!Array.isArray(browser?.turns) || browser.turns.length>200) throw Error('Invalid browser export')
  const turns=new Map(), grouped=new Map()
  let duplicates=0, unmatched=0, invalid=0, failed=0
  for(const row of browser.turns) {
    if(row?.level!==level||!UUID.test(row?.submissionId||'')) continue
    if(turns.has(row.submissionId)) { duplicates++; continue }
    const metrics={}
    for(const key of browserKeys) if(valid(row.metrics?.[key])) metrics[key]=row.metrics[key]
    turns.set(row.submissionId,{metrics,acknowledged:row.complete===true,provider:new Map()})
  }
  for(const line of lines) {
    let e
    try { const start=line.indexOf('{'); if(start<0) continue; e=JSON.parse(line.slice(start)) } catch { invalid++; continue }
    if(e?.message!=='Voice latency timing') continue
    if(!UUID.test(e.timingId||'')||!Object.hasOwn(stages,e.stage)) {invalid++;continue}
    const turn=turns.get(e.timingId)
    if(!turn) {unmatched++;continue}
    if(e.success!==true) {failed++;continue}
    if(turn.provider.has(e.stage)) {duplicates++;continue}
    const metrics={}
    for(const key of stages[e.stage]) if(valid(e[key])) metrics[key]=e[key]
    if(!Object.keys(metrics).length) {invalid++;continue}
    turn.provider.set(e.stage,metrics)
  }
  const add=(key,value)=>{if(!valid(value))return;const values=grouped.get(key)||[];values.push(value);grouped.set(key,values)}
  let audibleStarts=0, acknowledged=0, qwenTurns=0, azureTurns=0, joined=0, interrupted=0
  for(const turn of turns.values()) {
    for(const [key,value] of Object.entries(turn.metrics)) add('browser.'+key,value)
    if(valid(turn.metrics.childWait)) audibleStarts++
    if(valid(turn.metrics.interruptStop)||valid(turn.metrics.acousticStop)) interrupted++
    if(turn.acknowledged) acknowledged++
    for(const [stage,metrics] of turn.provider) for(const [key,value] of Object.entries(metrics)) add(stage+'.'+key,value)
    if(turn.provider.has('qwen')||turn.provider.has('qwenBridge')) qwenTurns++
    const azure=turn.provider.has('azureSdk')||turn.provider.has('azureFramed')||turn.provider.has('azureHandoff')
    if(azure) azureTurns++
    if((turn.provider.has('qwen')||turn.provider.has('qwenBridge'))&&azure&&valid(turn.metrics.childWait)) joined++
  }
  const summary=Object.fromEntries([...grouped].sort(([a],[b])=>a.localeCompare(b)).map(([key,samples])=>[key,stats(samples)]))
  const actual=summary['browser.childWait']
  const gate=audibleStarts<minSamples?'INSUFFICIENT_BROWSER_SAMPLES':actual.p95Ms<=budgetMs?'PASS_BROWSER_START_BUDGET':'SLOW_BROWSER_START'
  return {kind:'talkora-voice-latency',level,method:'actual browser and provider durations, joined by random ephemeral turn ID; clocks never subtracted',
    counts:{turns:turns.size,audibleStarts,acknowledged,interrupted,qwenTurns,azureTurns,joined,duplicates,unmatched,invalid,failed},
    threshold:{minSamples,budgetP95Ms:budgetMs},gate,summary,
    limitations:['browser audio start is a playback event, not a physical acoustic measurement','successful provider stages only; missing metrics are not zero','first Qwen content is a received stream fragment, not guaranteed first token','STT browser timing includes finalization/upload as applicable','no evidence of teaching quality or full-duplex accuracy']}
}

async function boundedRead(path) {
  const s=await stat(path)
  if(!s.isFile()||s.size>25*1024*1024) throw Error('Input must be a local file no larger than 25 MiB')
  return readFile(path,'utf8')
}
export async function run(argv=process.argv.slice(2)) {
  const args={}
  for(const a of argv) {
    const m=/^--(browser|node|python|out|min-samples|budget-ms|level)=(.+)$/.exec(a)
    if(!m||Object.hasOwn(args,m[1])) throw Error('Invalid report argument')
    args[m[1]]=m[2]
  }
  if(!args.browser||!args.node||!args.python) throw Error('Use --browser=report.json --node=node.log --python=python.log [--out=summary.json]')
  const browser=JSON.parse(await boundedRead(args.browser))
  const logs=(await boundedRead(args.node))+'\n'+(await boundedRead(args.python))
  const report=analyzeVoiceLatency(browser,logs.split(/\r?\n/),{minSamples:args['min-samples']===undefined?30:Number(args['min-samples']),budgetMs:args['budget-ms']===undefined?1500:Number(args['budget-ms']),level:args.level||'g02-l01'})
  const output=JSON.stringify(report,null,2)+'\n'
  if(args.out) await writeFile(args.out,output,{flag:'wx',mode:0o600})
  console.log(output)
  if(report.gate!=='PASS_BROWSER_START_BUDGET') process.exitCode=1
  return report
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href) run().catch(()=>{console.error('VOICE_LATENCY_REPORT_FAILED: invalid input or inaccessible output');process.exitCode=1})
