/** Called only after the existing guided access adapter has authorized the actor,
 * checked the current revision, reviewed media and (for non-pilots) school and
 * student consent. This is an additional restriction, not an access grant. */
export function semanticSchoolRolloutAllowed(
 schoolId:string|undefined,levelId:string,revision:string,
 config:NodeJS.ProcessEnv=process.env,
){
 if(config.TALKORA_SEMANTIC_SCHOOL_ROLLOUT_ENABLED!=='YES'||config.TALKORA_GUIDED_SCHOOL_RELEASE_ENABLED!=='YES'||!schoolId||! /^[a-f0-9]{24}$/.test(schoolId))return false
 const exact=[schoolId,levelId,revision].join(':')
 return (config.TALKORA_SEMANTIC_SCHOOL_UNITS||'').split(',').map(s=>s.trim()).includes(exact)
}
