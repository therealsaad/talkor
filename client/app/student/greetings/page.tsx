'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { apiClient } from '@/lib/api-client'
import { Classroom } from '@/features/lessons/grades/class-02/level-01/GreetingsPreview'
import { class2ReplayContinueHref } from '@/features/lessons/grades/class-02/class2-replay-navigation'

type Review = {watched:boolean;turn:{index:number;part:number}|null;attempt?:string}
export default function GreetingsReview(){
  const [review,setReview]=useState<Review>()
  const [failed,setFailed]=useState(false)
  const replay=typeof window!=='undefined'&&new URLSearchParams(window.location.search).get('mode')==='replay'
  const endpoint=replay?'/spoken-v2-student/replay/greetings/':'/spoken-v2-student/greetings/'
  useEffect(()=>{
    const controller=new AbortController()
    void apiClient<Review>(endpoint+'start',{method:'POST',signal:controller.signal})
      .then(setReview).catch(()=>{if(!controller.signal.aborted)setFailed(true)})
    return ()=>controller.abort()
  },[endpoint])
  if(failed)return <p role="alert">This practice is unavailable for your account.</p>
  if(!review)return <p role="status">Opening the classroom…</p>
  if(!review.turn)return replay?<main>
    <h1>Replay complete</h1>
    <p>Your original Class 2 progress and rewards are unchanged.</p>
    <Link href="/student/levels">Return to Learning Map</Link>
    {' · '}
    <Link href={class2ReplayContinueHref()}>Continue Learning</Link>
  </main>:<p>Practice saved. Pronunciation review pending.</p>
  return <Classroom student watched={review.watched} position={review.turn}
    replay={replay}
    finishFilm={async()=>{
      const result=await apiClient<Review>(endpoint+'finish',{
        method:'POST',body:JSON.stringify({attempt:review.attempt}),
      })
      if(!result.watched)throw Error('Incomplete video')
    }}/>
}
