import { spokenCatalog } from './contract'
import raw from './hello-preview-prompts.json'
import { teachingFeedback, adaptiveTeachingFeedback, teachingSpeechLocale, type PreviewLocale } from './teaching-feedback'
export type { PreviewLocale } from './teaching-feedback'
export const helloPreviewPrompts=raw.map((p,i)=>{
 const original=spokenCatalog.referenceSessions[i]
 if(!original||p.id!==original.id||JSON.stringify(p.words)!==JSON.stringify(original.words)||p.independent!==(original.independent||i===12)||p.independent&&p.model!==null)throw new Error('Invalid Hello preview prompt')
 return p
})
export function helloPreviewPrompt(id:string){return helloPreviewPrompts.find(p=>p.id===id)}
// Compatibility API: existing released Hello sessions retain exactly the shared policy.
export const helloSpeechLocale=teachingSpeechLocale
export function helloPreviewFeedback(id:string,transcript:string|null,locale:PreviewLocale){
 const p=helloPreviewPrompt(id)
 if(!p)throw new Error('Unknown preview session')
 return teachingFeedback(p,transcript,locale)
}
export function helloAdaptiveFeedback(id:string,transcript:string|null,detectedLanguage:unknown){
 const p=helloPreviewPrompt(id)
 if(!p)throw new Error('Unknown Hello session')
 return adaptiveTeachingFeedback(p,transcript,detectedLanguage)
}
