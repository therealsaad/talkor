'use client'

import { useEffect, useState } from 'react'
import { apiClient } from '@/lib/api-client'
import { StudentFilm } from '@/features/lessons/grades/class-02/level-01/GreetingsPreview'
import { ToysLesson } from '@/features/lessons/grades/class-02/level-03/ToysPreview'
import intro from '../../../../backend/src/curriculum/spoken-v2/toys-intro.json'

type State = { watched: boolean; attempt: string; cursor: number; sessionId: string | null }
type Eligibility = { eligible: boolean; complete?: boolean }

export default function ToysAndPlay() {
  const [state, setState] = useState<State>()
  const [unavailable, setUnavailable] = useState(false)
  const [failed, setFailed] = useState(false)
  const replay=typeof window!=='undefined'&&new URLSearchParams(window.location.search).get('mode')==='replay'
  const endpoint=replay?'/spoken-v2-student/replay/toys/':'/spoken-v2-student/toys/'

  useEffect(() => {
    const controller = new AbortController()
    void apiClient<Eligibility>(endpoint.slice(0,-1),{signal:controller.signal})
      .then(async eligibility=>{
        if(controller.signal.aborted)return
        if(!eligibility.eligible){setUnavailable(true);return}
        const result=await apiClient<State>(endpoint+'start',{method:'POST',signal:controller.signal})
        if(!controller.signal.aborted)setState(result)
      })
      .catch(()=>{if(!controller.signal.aborted)setFailed(true)})
    return ()=>controller.abort()
  },[endpoint])

  if(unavailable)return <p role="status">Toys and Play is unavailable for this account.</p>
  if(failed)return <p role="alert">Could not open Toys and Play. Check your connection and lesson access. <button onClick={()=>location.reload()}>Retry</button></p>
  if(!state)return <p role="status">Opening Toys and Play...</p>
  if(!state.watched){
    if(!intro.accepted || !intro.durationSeconds)return <p role="status">Toys and Play introduction is pending.</p>
    return <StudentFilm source={intro.source} duration={intro.durationSeconds} mapHref="/student/levels" finish={async()=>{
      const result=await apiClient<State>(endpoint+'finish',{
        method:'POST',body:JSON.stringify({attempt:state.attempt}),
      })
      if(!result.watched)throw Error('Incomplete introduction')
      setState(result)
    }}/>
  }
  if(!state.sessionId)return <p role="status">Practice saved. Pronunciation review pending.</p>
  return <ToysLesson student cursor={state.cursor} replay={replay}/>
}
