import type {RealtimeStt} from '@/services/realtime-stt'

export const GUIDED_FINAL_WAIT_MS=1800
/** A delayed/missing final must not hold the child in thinking for six seconds.
 * Cancel the socket before REST fallback; accept only the first timely final.
 * The ordinary recorded audio remains the sole fallback input. */
export function finishGuidedRecognition<T>(capture:RealtimeStt<T>,budgetMs=GUIDED_FINAL_WAIT_MS):Promise<T|null>{
 return new Promise(resolve=>{
  let settled=false
  const done=(value:T|null,cancel:boolean)=>{
   if(settled)return
   settled=true;clearTimeout(timer)
   if(cancel){try{capture.cancel()}catch{/* REST still owns the fallback */}}
   resolve(value)
  }
  const timer=setTimeout(()=>done(null,true),budgetMs)
  try{void capture.finish().then(value=>done(value,false),()=>done(null,true))}
  catch{done(null,true)}
 })
}
