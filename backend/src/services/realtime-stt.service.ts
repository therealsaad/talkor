import {distributedHandoffsEnabled,issueHandoff,takeHandoff} from './runtime/ephemeral-handoffs'
import {distributedRuntimeEnabled,providerRuntime,acquireRuntime} from './runtime/redis-coordination'
import type { Server, IncomingMessage } from 'node:http'
import type { Duplex } from 'node:stream'
import { randomBytes } from 'node:crypto'
import { Types } from 'mongoose'
import { env } from '../config/env'
import { buildCorsOptions } from '../config/cors-options'
import { VoiceSession } from '../models/VoiceSession'
import { Student } from '../models/Student'
import { verifyToken } from '../utils/jwt'
import { ApiError } from '../utils/ApiError'
import { capacityInt } from '../providers/voice/azure-capacity'
import { logger } from '../utils/logger'
import {errorCategory} from '../utils/error-category'
import { CurriculumAccessService } from './curriculum-access.service'
import { universalVoiceTransport, matchesVoiceTransport } from './universal-voice-policy'
import { acceptedVoiceTimingId, recordVoiceTiming } from './voice-latency-context'
import {guidedAccess,guidedPilotEligible,requireGuidedStep,verifyGuidedTicket} from './guided-classroom-access'
import {guidedRecognitionReceipts} from './guided-recognition-receipts'
import {coloursStudentAccess,requireColoursStep} from './colours-guided-progress'
import {GuidedTurnAdmission} from './guided-turn-admission'
import {authorizeReviewVoice,reviewRealtimeEnabled,type ReviewLocale} from './review-voice-transport'
import { finalTranscript, sarvamRealtimeUrl, validPcmFrame, MIN_PCM_BYTES, realtimeActivityAllowed, guidedRealtimeReleaseAllowed, realtimeSttReleaseAllowed, canonicalDetectedLanguage, configuredAutoLanguage } from './realtime-stt-protocol'

// Only this private adapter depends on ws. Keep the API subscription key on Node.
interface Peer {
  readyState: number
  bufferedAmount: number
  on(event: 'message', callback: (data: Buffer, binary: boolean) => void): void
  on(event: 'close' | 'error', callback: () => void): void
  send(data: string): void
  close(code?: number): void
  terminate(): void
}
const WS = require('ws') as {
  new (url: string, options: { headers: Record<string, string>; maxPayload: number; handshakeTimeout: number }): Peer
  WebSocketServer: new (options: { noServer: boolean; maxPayload: number; perMessageDeflate: boolean }) => {
    clients: Set<Peer>
    handleUpgrade(req: IncomingMessage, socket: Duplex, head: Buffer, callback: (peer: Peer) => void): void
    close(): void
  }
}
type GuidedUnit='hello'|'colours'
type Ticket = { token: string; studentId: string; sessionId: string; expires: number; timingId?: string; guidedPrompt?: string; guidedUnit?: GuidedUnit; reviewPrompt?:string;reviewLocale?:ReviewLocale }
type TicketScope=Pick<Ticket,'token'|'studentId'|'sessionId'|'guidedPrompt'|'guidedUnit'|'reviewPrompt'|'reviewLocale'>
type UpstreamFactory=(url:string,options:{headers:Record<string,string>;maxPayload:number;handshakeTimeout:number})=>Peer
const tickets = new Map<string, Ticket>()
const activeStudents = new Set<string>()
const OPEN = 1
const TICKET_TTL = 12_000
const MAX_CONNECTIONS = process.env.TALKORA_VOICE_CAPACITY_ENABLED === 'true'
  ? capacityInt('TALKORA_REALTIME_STT_MAX_CONNECTIONS',16,1,64) : 64

// Guided websocket connections are bounded separately from legacy voice and HTTP turns.
const guidedSocketAdmission=new GuidedTurnAdmission(capacityInt('TALKORA_GUIDED_REALTIME_MAX_ACTIVE',8,1,32),capacityInt('TALKORA_GUIDED_REALTIME_MAX_PER_SCHOOL',4,1,32))
function enabled() {
  return process.env.TALKORA_REALTIME_STT_ENABLED === 'true' && realtimeSttReleaseAllowed(env.isProd) &&
    env.speechProvider === 'sarvam' && Boolean(env.sarvamApiKey.trim()) && env.sarvamSttModel === 'saaras:v4'
}

export function guidedRealtimeEnabled(unit:GuidedUnit='hello'){
 return enabled()&&guidedRealtimeReleaseAllowed(env.isProd)&&
  process.env.TALKORA_GUIDED_REALTIME_STT_ENABLED==='true'&&
  (unit==='hello'||unit==='colours'&&process.env.TALKORA_COLOURS_GUIDED_REALTIME_STT_ENABLED==='true')
}

