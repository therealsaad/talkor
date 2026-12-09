import { z } from 'zod'
import raw from './catalog.json'

const grade = z.number().int().min(1).max(8)
const unit = z.number().int().min(1).max(8)
const phrase = z.string().trim().min(1).max(300)
const modules = z.enum(['listen_repeat','visual_vocabulary','sentence','conversation','roleplay','assessment'])
const theme = z.object({
  scene: z.string().regex(/^[a-z0-9-]+$/),
  layout: z.enum(['storybook','gallery','stage','explore','market','journey']),
  motion: z.enum(['wave','paint','bounce','float','slide','pop','drift']),
  palette: z.array(z.string().regex(/^#[0-9A-F]{6}$/)).length(3),
  assetStatus: z.literal('planned'),
}).strict()
const profile = z.object({
  grade, cefr: z.enum(['Pre-A1','A1','A2','A2+','B1']),
  minutesMin: z.number().int().min(5).max(15),
  minutesMax: z.number().int().min(5).max(15),
  sessionsPerWeek: z.number().int().min(3).max(4),
  marathi: z.enum(['high','medium','low','minimal','on-request']),
}).strict().refine(p => p.minutesMin <= p.minutesMax)
const level = z.object({
  id: z.string().regex(/^spoken-v2-g0[1-8]-l0[1-8]$/),
  grade, level: unit, term: z.union([z.literal(1),z.literal(2)]),
  title: phrase, vocabulary: z.array(phrase).length(10),
  grammarPatterns: z.array(phrase).min(1).max(4),
  pronunciationTargets: z.array(phrase).min(1).max(4),
  speakingGoal: phrase, theme,
  contentStatus: z.enum(['planned','reference-plan']),
}).strict()
const session = z.object({
  id: z.string().regex(/^spoken-v2-g01-l01-s(?:0[1-9]|1[0-6])$/),
  week: z.number().int().min(1).max(4), order: z.number().int().min(1).max(16),
  title: phrase, module: modules, prompt: phrase, words: z.array(phrase).min(1).max(10),
  independent: z.boolean(),
}).strict()
export const spokenCatalogSchema = z.object({
  version: z.literal('spoken-v2'), source: phrase,
  profiles: z.array(profile).length(8), levels: z.array(level).length(64),
  referenceSessions: z.array(session).length(16),
}).strict().superRefine((c,ctx) => {
  const issue = (message:string) => ctx.addIssue({code:z.ZodIssueCode.custom,message})
  if (new Set(c.profiles.map(p=>p.grade)).size !== 8) issue('Missing grade profile')
  if (new Set(c.levels.map(l=>l.id)).size !== 64 || new Set(c.levels.map(l=>l.theme.scene)).size !== 64) issue('Duplicate level identity or scene')
  for (const l of c.levels) {
    if (l.id !== 'spoken-v2-g0'+l.grade+'-l0'+l.level || l.term !== (l.level<=4?1:2)) issue('Invalid level identity')
    if(new Set(l.vocabulary.map(w=>w.toLowerCase())).size !== 10) issue('Duplicate vocabulary in '+l.id)
    if(l.contentStatus !== (l.grade===1&&l.level===1?'reference-plan':'planned')) issue('Unexpected content status')
  }
  const pilot = c.levels.find(l=>l.grade===1&&l.level===1)
  if(!pilot) {issue('Missing reference level');return}
  c.referenceSessions.forEach((s,i)=>{
    if(s.order!==i+1 || s.week!==Math.floor(i/4)+1 || s.id!==pilot.id+'-s'+String(i+1).padStart(2,'0')) issue('Invalid reference sequence')
    if(s.words.some(w=>!pilot.vocabulary.includes(w))) issue('Word outside reference unit')
    if((s.module==='assessment')!==(i===15)) issue('Invalid assessment placement')
  })
})
export type SpokenCatalog = z.infer<typeof spokenCatalogSchema>
export type SpokenLevel = SpokenCatalog['levels'][number]
export const spokenCatalog = spokenCatalogSchema.parse(raw)
export function findSpokenLevel(id:string): SpokenLevel | undefined {
  return spokenCatalog.levels.find(l=>l.id===id)
}
export const weeklyPhases = ['learn','use','perform','review'] as const
// Blueprint only: not fully authored lessons or a publishing operation.
export function sessionBlueprint(id:string) {
  const l=findSpokenLevel(id)
  if(!l)return undefined
  const p=spokenCatalog.profiles.find(p=>p.grade===l.grade)!
  return weeklyPhases.flatMap((phase,w)=>Array.from({length:p.sessionsPerWeek},(_,i)=>({
    id:l.id+'-s'+String(w*p.sessionsPerWeek+i+1).padStart(2,'0'),
    week:w+1, phase, order:w*p.sessionsPerWeek+i+1,
  })))
}
