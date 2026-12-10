import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { HELLO_NARRATION_TEMPO } from '../curriculum/spoken-v2/hello-narration'
import { hasExpectedAudioHeader } from './voice-audio-format'
const run=promisify(execFile)
export async function checkNarrationFfmpeg(){
 try{await run('ffmpeg',['-version'],{timeout:10000,windowsHide:true})}
 catch{throw Error('FFmpeg must be installed and available on PATH before generating slower Priya WAVs')}
}
/** Offline pitch-preserving tempo processing, not a change to the shared TTS service. */
export async function slowHelloNarrationWav(source:Buffer):Promise<Buffer>{
 if(source.length>2*1024*1024||!hasExpectedAudioHeader(source,'audio/wav'))throw Error('Invalid source Priya WAV')
 const dir=await fs.mkdtemp(path.join(os.tmpdir(),'talkora-hello-'))
 try{
  const input=path.join(dir,'original.wav'),output=path.join(dir,'slower.wav')
  await fs.writeFile(input,source,{flag:'wx'})
  await run('ffmpeg',['-nostdin','-hide_banner','-loglevel','error','-n','-i',input,'-vn','-af','atempo='+HELLO_NARRATION_TEMPO,'-c:a','pcm_s16le',output],{timeout:60000,windowsHide:true})
  const bytes=await fs.readFile(output)
  if(bytes.length>2*1024*1024||!hasExpectedAudioHeader(bytes,'audio/wav'))throw Error('Invalid processed Priya WAV')
  return bytes
 }finally{await fs.rm(dir,{recursive:true,force:true})}
}
