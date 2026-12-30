'use client'

import { useEffect, useState } from 'react'
import { apiClient } from '@/lib/api-client'
import { StudentFilm } from '@/features/lessons/grades/class-02/level-01/GreetingsPreview'
import { Storybook } from '@/features/lessons/grades/class-06/level-01/LevelExperience'
import intro from '../../../../backend/src/curriculum/spoken-v2/retelling-intro.json'

type State = {teachingOnly:boolean; watched:boolean; cursor:number; attempt:string; sessionId:string|null; failedAttempts:number; skippedSessionIds:string[]}
const endpoint='/spoken-v2-student/retelling/'

export default function StoryRetelling() {
  const [state,setState]=useState<State>()
  const [failed,setFailed]=useState(false)
  useEffect(()=>{
    const controller=new AbortController()
    void apiClient<State>(endpoint+'start',{method:'POST',signal:controller.signal})
      .then(result=>{if(!controller.signal.aborted)setState(result)})
      .catch(()=>{if(!controller.signal.aborted)setFailed(true)})
    return ()=>controller.abort()
  },[])
  if(failed)return <p role="alert">This lesson is unavailable. Check your connection and class access.</p>
  if(!state)return <p role="status">Opening Story Retelling…</p>
  if(!state.watched && !state.teachingOnly){
    if(!intro.accepted || !intro.durationSeconds)return <p>Introduction pending.</p>
    return <StudentFilm source={intro.source} duration={intro.durationSeconds} finish={async()=>{
      const next=await apiClient<State>(endpoint+'finish',{method:'POST',body:JSON.stringify({attempt:state.attempt})})
      if(!next.watched)throw Error('Introduction incomplete')
      setState(next)
    }}/>
  }
  if(!state.sessionId)return <p>Speaking practice saved.</p>
  return <Storybook teachingOnly={state.teachingOnly} studentCursor={state.cursor} intro={null}/>
}
