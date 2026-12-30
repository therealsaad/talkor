'use client'

import { useEffect, useState } from 'react'
import { apiClient } from '@/lib/api-client'
import { StudentFilm } from '@/features/lessons/grades/class-02/level-01/GreetingsPreview'
import { OpinionLesson } from '@/features/lessons/grades/class-04/level-01/LevelExperience'
import { Class4Garden,GardenButton } from '@/features/lessons/grades/class-04/Class4Garden'
import intro from '../../../../backend/src/curriculum/spoken-v2/likes-intro.json'

type State = {watched:boolean; cursor:number; attempt:string; sessionId:string|null; failedAttempts:number; skippedSessionIds:string[]}
const endpoint='/spoken-v2-student/likes/'

export default function LikesAndDislikes() {
  const [state,setState]=useState<State>()
  const [failed,setFailed]=useState(false)
  const [garden,setGarden]=useState(false)
  useEffect(()=>{
    const controller=new AbortController()
    void apiClient<State>(endpoint+'start',{method:'POST',signal:controller.signal})
      .then(result=>{if(!controller.signal.aborted)setState(result)})
      .catch(()=>{if(!controller.signal.aborted)setFailed(true)})
    return ()=>controller.abort()
  },[])
  if(failed)return <p role="alert">This lesson is unavailable. Check your connection and class access.</p>
  if(!state)return <p role="status">Opening Likes and Dislikes…</p>
  if(garden)return <Class4Garden student onReturn={()=>setGarden(false)}/>
  if(!state.watched){
    if(!intro.accepted || !intro.durationSeconds)return <p>Introduction pending.</p>
    return <>
      <StudentFilm source={intro.source} duration={intro.durationSeconds} finish={async()=>{
        const next=await apiClient<State>(endpoint+'finish',{method:'POST',body:JSON.stringify({attempt:state.attempt})})
        if(!next.watched)throw Error('Introduction incomplete')
        setState(next)
      }}/>
      <GardenButton floating open={()=>setGarden(true)}/>
    </>
  }
  if(!state.sessionId)return <p>Speaking practice saved.</p>
  const skipWord=async(sessionId:string)=>{
    const next=await apiClient<State>(endpoint+'skip',{method:'POST',body:JSON.stringify({sessionId})})
    setState(next)
    return next
  }
  return <OpinionLesson student cursor={state.cursor} failedAttempts={state.failedAttempts}
    onSkip={skipWord} onOpenGarden={()=>setGarden(true)}/>
}
