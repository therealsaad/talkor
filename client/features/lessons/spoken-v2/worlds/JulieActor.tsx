'use client'
import { useEffect,useState } from 'react'
import Image from 'next/image'
import { talkoraAssets } from '@/config/talkora-assets'
import type { StoryVoicePhase } from '../runtime/use-story-voice'
import styles from './hello-and-me.module.css'
const poseFor=(phase:StoryVoicePhase)=>phase==='speaking'?'speaking':phase==='listening'?'listening':phase==='thinking'||phase==='loading'?'thinking':phase==='feedback'?'encouraging':phase==='retry'?'encouraging':'idle'
/** Use the existing character identity, never a generated substitute. */
export function JulieActor({phase}:{phase:StoryVoicePhase}){
 const pose=poseFor(phase)
 const [motion,setMotion]=useState(false)
 const [failed,setFailed]=useState<string|null>(null)
 const [ready,setReady]=useState<string|null>(null)
 useEffect(()=>{
  const query=window.matchMedia('(prefers-reduced-motion: reduce)')
  const sync=()=>setMotion(!query.matches&&!document.hidden)
  sync();query.addEventListener('change',sync);document.addEventListener('visibilitychange',sync)
  return ()=>{query.removeEventListener('change',sync);document.removeEventListener('visibilitychange',sync)}
 },[])
 return <div className={styles.actor} data-phase={phase}>
  <Image src={talkoraAssets.julie[pose]} width={280} height={350} alt="Miss Julie" className={styles.julieImage} style={{opacity:motion&&ready===pose&&failed!==pose?0:1}}/>
  {motion&&failed!==pose&&<video key={pose} src={'/miss-julie-animations/transparent/'+pose+'.webm'} muted autoPlay loop playsInline aria-hidden="true" onCanPlay={()=>setReady(pose)} onPlaying={()=>setReady(pose)} onError={()=>{setFailed(pose);setReady(null)}} style={{opacity:ready===pose?1:0}} className={styles.actorVideo}/>}
 </div>
}
