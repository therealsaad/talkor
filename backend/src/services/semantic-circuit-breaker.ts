/** Process-local resilience for the optional Qwen-first route. No learner data,
 * durable state, or authorization decisions. One recovery probe per cooldown. */
export type SemanticOutcome='healthy'|'transient'|'neutral'
export class SemanticCircuitBreaker {
 private failures=0
 private openUntil=0
 private probing=false
 private epoch=0
 private readonly now:()=>number
 private readonly threshold:number
 private readonly cooldownMs:number
 constructor(now=Date.now,threshold=3,cooldownMs=15000){
  this.now=now;this.threshold=threshold;this.cooldownMs=cooldownMs
 }
 acquire():((outcome:SemanticOutcome)=>void)|null{
  if(this.openUntil&&this.now()<this.openUntil)return null
  if(this.openUntil&&this.probing)return null
  const probe=!!this.openUntil
  if(probe)this.probing=true
  const epoch=this.epoch
  let settled=false
  return outcome=>{
   if(settled)return
   settled=true
   if(epoch!==this.epoch)return
   if(outcome==='healthy'){
    this.failures=0;this.openUntil=0;this.probing=false
    // Ignore old in-flight failures when a recovery probe succeeds.
    if(probe)this.epoch++
   }else if(outcome==='transient'){
    if(probe||++this.failures>=this.threshold){
     this.openUntil=this.now()+this.cooldownMs;this.probing=false;this.epoch++
    }
   }else if(probe){
    this.probing=false
   }
  }
 }
}
