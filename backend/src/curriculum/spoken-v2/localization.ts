import { z } from 'zod'
import raw from './localization.json'
import { spokenCatalog, findSpokenLevel } from './contract'

export const spokenLocaleSchema = z.enum(['en','mr','hi'])
export type SpokenLocale = z.infer<typeof spokenLocaleSchema>
const text = z.string().trim().min(1).max(300)
const devanagari = text.refine(s => /[\u0900-\u097F]/.test(s))
const bilingual = z.object({mr:devanagari,hi:devanagari}).strict()
export const spokenLocalizationSchema = z.object({
  version:z.literal('spoken-v2'),revision:z.literal('localization-1'),
  units:z.array(z.object({
    id:text,englishTitle:text,title:bilingual,
    vocabulary:z.array(z.object({en:text,mr:devanagari,hi:devanagari}).strict()).length(10),
  }).strict()).length(64),
  referenceSessions:z.array(z.object({id:text,title:bilingual,instruction:bilingual}).strict()).length(16),
}).strict().superRefine((o,ctx)=>{
  const fail=(message:string)=>ctx.addIssue({code:z.ZodIssueCode.custom,message})
  if(new Set(o.units.map(u=>u.id)).size!==64) fail('Duplicate unit translations')
  for(const u of o.units){
    const original=findSpokenLevel(u.id)
    if(!original||original.title!==u.englishTitle||u.vocabulary.some((w,i)=>w.en!==original.vocabulary[i])) fail('Translation must match canonical English identity: '+u.id)
  }
  if(new Set(o.referenceSessions.map(s=>s.id)).size!==16) fail('Duplicate session translations')
  for(const s of o.referenceSessions) if(!spokenCatalog.referenceSessions.some(r=>r.id===s.id)) fail('Unknown session')
})
export const spokenLocalization = spokenLocalizationSchema.parse(raw)
/** English targets, canonical IDs, grading and sequence stay unchanged.
 * This projection is for presentation, not authorization or scoring. */
export function localizedSpokenUnit(id:string,locale:SpokenLocale){
  const l=findSpokenLevel(id)
  const t=spokenLocalization.units.find(u=>u.id===id)
  if(!l||!t)return undefined
  return {...l,displayTitle:locale==='en'?l.title:t.title[locale],
    vocabularyDisplay:t.vocabulary.map(w=>({target:w.en,meaning:locale==='en'?w.en:w[locale]}))}
}
export function localizedReferenceSessions(locale:SpokenLocale){
  return spokenCatalog.referenceSessions.map(s=>{
    const t=spokenLocalization.referenceSessions.find(r=>r.id===s.id)!
    return {...s,displayTitle:locale==='en'?s.title:t.title[locale],
      instruction:locale==='en'?s.prompt:t.instruction[locale],englishPrompt:s.prompt}
  })
}
export const spokenSpeechLocale = {en:'en-IN',mr:'mr-IN',hi:'hi-IN'} as const
