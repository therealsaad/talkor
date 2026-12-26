import {performance} from 'node:perf_hooks'

export type ClassroomProbe={id:string;run:()=>Promise<boolean>}
/** Explicitly bounded model-only concurrency. Never abort the entire report on one failure. */
export async function runClassroomProbes(cases:readonly ClassroomProbe[],concurrency:number){
 if(!Number.isInteger(concurrency)||concurrency<1||concurrency>8||!cases.length||cases.length>40)throw Error('Invalid synthetic probe limits')
 const checks:Array<{id:string;passed:boolean;elapsedMs:number}>=new Array(cases.length)
 let next=0
 await Promise.all(Array.from({length:Math.min(concurrency,cases.length)},async()=>{
  for(;;){
   const index=next++
   if(index>=cases.length)return
   const scenario=cases[index],start=performance.now()
   let passed=false
   try{passed=await scenario.run()}catch{/* failure is reported, not concealed */}
   checks[index]={id:scenario.id,passed,elapsedMs:Math.round(performance.now()-start)}
  }
 }))
 const times=checks.map(c=>c.elapsedMs).sort((a,b)=>a-b)
 const percentile=(p:number)=>times[Math.ceil(times.length*p)-1]
 return {concurrency,total:checks.length,checks,passed:checks.every(c=>c.passed),
  p50Ms:percentile(.5),p95Ms:percentile(.95),maxMs:percentile(1),studentReleaseCertified:false,actualMicCertified:false}
}
