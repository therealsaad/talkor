import { spokenCatalog } from './contract'
import raw from './hello-preview-prompts.json'
export type PreviewLocale = 'en'|'mr'|'hi'
export const helloPreviewPrompts=raw.map((p,i)=>{
 const original=spokenCatalog.referenceSessions[i]
 if(!original||p.id!==original.id||JSON.stringify(p.words)!==JSON.stringify(original.words)||p.independent!==(original.independent||i===12)||p.independent&&p.model!==null)throw new Error('Invalid Hello preview prompt')
 return p
})
export function helloPreviewPrompt(id:string){return helloPreviewPrompts.find(p=>p.id===id)}
/** Transcript observation only. Never pronunciation, mastery, XP or advancement.
 * No user content is returned or echoed in feedback. */
export function helloPreviewFeedback(id:string,transcript:string|null,locale:PreviewLocale){
 const p=helloPreviewPrompt(id)
 if(!p)throw new Error('Unknown preview session')
 const text=(transcript||'').toLowerCase()
 const tokens=new Set(text.match(/[a-z]+/g)||[])
 const any=p.words.some(w=>tokens.has(w))
 const home=/[\u0900-\u097f]/.test(text)
 if(!text.trim())return {heard:false,retry:true,message:locale==='mr'?'पुन्हा प्रयत्न करूया.':locale==='hi'?'फिर कोशिश करें।':"Let's try again.",language:locale==='mr'?'mr-IN':locale==='hi'?'hi-IN':'en-IN'} as const
 if(home||!any)return {heard:true,retry:true,message:locale==='mr'?'छान प्रयत्न. आता इंग्रजीत बोला.':locale==='hi'?'अच्छी कोशिश। अब अंग्रेज़ी में बोलो।':'Nice try! Say it in English.',language:locale==='mr'?'mr-IN':locale==='hi'?'hi-IN':'en-IN'} as const
 return {heard:true,retry:false,message:'Good try! Keep speaking English.',language:'en-IN'} as const
}

/** Published speech uses the server's STT metadata, never the UI locale.
 * Unknown language must not be guessed from Devanagari. No learner words
 * are echoed or passed to the bounded coach. */
export function helloAdaptiveFeedback(id:string,transcript:string|null,detectedLanguage:unknown){
 const locale:PreviewLocale=detectedLanguage==='hi-IN'?'hi':detectedLanguage==='mr-IN'?'mr':'en'
 const p=helloPreviewPrompt(id)
 if(!p)throw new Error('Unknown Hello session')
 if(locale==='en')return {...helloPreviewFeedback(id,transcript,'en'),coachingLocale:locale,englishReturn:''}
 const language=locale==='hi'?'hi-IN':'mr-IN'
 if(!transcript?.trim())return {...helloPreviewFeedback(id,null,locale),coachingLocale:locale,englishReturn:''}
 const encouragement=locale==='hi'?'बहुत अच्छा प्रयास!':'छान प्रयत्न!'
 const cue=locale==='hi'?'अब अंग्रेज़ी में बोलकर देखो।':'आता इंग्रजीत बोलून पाहा.'
 // Independent and recall sessions must not disclose the model.
 const englishReturn=p.independent?'Try in English.':p.model?'Try in English: '+p.model:'Try in English.'
 const message=[encouragement,p.locale[locale],cue].join(' ')
 return {heard:true,retry:true,message,language,coachingLocale:locale,englishReturn} as const
}
