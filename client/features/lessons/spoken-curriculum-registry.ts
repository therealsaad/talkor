import manifest from './spoken-manifest.generated.json'
export type SpokenGrade = 1|2|3|4|5|6|7|8
export type SpokenLevelPlan = typeof manifest.grades[number]['levels'][number]
export const SPOKEN_DEVELOPMENT_SCOPE = Object.freeze(manifest.developmentScope)
export const SPOKEN_GRADE_PLANS = manifest.grades
export function spokenGradePlan(grade:number){
  if(!Number.isInteger(grade)||grade<1||grade>8)return undefined
  return SPOKEN_GRADE_PLANS.find(g=>g.grade===grade)
}
/** Version-qualified plans are not old workspaces, playable routes or DB IDs. */
export function spokenLevelPlan(id:string):SpokenLevelPlan|undefined{
  if(!/^spoken-v2-g0[1-8]-l0[1-8]$/.test(id))return undefined
  return SPOKEN_GRADE_PLANS.flatMap(g=>g.levels).find(l=>l.id===id)
}