async function authorize(ticket: TicketScope) {
  const p = verifyToken(ticket.token)
  if (p.role !== 'STUDENT' || p.sub !== ticket.studentId) throw ApiError.forbidden()
  const student = await Student.findOne({ _id: p.sub, schoolId: p.schoolId, status: 'active' }).select('authVersion').lean()
  if (!student || (student.authVersion || 0) !== (p.sv || 0)) throw ApiError.unauthorized()
  if(ticket.reviewPrompt){
    if(!reviewRealtimeEnabled()||!ticket.reviewLocale)throw ApiError.forbidden()
    const scope=await authorizeReviewVoice({id:p.sub,role:p.role,schoolId:p.schoolId},ticket.sessionId,'Bearer '+ticket.token,ticket.reviewLocale,ticket.reviewPrompt)
    return {guidedScope:scope,session:null,schoolId:p.schoolId}
  }
  if(ticket.guidedPrompt){
    const actor={id:p.sub,role:p.role,schoolId:p.schoolId}
    const unit=ticket.guidedUnit??'hello'
    if(!guidedRealtimeEnabled(unit)||!guidedPilotEligible(actor))throw ApiError.forbidden()
    // Unit is assigned by the authenticated route, never by the websocket client.
    // Recheck publication, consent, current cursor and saved prompt at issuance,
    // connection and finalization. A Hello ticket cannot authorize Colours.
    if(unit==='colours'){
      const access=await coloursStudentAccess(actor),step=requireColoursStep(access,ticket.sessionId)
      if(!step.listenAfter)throw ApiError.forbidden()
      verifyGuidedTicket(access,ticket.guidedPrompt,['prompt'])
      return {guidedScope:{activity:access.id,step:step.id,authorization:'Bearer '+ticket.token,promptTicket:ticket.guidedPrompt},session:null,schoolId:p.schoolId}
    }
    const access=await guidedAccess(actor),step=requireGuidedStep(access,ticket.sessionId)
    if(!step.listenAfter)throw ApiError.forbidden()
    verifyGuidedTicket(access,ticket.guidedPrompt,['prompt'])
    return {guidedScope:{activity:access.id,step:step.id,authorization:'Bearer '+ticket.token,promptTicket:ticket.guidedPrompt},session:null,schoolId:p.schoolId}
  }
  if (!Types.ObjectId.isValid(ticket.sessionId)) throw ApiError.badRequest('Invalid voice session')
  const session = await VoiceSession.findOne({ _id: ticket.sessionId, studentId: p.sub, status: 'active' })
  if (!session?.activityId) throw ApiError.conflict('This voice session is not active')
  const access = await CurriculumAccessService.assertActivity(p.sub, String(session.activityId))
  if (!realtimeActivityAllowed(access.studentGrade, access.activity.activityKey, process.env.TALKORA_CLASS1_REALTIME_STT_ENABLED === 'true') &&
      !matchesVoiceTransport(session.metadata?.voiceTransport, universalVoiceTransport(access)))
    throw ApiError.forbidden()
  const autoLanguage=matchesVoiceTransport(session.metadata?.voiceTransport,universalVoiceTransport(access))||
    configuredAutoLanguage(env.sarvamSttLanguage)
  return {session,guidedScope:null,schoolId:p.schoolId,autoLanguage}
}

export async function issueRealtimeSttTicket(studentId: string, sessionId: string, token: string, correlation?: string) {
  if (!enabled()) throw ApiError.serviceUnavailable('Realtime speech is not enabled')
  const record = { token, studentId, sessionId }
  await authorize(record)
  return reserveTicket(record,correlation)
}

