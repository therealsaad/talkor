'use client'

import { useEffect, useState } from 'react'
import { apiClient } from '@/lib/api-client'
import { StudentFilm } from '@/features/lessons/grades/class-02/level-01/GreetingsPreview'
import { HomeLesson, homeMovie } from '@/features/lessons/grades/class-02/level-02/HomePreview'

type State = { watched: boolean; attempt: string; cursor: number; sessionId: string | null }

export default function MyHome() {
  const [state, setState] = useState<State>()
  const [failed, setFailed] = useState(false)
  const replay=typeof window!=='undefined'&&new URLSearchParams(window.location.search).get('mode')==='replay'
  const endpoint=replay?'/spoken-v2-student/replay/home/':'/spoken-v2-student/home/'
  useEffect(() => {
    const controller = new AbortController()
    void apiClient<State>(endpoint+'start',{method:'POST',signal:controller.signal})
      .then(result=>{if(!controller.signal.aborted)setState(result)})
      .catch(()=>{if(!controller.signal.aborted)setFailed(true)})
    return ()=>controller.abort()
  }, [endpoint])
  if (failed) return <p role="alert">Could not open My Home. Check your connection and lesson access. <button onClick={()=>location.reload()}>Retry</button></p>
  if (!state) return <p role="status">Opening My Home...</p>
  if (!state.watched) return <StudentFilm source={homeMovie} duration={80} mapHref="/student/levels" finish={async()=>{
    const result = await apiClient<State>(endpoint+'finish',{
      method:'POST',body:JSON.stringify({attempt:state.attempt}),
    })
    if (!result.watched) throw Error('Incomplete introduction')
    setState(result)
  }}/>
  if (!state.sessionId) return <p role="status">Practice saved. Pronunciation review pending.</p>
  return <HomeLesson student cursor={state.cursor} replay={replay}/>
}
