'use client'
import { useEffect, useState } from 'react'
import Image from 'next/image'
import {JulieFaceRig} from '@/components/student/lesson/julie-face-rig'
import type { StoryVoicePhase } from './use-story-voice'
import styles from './julie-garden-actor.module.css'

// The garden uses a separate choreography layer; other lessons keep their actor.
const poses = {
 idle: { still: 'welcome', clip: 'idle', gesture: 'welcome' },
 loading: { still: 'thinking', clip: 'thinking', gesture: 'think' },
 speaking: { still: 'speaking', clip: 'speaking', gesture: 'teach' },
 listening: { still: 'listening', clip: 'listening', gesture: 'listen' },
 thinking: { still: 'thinking', clip: 'thinking', gesture: 'think' },
 feedback: { still: 'encouraging', clip: 'encouraging', gesture: 'encourage' },
 retry: { still: 'retry', clip: 'encouraging', gesture: 'retry' },
 error: { still: 'resting', clip: 'idle', gesture: 'rest' },
} as const satisfies Record<StoryVoicePhase, { still: string; clip: string; gesture: string }>

const pointingPose={still:'pointing',clip:'pointing',gesture:'point'} as const
const celebratingPose={still:'celebrating',clip:'celebrating',gesture:'celebrate'} as const
const greetingPose={still:'greeting',clip:'idle',gesture:'welcome'} as const
const selectPose=(phase:StoryVoicePhase,pointing:boolean,teachingGesture?:string,coloursChoreography=false,campusChoreography=false)=>
 (coloursChoreography||campusChoreography)&&phase==='feedback'?celebratingPose:
 (coloursChoreography||campusChoreography)&&phase==='speaking'&&(teachingGesture==='welcome'||teachingGesture==='greeting')?greetingPose:
 phase==='speaking'&&teachingGesture==='welcome'?poses.idle:
 phase==='speaking'&&teachingGesture==='pointing'?pointingPose:
 pointing&&phase==='idle'?pointingPose:poses[phase]

function PoseLayer({phase, motion, pointing,teachingGesture,faceRig,fullBody,coloursChoreography,campusChoreography}: {phase: StoryVoicePhase; motion: boolean; pointing:boolean;teachingGesture?:string;faceRig?:boolean;fullBody?:boolean;coloursChoreography?:boolean;campusChoreography?:boolean}) {
 const pose = selectPose(phase,pointing,teachingGesture,coloursChoreography,campusChoreography)
 const [playing, setPlaying] = useState(false)
 const [failed, setFailed] = useState(false)
 const [rigVisible,setRigVisible]=useState(false)
 const rigAllowed=faceRig&&motion&&phase==='speaking'&&pose.still==='speaking'
 const showRig=rigAllowed&&rigVisible
 const showVideo = motion && playing && !failed&&!showRig
 return <div className={styles.pose} data-gesture={pose.gesture} data-motion={motion?'on':'off'} data-video={showVideo?'playing':'still'}>
  <Image src={'/miss-julie/'+pose.still+'.webp'} alt="Miss Julie" width={560} height={700} sizes="(max-width: 700px) 45vw, 31vw" unoptimized className={styles.still} style={{opacity:showVideo||showRig?0:1}}/>
  {rigAllowed&&<div className={styles.rig} style={{opacity:showRig?1:0}}><JulieFaceRig speaking={phase==='speaking'} onVisibleChange={setRigVisible}/></div>}
  {motion&&!fullBody&&!failed&&!showRig&&<video src={'/miss-julie-animations/transparent/'+pose.clip+'.webm'} className={styles.clip} muted autoPlay loop playsInline preload="metadata" disablePictureInPicture aria-hidden="true" tabIndex={-1} onPlaying={()=>setPlaying(true)} onWaiting={()=>setPlaying(false)} onStalled={()=>setPlaying(false)} onPause={()=>setPlaying(false)} onError={()=>{setFailed(true);setPlaying(false)}} style={{opacity:showVideo?1:0}}/>}
 </div>
}

export function JulieGardenActor({phase,pointing=false,teachingGesture,faceRig=false,fullBody=false,coloursChoreography=false,campusChoreography=false,activeColour}:{phase:StoryVoicePhase;pointing?:boolean;teachingGesture?:string;faceRig?:boolean;coloursChoreography?:boolean;campusChoreography?:boolean;fullBody?:boolean;activeColour?:string}){
 const [motion,setMotion]=useState(false)
 useEffect(()=>{
  const preference=window.matchMedia('(prefers-reduced-motion: reduce)')
  const sync=()=>setMotion(!preference.matches&&!document.hidden)
  sync()
  preference.addEventListener('change',sync)
  document.addEventListener('visibilitychange',sync)
  return ()=>{preference.removeEventListener('change',sync);document.removeEventListener('visibilitychange',sync)}
 },[])
 const pose=selectPose(phase,pointing,teachingGesture,coloursChoreography,campusChoreography)
 const safeColour=coloursChoreography&&activeColour&&/^#[0-9a-f]{3,6}$/i.test(activeColour)?activeColour:undefined
 return <div className={styles.actor} data-julie-theme={campusChoreography?'campus':coloursChoreography?'colours':undefined} data-julie-phase={phase} data-julie-gesture={pose.gesture} data-julie-motion={motion?'on':'off'} style={safeColour?{'--active-colour':safeColour} as React.CSSProperties:undefined}>
  <PoseLayer key={phase+':'+pose.gesture+':'+(motion?'motion':'still')} phase={phase} motion={motion} pointing={pointing} teachingGesture={teachingGesture} faceRig={faceRig} fullBody={fullBody} coloursChoreography={coloursChoreography} campusChoreography={campusChoreography}/>
  {coloursChoreography&&motion&&safeColour&&(phase==='speaking'||pointing)&&<span className={styles.activeColourHalo} aria-hidden="true"/>}
  {coloursChoreography&&motion&&(phase==='feedback'||(phase==='speaking'&&teachingGesture==='pointing'))&&<div className={styles.colourRibbon} aria-hidden="true">{[0,1,2,3,4,5].map(i=><i key={i}/>)}</div>}
  {phase==='feedback'&&motion&&<div className={styles.encouragement} aria-hidden="true"><i>✦</i><i>✧</i><i>✦</i></div>}
 </div>
}