export async function issueGuidedRealtimeTicket(studentId:string,stepId:string,token:string,promptTicket:string,unit:GuidedUnit='hello',correlation?:unknown){
  if(!guidedRealtimeEnabled(unit)||!promptTicket)throw ApiError.serviceUnavailable('Guided realtime speech is not enabled')
  const record={token,studentId,sessionId:stepId,guidedPrompt:promptTicket,guidedUnit:unit}
  await authorize(record)
  return reserveTicket(record,correlation)
}
export async function issueReviewRealtimeTicket(studentId:string,stepId:string,token:string,promptTicket:string,locale:ReviewLocale,correlation?:unknown){
 if(!reviewRealtimeEnabled()||!promptTicket)throw ApiError.serviceUnavailable('Review realtime speech is not enabled')
 const record={token,studentId,sessionId:stepId,reviewPrompt:promptTicket,reviewLocale:locale}
 await authorize(record)
 return reserveTicket(record,correlation)
}
async function reserveTicket(record:TicketScope,correlation?:unknown){
  if(distributedHandoffsEnabled()){
    const ticket=await issueHandoff('realtime-ticket',record.studentId,{...record,expires:Date.now()+TICKET_TTL,timingId:acceptedVoiceTimingId(correlation)},TICKET_TTL,256)
    if(!ticket)throw ApiError.rateLimited()
    return {ticket}
  }
  const studentId=record.studentId
  const now = Date.now()
  for (const [key, t] of tickets) if (t.expires <= now || t.studentId === studentId) tickets.delete(key)
  if (tickets.size >= 256 || activeStudents.size >= MAX_CONNECTIONS || activeStudents.has(studentId)) throw ApiError.rateLimited()
  const ticket = randomBytes(24).toString('hex')
  tickets.set(ticket, { ...record, expires: now + TICKET_TTL, timingId: acceptedVoiceTimingId(correlation) })
  const expiry=setTimeout(()=>tickets.delete(ticket),TICKET_TTL);expiry.unref?.()
  return { ticket }
}

function send(peer: Peer, message: object) {
  if (peer.readyState === OPEN) peer.send(JSON.stringify(message))
}

