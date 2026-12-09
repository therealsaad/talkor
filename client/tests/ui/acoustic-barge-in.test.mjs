import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import vm from 'node:vm'
import ts from 'typescript'

const source=await readFile(new URL('../../lib/acoustic-barge-in.ts',import.meta.url),'utf8')
const js=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2020}}).outputText
function load(globals={}){const exports={};vm.runInNewContext(js,{exports,...globals});return exports}
const {createAcousticGate}=load()
test('calibrates residual echo and requires sustained speech-band energy; triggers once',()=>{
  const gate=createAcousticGate()
  for(let now=0;now<=600;now+=20) assert.equal(gate({now,rms:.02,speechFraction:.9,playing:true}),null)
  for(let now=620;now<800;now+=20) assert.equal(gate({now,rms:.08,speechFraction:.9,playing:true}),null)
  assert.equal(gate({now:800,rms:.08,speechFraction:.9,playing:true}),620)
  assert.equal(gate({now:820,rms:.09,speechFraction:.9,playing:true}),null)
})
test('noise spikes, non-speech-band sounds, paused playback and suspended sampling cannot trigger',()=>{
  const gate=createAcousticGate()
  for(let now=0;now<=500;now+=20) assert.equal(gate({now,rms:.02,speechFraction:.9,playing:true}),null)
  for(let now=520;now<=1000;now+=20) assert.equal(gate({now,rms:.1,speechFraction:.1,playing:true}),null)
  for(let now=1020;now<=1100;now+=20) assert.equal(gate({now,rms:.1,speechFraction:.9,playing:true}),null)
  assert.equal(gate({now:1120,rms:.001,speechFraction:.9,playing:true}),null)
  for(let now=1140;now<=1400;now+=20) assert.equal(gate({now,rms:.1,speechFraction:.9,playing:false}),null)
  assert.equal(gate({now:2000,rms:.1,speechFraction:.9,playing:true}),null)
  assert.equal(gate({now:4000,rms:.1,speechFraction:.9,playing:true}),null)
})
async function fixture({aec=true, pending=false}={}){
  let now=0, timer, deadline, stopped=0, closed=0, ready=0, unavailable=0, triggers=[], current=true, playing=true, resolveMic
  const track={readyState:'live',muted:false,getSettings:()=>({echoCancellation:aec}),stop(){stopped++},
    addEventListener(){},removeEventListener(){}}
  const media={getTracks:()=>[track],getAudioTracks:()=>[track]}
  const request=new Promise(resolve=>{resolveMic=()=>resolve(media)})
  const events=new Map(),winEvents=new Map()
  class AudioContext {
    state='running';sampleRate=16000
    async resume(){} async close(){closed++}
    createMediaStreamSource(){return {connect(){},disconnect(){}}}
    createAnalyser(){return {fftSize:1024,frequencyBinCount:512,
      getFloatTimeDomainData(a){a.fill(now<600?.01:.08)},
      getFloatFrequencyData(a){a.fill(-100);a[40]=-20}}}
  }
  const doc={visibilityState:'visible',addEventListener(n,f){events.set(n,f)},removeEventListener(n){events.delete(n)}}
  const win={isSecureContext:true,AudioContext,setInterval(f){timer=f;return 1},clearInterval(){timer=undefined},
    setTimeout(f){deadline=f;return 2},clearTimeout(){deadline=undefined},
    addEventListener(n,f){winEvents.set(n,f)},removeEventListener(n){winEvents.delete(n)}}
  const mod=load({window:win,document:doc,performance:{now:()=>now},Float32Array,
    navigator:{mediaDevices:{getUserMedia:async constraints=>{
      assert.equal(constraints.audio.echoCancellation.exact,true)
      assert.equal(constraints.video,false)
      return request
    }}}})
  const monitor=mod.startAcousticMonitor({isCurrent:()=>current,isPlaying:()=>playing,
    onReady:()=>ready++,onUnavailable:()=>unavailable++,onTrigger:t=>triggers.push(t)})
  const flush=async()=>{for(let i=0;i<8;i++)await Promise.resolve()}
  if(!pending){resolveMic();await flush()}
  return {monitor,resolveMic,flush, tick:t=>{now=t;timer?.()},hide:()=>{doc.visibilityState='hidden';events.get('visibilitychange')?.()},
    stopPlaying:()=>{playing=false},invalidate:()=>{current=false},expire:()=>deadline?.(),
    stats:()=>({stopped,closed,ready,unavailable,triggers,active:!!timer})}
}
test('actual monitor stops microphone before delivering one acoustic trigger',async()=>{
  const f=await fixture()
  assert.equal(f.stats().ready,1)
  for(let i=0;i<=900;i+=20) f.tick(i)
  const s=f.stats()
  assert.equal(s.stopped,1);assert.equal(s.closed,1);assert.equal(s.active,false)
  assert.deepEqual(s.triggers,[600])
  f.monitor.stop();assert.equal(f.stats().stopped,1)
})
test('unconfirmed echo cancellation fails closed',async()=>{
  const f=await fixture({aec:false})
  assert.equal(f.stats().ready,0);assert.equal(f.stats().unavailable,1)
  assert.equal(f.stats().stopped,1);assert.equal(f.stats().active,false)
})
test('late permission resolution after cancellation immediately releases the track',async()=>{
  const f=await fixture({pending:true})
  f.monitor.stop();f.resolveMic();await f.flush()
  assert.equal(f.stats().ready,0);assert.equal(f.stats().stopped,1);assert.equal(f.stats().active,false)
})
test('hidden page, playback stop, expiry and changed turn release the microphone',async()=>{
  for(const stop of [f=>f.hide(),f=>{f.stopPlaying();f.tick(20)},f=>f.expire(),f=>{f.invalidate();f.tick(20)}]){
    const f=await fixture();stop(f)
    assert.equal(f.stats().stopped,1);assert.equal(f.stats().active,false);assert.equal(f.stats().triggers.length,0)
  }
})
test('wiring requires explicit opt-in and nonfinal support, never sends detector audio or advances lessons',async()=>{
  const engine=await readFile(new URL('../../components/lessons/lesson-experience.tsx',import.meta.url),'utf8')
  const hook=await readFile(new URL('../../hooks/use-acoustic-barge-in.ts',import.meta.url),'utf8')
  const world=await readFile(new URL('../../features/lessons/grades/class-02/level-01/Class2StudentWorld.tsx',import.meta.url),'utf8')
  assert.match(engine,/NEXT_PUBLIC_TALKORA_ACOUSTIC_BARGE_IN_ENABLED === 'true'/)
  assert.match(engine,/eligible: class2InterruptEnabled && julie.isSpeaking/)
  assert.match(engine,/canInterruptTeacher\(interruptionScope\) && !startingMic.current/)
  assert.match(engine,/try \{ interruptTeacherAndListen\(\) \}/)
  assert.match(hook,/const \[consent, setConsent\] = useState\(false\)/)
  assert.match(hook,/token === getStoredToken\(\)/)
  assert.match(hook,/AUTH_INVALIDATED_EVENT/)
  assert.match(world,/aria-pressed=\{props.acousticBargeIn.enabled\}/)
  assert.match(world,/Microphone on: listening for interruptions locally/)
  assert.doesNotMatch(source,/fetch\(|WebSocket|MediaRecorder|localStorage|submitAttempt|acknowledge/)
})
