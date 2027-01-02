/** Live, staff-only provider probe. Never creates pupils or writes progress.
 * Usage: TALKORA_CLINIC_API_ORIGIN=<https origin> TALKORA_CLINIC_STAFF_TOKEN=<temporary staff JWT>
 *        TALKORA_CLINIC_LIVE_APPROVED=true node backend/tools/class5-health-live-smoke.mjs <private folder containing en.wav, hi.wav, mr.wav>
 * Adult testers only; no actual health information or real pupil audio.
 * Record English "Nurse Kavya", Hindi "फिर से बोलो", Marathi "पुन्हा सांग",
 * PCM WAV 16-bit mono, <=12s. No raw audio, tokens or transcripts are printed.
 */
import {readFile} from 'node:fs/promises'
import {resolve} from 'node:path'
const token=process.env.TALKORA_CLINIC_STAFF_TOKEN
const rawOrigin=process.env.TALKORA_CLINIC_API_ORIGIN
const folder=process.argv[2]
const fail=message=>{throw Error(message)}
if(process.env.TALKORA_CLINIC_LIVE_APPROVED!=='true'||!token||!rawOrigin||!folder)fail('Explicit approval, temporary staff token, origin and private adult recordings are required')
const origin=new URL(rawOrigin)
if(origin.protocol!=='https:'||origin.username||origin.password||origin.pathname!=='/'||origin.search||origin.hash)fail('Use a verified HTTPS backend origin')
const api=origin.origin+'/api/spoken-v2-staff-voice/health-and-doctor'
async function post(path,body){
  const start=performance.now()
  const payload=body instanceof FormData?body:JSON.stringify(body)
  const response=await fetch(api+path,{method:'POST',headers:{Authorization:'Bearer '+token,...(body instanceof FormData?{}:{'Content-Type':'application/json'})},body:payload,signal:AbortSignal.timeout(45000),redirect:'error'})
  if(!response.ok)fail(path+' returned HTTP '+response.status)
  const json=await response.json()
  if(json.success!==true||!json.data)fail('Unexpected staff response')
  return {data:json.data,latencyMs:Math.round(performance.now()-start)}
}
function assertAzure(result){
  const audio=Buffer.from(result.audioBase64??'','base64')
  if(String(result.provider).toLowerCase()!=='azure'||audio.length<256||audio.length>2*1024*1024||!['audio/wav','audio/mpeg'].includes(result.contentType))fail('Live Azure audio missing')
  if(result.contentType==='audio/wav'&&(audio.toString('ascii',0,4)!=='RIFF'||audio.toString('ascii',8,12)!=='WAVE'))fail('Invalid WAV')
  if(result.contentType==='audio/mpeg'&&audio.toString('ascii',0,3)!=='ID3'&&!(audio[0]===255&&(audio[1]&224)===224))fail('Invalid MP3')
}
function wavDuration(bytes){
  if(bytes.length<44||bytes.length>4*1024*1024||bytes.toString('ascii',0,4)!=='RIFF'||bytes.toString('ascii',8,12)!=='WAVE')fail('Provide bounded PCM WAV')
  let rate=0, length=0
  for(let offset=12;offset+8<=bytes.length;){
    const id=bytes.toString('ascii',offset,offset+4),size=bytes.readUInt32LE(offset+4),start=offset+8
    if(start+size>bytes.length)fail('Malformed audio')
    if(id==='fmt '){if(size<16||bytes.readUInt16LE(start)!==1||bytes.readUInt16LE(start+2)!==1||bytes.readUInt16LE(start+14)!==16)fail('Use mono PCM 16-bit WAV');rate=bytes.readUInt32LE(start+8)}
    if(id==='data')length=size
    offset=start+size+(size%2)
  }
  const ms=Math.round(length/rate*1000)
  if(!Number.isFinite(ms)||ms<250||ms>12000)fail('Audio must be 0.25–12 seconds')
  return ms
}
const results=[]
const sessionId='spoken-v2-g05-l02-s01'
for(const locale of ['en','hi','mr']){
  const prompt=await post('/prompt',{sessionId,locale,mode:'learning'})
  assertAzure(prompt.data)
  if(prompt.data.stage!==0||!prompt.data.ticket)fail('Invalid prompt stage')
  const bytes=await readFile(resolve(folder,locale+'.wav'))
  const form=new FormData()
  form.append('audio',new Blob([bytes],{type:'audio/wav'}),locale+'.wav')
  for(const [key,value] of Object.entries({sessionId,locale,mode:'learning',durationMs:String(wavDuration(bytes)),ticket:prompt.data.ticket,intent:locale==='en'?'answer':'clarify'}))form.append(key,value)
  const turn=await post('/turn',form)
  assertAzure(turn.data)
  const expectedLanguage={en:'en-IN',hi:'hi-IN',mr:'mr-IN'}[locale]
  if(!turn.data.heard||!String(turn.data.transcript??'').trim()||turn.data.recognitionProvider!=='sarvam'||turn.data.recognitionLanguage!==expectedLanguage||turn.data.language!==expectedLanguage||turn.data.advance||turn.data.ackTicket||turn.data.verdict!==(locale==='en'?'practice-complete':'clarification'))fail('Live recognition/feedback did not meet '+locale+' acceptance')
  results.push({locale,promptMs:prompt.latencyMs,turnMs:turn.latencyMs,azureAudio:true,sarvamRecognition:true,studentWrites:false})
}
console.log(JSON.stringify({levelId:'spoken-v2-g05-l02',mode:'staff-only adult-recording smoke',results,physicalDeviceCertified:false,studentReleaseCertified:false},null,2))
