'use client'

import { useEffect, useState } from 'react'
import { apiClient } from '@/lib/api-client'
import { Classroom } from '@/features/lessons/grades/class-02/level-01/GreetingsPreview'

type Review = {watched:boolean;turn:{index:number;part:number}|null}
const endpoint='/spoken-v2-student/greetings/'
export default function GreetingsReview(){
  const [review,setReview]=useState<Review>()
  const [failed,setFailed]=useState(false)
  useEffect(()=>{
    const controller=new AbortController()
    void apiClient<Review>(endpoint+'start',{method:'POST',signal:controller.signal})
      .then(setReview).catch(()=>{if(!controller.signal.aborted)setFailed(true)})
    return ()=>controller.abort()
  },[])
  if(failed)return <p role="alert">This practice is unavailable for your account.</p>
  if(!review)return <p role="status">Opening the classroom…</p>
  if(!review.turn)return <p>Practice saved. Pronunciation review pending.</p>
  return <Classroom student watched={review.watched} position={review.turn}
    finishFilm={async()=>{
      const result=await apiClient<Review>(endpoint+'finish',{method:'POST'})
      if(!result.watched)throw Error('Incomplete video')
    }}/>
}
