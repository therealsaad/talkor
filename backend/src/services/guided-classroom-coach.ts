import {brainOrigin} from '../config/voice-service-origins'
import {env} from '../config/env'
import {GUIDED_REVISION,type GuidedStep} from '../curriculum/spoken-v2/guided-classroom'
import type {PreviewLocale} from '../curriculum/spoken-v2/teaching-feedback'
export type GuidedCoachAction='REPEAT'|'ENCOURAGE'|'MODEL'|'BRIDGE'|'BRIDGE_MODEL'
export function guidedCoachActions(step:GuidedStep,locale:PreviewLocale,modelAvailable:boolean):GuidedCoachAction[]{
 if(step.independent)return locale==='en'?['REPEAT']:['BRIDGE']
 if(locale!=='en')return modelAvailable?['BRIDGE','BRIDGE_MODEL']:['BRIDGE']
 return modelAvailable?['REPEAT','ENCOURAGE','MODEL']:['REPEAT','ENCOURAGE']
}
export async function chooseGuidedCoachAction(step:GuidedStep,locale:PreviewLocale,category:'partial'|'help',modelAvailable:boolean,signal:AbortSignal):Promise<GuidedCoachAction|null>{
 const allowed=guidedCoachActions(step,locale,modelAvailable)
 const key=process.env.TALKORA_SERVICE_KEY||env.talkoraServiceKey
 if(process.env.TALKORA_GUIDED_QWEN_ENABLED!=='true'||key.length<32||signal.aborted||allowed.length<2)return null
 try{
  const response=await fetch(brainOrigin()+'/v1/brain/guided-coach',{method:'POST',redirect:'error',headers:{'Content-Type':'application/json','X-Talkora-Service-Key':key},signal:AbortSignal.any([signal,AbortSignal.timeout(4500)]),body:JSON.stringify({revision:GUIDED_REVISION,stepId:step.id,prompt:step.text,targets:step.targets,category,locale,independent:step.independent,modelAvailable})})
  if(!response.ok)return null
  const result=await response.json() as {action?:unknown}
  return typeof result.action==='string'&&allowed.includes(result.action as GuidedCoachAction)?result.action as GuidedCoachAction:null
 }catch{return null}
}

