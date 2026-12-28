import type {Stage} from '@/lib/lesson-turn-telemetry'

/** Observe an existing optional guided-feedback interruption. Never pause audio,
 * open a microphone or issue progress. A missing stop/recorder event remains
 * missing evidence. Candidate and confirmation are local monotonic times. */
export function createGuidedInterruptionTiming(id:string,mark:(id:string,stage:Stage,at?:number)=>void){
 let begun=false,stopped=false,ready=false
 return {
  begin(candidateAt?:number){
   if(begun)return
   begun=true
   if(candidateAt!==undefined&&Number.isFinite(candidateAt)&&candidateAt>=0){
    mark(id,'acousticCandidate',candidateAt);mark(id,'acousticConfirmed')
   }else mark(id,'interruptTap')
  },
  stopped(){if(!begun||stopped)return;stopped=true;mark(id,'audioStopped')},
  micReady(){if(!stopped||ready)return;ready=true;mark(id,'micReady')},
 }
}