function bindPeer(peer: Peer,connectUpstream:UpstreamFactory) {
  let state: 'ticket' | 'opening' | 'listening' | 'finishing' | 'saving' | 'closed' = 'ticket'
  let ticket: Ticket | undefined
  let upstream: Peer | undefined
  let ownsStudent = false
  let releaseGuided:(()=>void)|undefined
  let releaseProvider:(()=>void)|undefined
  let releaseSocket:(()=>void)|undefined
  const socketAbort=new AbortController()
  let bytes = 0
  const started = Date.now()
  let endedAt = 0
  let timer: ReturnType<typeof setTimeout>
  let upstreamSessionEnded = false
  let upstreamEndSent = false
  let finalHandled = false
  let finalizing = false
  let pendingFinal: ReturnType<typeof finalTranscript> = null
  let sessionAudioMs: number | undefined

  const armTimeout=(ms:number)=>{clearTimeout(timer);timer=setTimeout(()=>{
    logger.warn('Realtime STT stage timed out',{stage:state,sessionEnded:upstreamSessionEnded,finalReceived:!!pendingFinal})
    close(true)
  },ms)}
  // Browser cancellation is immediate. Normal completion only closes the
  // provider socket after the documented Sarvam session.end event.
  const close = (failure = false,upstreamComplete = false) => {
    if (state === 'closed') return
    state = 'closed'
    clearTimeout(timer)
    if (ownsStudent && ticket) activeStudents.delete(ticket.studentId)
    socketAbort.abort();releaseProvider?.();releaseProvider=undefined;releaseSocket?.();releaseSocket=undefined
    releaseGuided?.();releaseGuided=undefined
    if (upstream) {
      if (upstream.readyState === OPEN) {
        if(!upstreamComplete&&!upstreamSessionEnded&&!upstreamEndSent){
          send(upstream, { event: 'end' })
          upstreamEndSent=true
        }
        upstream.close(1000)
      } else upstream.terminate()
    }
    if (failure) send(peer, { type: 'unavailable' })
    if (peer.readyState === OPEN) peer.close(failure ? 1011 : 1000)
  }
  timer = setTimeout(() => close(true), 3_000)
  peer.on('close', () => close())
  peer.on('error', () => close())
  peer.on('message', (data, binary) => {
    if (state === 'closed') return
    if (state === 'ticket') {
      if (binary || data.length > 256) { close(true); return }
      let key: unknown
      try { key = JSON.parse(data.toString()).ticket } catch { close(true); return }
      if (typeof key !== 'string' || !/^[a-f0-9]{48}$/.test(key)) { close(true); return }
      state = 'opening'
      armTimeout(22_000)
      const claim=async()=>{
        if(distributedHandoffsEnabled())return (await takeHandoff<Ticket>('realtime-ticket',key))??undefined
        const selected=tickets.get(key);tickets.delete(key);return selected
      }
      void claim().then(async selected=>{
        if(socketAbort.signal.aborted)return
        ticket=selected
        if (!ticket || ticket.expires <= Date.now() || activeStudents.has(ticket.studentId) || activeStudents.size >= MAX_CONNECTIONS || !enabled()) { close(true); return }
        activeStudents.add(ticket.studentId)
        ownsStudent = true
        const claimed=ticket
        const authorized=await authorize(claimed)
        if (state !== 'opening') return
        if(authorized.guidedScope){
          const release=guidedSocketAdmission.acquire({id:claimed.studentId,schoolId:authorized.schoolId})
          if(!release){close(true);return}
          releaseGuided=release
        }
        if(distributedRuntimeEnabled()){
          if(!authorized.schoolId){close(true);return}
          const socketLease=await acquireRuntime('sarvam-socket',{active:MAX_CONNECTIONS,queued:0,waitMs:0,owner:{id:claimed.studentId,schoolId:authorized.schoolId},perSchool:MAX_CONNECTIONS},socketAbort.signal)
          if(socketAbort.signal.aborted){socketLease();return}releaseSocket=socketLease
          const providerLease=await providerRuntime('sarvam',socketAbort.signal)
          if(socketAbort.signal.aborted){providerLease();return}releaseProvider=providerLease
        }
        const multilingual=Boolean(authorized.guidedScope||('autoLanguage' in authorized&&authorized.autoLanguage))
        upstream = connectUpstream(sarvamRealtimeUrl(multilingual?'auto':env.sarvamSttLanguage.trim(), multilingual?'codemix':env.sarvamSttMode.trim()), {
          headers: { 'Api-Subscription-Key': env.sarvamApiKey }, maxPayload: 32_768, handshakeTimeout: 5_000,
        })
        const completeFinal=()=>{
          if(state!=='saving'||!upstreamSessionEnded||!pendingFinal||finalizing)return
          finalizing=true
          const final=pendingFinal
          // Re-authorize only after both provider terminal events are received.
          // This prevents a late final or provider close from writing partial state.
          armTimeout(15_000)
          void authorize(claimed).then(async authorizedFinal=>{
            if(state!=='saving')return
            let finalMessage:object
            if(authorizedFinal.guidedScope){
              const receipt=await guidedRecognitionReceipts.issue(authorizedFinal.guidedScope,final)
              if(!receipt){close(true);return}
              finalMessage={type:'final',recognitionReceipt:receipt}
            }else{
              const session=authorizedFinal.session
              if(!session){close(true);return}
              const autoLanguage='autoLanguage' in authorizedFinal&&authorizedFinal.autoLanguage===true
              const recognitionLanguage=canonicalDetectedLanguage(final.languageCode,autoLanguage,env.sarvamSttLanguage)
              const recognitionSet:Record<string,unknown>={
                'metadata.recognizedTranscript':final.transcript,
                'metadata.recognitionProvider':'sarvam',
                ...(autoLanguage?{'metadata.recognitionAutoLanguage':true}:{}),
                // Fixed-language lessons retain their configured locale.
                // Auto-language sessions preserve "unknown" rather than claiming English.
                ...(recognitionLanguage?{'metadata.recognitionLanguage':recognitionLanguage}:{})
              }
              const saved=await VoiceSession.updateOne({
                _id:session._id,studentId:claimed.studentId,status:'active',
                ...(autoLanguage?{'metadata.recognizedTranscript':{$exists:false}}:{})
              },{
                $set:recognitionSet,
                ...(!autoLanguage?{$unset:{'metadata.recognitionAutoLanguage':1}}:{}),
                ...(autoLanguage&&!recognitionLanguage?{$unset:{'metadata.recognitionLanguage':1}}:{})
              })
              if(state!=='saving')return
              if(!saved.matchedCount){close(true);return}
              finalMessage={type:'final',transcript:final.transcript,...(recognitionLanguage?{languageCode:recognitionLanguage}:{})}
            }
            if(state!=='saving')return
            logger.info('Sarvam realtime STT completed',{
              unit:claimed.reviewPrompt?'review':claimed.guidedUnit??'session',
              durationMs:Date.now()-started,finalizationMs:Date.now()-endedAt,
              audioMs:sessionAudioMs??bytes/32
            })
            recordVoiceTiming(claimed.timingId,'sarvamRealtime',{
              durationMs:Date.now()-started,finalizationMs:Date.now()-endedAt,
              success:true,audioMs:sessionAudioMs??bytes/32
            })
            send(peer,finalMessage)
            close(false,true)
          }).catch(error=>{
            logger.warn('Realtime STT finalization failed',{errorCategory:errorCategory(error),sessionEnded:upstreamSessionEnded})
            close(true)
          })
        }
        upstream.on('error',()=>{
          if(state==='closed')return
          if(upstreamSessionEnded&&(state==='finishing'||state==='saving'))return
          close(true)
        })
        upstream.on('close',()=>{
          if(state==='closed')return
          // Some Sarvam servers close immediately after session.end. Give a
          // final event and the authorization write a short bounded window.
          if(upstreamSessionEnded&&(state==='finishing'||state==='saving'))return
          close(true)
        })
        upstream.on('message',(raw,isBinary)=>{
          if(state==='closed')return
          if(isBinary){close(true);return}
          let event:{event?:unknown;text?:unknown;language?:unknown;audio_duration_s?:unknown}
          try{event=JSON.parse(raw.toString())}catch{close(true);return}
          if(!event||typeof event!=='object'){close(true);return}
          if(event.event==='error'){close(true);return}
          if(event.event==='session.begin'&&state==='opening'){
            send(upstream!,{event:'speech_start'})
            state='listening'
            send(peer,{type:'ready'})
          }else if(event.event==='transcript.partial'&&state==='listening'){
            // No learner transcript is logged or persisted until the final.
            if(!claimed.guidedPrompt&&typeof event.text==='string'&&!claimed.reviewPrompt&&event.text.length<=500)
              send(peer,{type:'partial',text:event.text})
          }else if(event.event==='transcript.final'&&state==='finishing'){
            if(finalHandled){close(true);return}
            pendingFinal=finalTranscript(event)
            if(!pendingFinal){close(true);return}
            finalHandled=true
            state='saving'
            armTimeout(10_000)
            // Saaras v4 manual mode has two distinct boundaries:
            // speech_end finalizes this utterance; end finishes the session.
            // Drain session.end only after asking the provider to end.
            if(!upstream||upstream.readyState!==OPEN){close(true);return}
            // Set the guard before send(): test peers may synchronously emit
            // session.end from send(), while real WebSocket peers are async.
            upstreamEndSent=true
            send(upstream,{event:'end'})
            completeFinal()
          }else if(event.event==='session.end'&&(state==='finishing'||state==='saving')){
            // Saaras v4 must first return transcript.final; Node then sends end
            // and only then accepts session.end. Any other order is incomplete.
            if(state!=='saving'||!upstreamEndSent||!pendingFinal){close(true);return}
            if(upstreamSessionEnded)return
            upstreamSessionEnded=true
            if(typeof event.audio_duration_s==='number'&&Number.isFinite(event.audio_duration_s)&&
               event.audio_duration_s>=0&&event.audio_duration_s<=10){
              sessionAudioMs=Math.round(event.audio_duration_s*1000)
            }
            armTimeout(10_000)
            completeFinal()
          }
        })
      }).catch(()=>close(true))
      return
    }
    if(state!=='listening'||!upstream||upstream.readyState!==OPEN){close(true);return}
    if(binary){
      if(!validPcmFrame(data.length,bytes)||upstream.bufferedAmount>64_000){close(true);return}
      bytes+=data.length
      send(upstream,{event:'audio_input',audio:data.toString('base64')})
    }else if(data.toString()==='finish'&&bytes>=MIN_PCM_BYTES){
      state='finishing'
      endedAt=Date.now()
      armTimeout(5_000)
      send(upstream,{event:'speech_end'})
    }else close(true)
  })
}
/** The ticket endpoint uses the existing authenticated per-student rate limits.
 * Browser socket upgrades also require an allowed origin and a single-use ticket.
 * Single Node process pilot only: keep the issuer and upgrade on the same instance. */
export function attachRealtimeStt(server: Server,connectUpstream:UpstreamFactory=(url,options)=>new WS(url,options)): () => void {
  if (!enabled()) return () => undefined
  const wss = new WS.WebSocketServer({ noServer: true, maxPayload: 8192, perMessageDeflate: false })
  const origins = buildCorsOptions({ clientUrl: env.clientUrl, extraClientUrls: process.env.CLIENT_URLS, isProd: env.isProd }).origin
  const onUpgrade = (req: IncomingMessage, socket: Duplex, head: Buffer) => {
    if (!['/api/voice/realtime', '/api/v1/voice/realtime'].includes(req.url || '') ||
        !req.headers.origin || !origins.includes(req.headers.origin) || wss.clients.size >= MAX_CONNECTIONS) {
      socket.destroy(); return
    }
    wss.handleUpgrade(req, socket, head, peer=>bindPeer(peer,connectUpstream))
  }
  server.on('upgrade', onUpgrade)
  return () => {
    server.off('upgrade', onUpgrade)
    for (const peer of wss.clients) peer.terminate()
    wss.close()
    tickets.clear()
    guidedRecognitionReceipts.clear()
  }
}
