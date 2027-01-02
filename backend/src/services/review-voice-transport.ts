import { env } from '../config/env'
import { realtimeSttReleaseAllowed } from './realtime-stt-protocol'
import { ApiError } from '../utils/ApiError'
import { checkReviewTurn } from './greetings-review'
import { homePractice, toysPractice } from './my-home-practice'
import { likesPractice } from './likes-practice'
import { readTeacherContext } from './teacher-turn-context'
import type { RecognitionScope } from './guided-recognition-receipts'

export type ReviewLocale='en'|'hi'|'mr'
type Actor={id:string;role:string;schoolId?:string}
type ReviewLevel='spoken-v2-g02-l01'|'spoken-v2-g02-l02'|'spoken-v2-g02-l03'|'spoken-v2-g04-l01'

/** Match only adapters which already enforce a published student's current
 * reviewed turn. Never infer publication from a grade or arbitrary step ID. */
export function reviewVoiceLevel(step:string):ReviewLevel|null{
 if(/^spoken-v2-g02-l01-s\d{2}(?:-t[1-5])?$/.test(step))return 'spoken-v2-g02-l01'
 if(/^spoken-v2-g02-l02-s\d{2}$/.test(step))return 'spoken-v2-g02-l02'
 if(/^spoken-v2-g02-l03-s\d{2}$/.test(step))return 'spoken-v2-g02-l03'
 if(/^spoken-v2-g04-l01-s\d{2}$/.test(step))return 'spoken-v2-g04-l01'
 return null
}

/** Shared review runtime is opt-in; existing process-local speech tickets
 * must not be mistaken for distributed production coordination. */
export function reviewVoiceRuntimeEnabled(){
 return process.env.TALKORA_REVIEW_VOICE_RUNTIME_ENABLED==='true'
}
export function reviewRealtimeAllowed(production:boolean,config:Record<string,string|undefined>=process.env){
 return config.TALKORA_REVIEW_VOICE_RUNTIME_ENABLED==='true'&&
 config.TALKORA_REALTIME_STT_ENABLED==='true'&&
 config.TALKORA_REVIEW_REALTIME_STT_ENABLED==='true'&&
 realtimeSttReleaseAllowed(production,config)&&
 config.SPEECH_PROVIDER==='sarvam'&&config.SARVAM_STT_MODEL==='saaras:v4'&&
 Boolean(config.SARVAM_API_KEY?.trim())
}
export function reviewRealtimeEnabled(){
 return reviewRealtimeAllowed(env.isProd)
}
export function reviewProgressiveEnabled(){
 return reviewVoiceRuntimeEnabled()&&!env.isProd&&process.env.TALKORA_REVIEW_PROGRESSIVE_ENABLED==='true'&&
 (process.env.AZURE_SPEECH_OUTPUT_FORMAT?.trim()||'audio-24khz-48kbitrate-mono-mp3')==='audio-24khz-48kbitrate-mono-mp3'
}

/** Recheck active student/current cursor and authentic teacher context at
 * issuance, websocket opening, finalization, and progressive playback.
 * The recognition/audio receipt binds to the exact signed prompt, not just
 * the locale used by the existing teacher-context signature. */
export async function authorizeReviewVoice(actor:Actor|undefined,step:string,authorization:string,locale:ReviewLocale,ticket:unknown):Promise<RecognitionScope>{
 const activity=reviewVoiceLevel(step)
 if(!actor||actor.role!=='STUDENT'||!activity||!authorization.startsWith('Bearer ')||!['en','hi','mr'].includes(locale)||
 typeof ticket!=='string'||!readTeacherContext({activity,step,authorization,promptTicket:locale},ticket,[step]))throw ApiError.forbidden()
 if(activity==='spoken-v2-g02-l01')await checkReviewTurn(actor,step)
 else if(activity==='spoken-v2-g02-l02')await homePractice.checkTurn(actor,step)
 else if(activity==='spoken-v2-g02-l03')await toysPractice.checkTurn(actor,step)
 else await likesPractice.checkTurn(actor,step)
 return {activity:'review:'+activity,step,authorization,promptTicket:ticket}
}
