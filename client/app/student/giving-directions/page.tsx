'use client'
import { useEffect, useState } from 'react'
import Link from 'next/link'
import { apiClient } from '@/lib/api-client'
import { Town, type Checkpoint } from '@/features/lessons/grades/class-06/level-02/LevelExperience'

export default function GivingDirections() {
  const [saved,setSaved]=useState<Checkpoint>()
  const [failed,setFailed]=useState(false)
  useEffect(()=>{
    const controller=new AbortController()
    void apiClient<Checkpoint>('/spoken-v2-student/directions/start',{method:'POST',signal:controller.signal})
      .then(state=>{if(!controller.signal.aborted)setSaved(state)})
      .catch(()=>{if(!controller.signal.aborted)setFailed(true)})
    return ()=>controller.abort()
  },[])
  if(failed)return <main role="alert">Giving Directions is unavailable. Check your connection and finish Story Retelling practice first. <Link href="/student/levels">My Garden</Link></main>
  if(!saved)return <p role="status">Opening Giving Directions…</p>
  return <Town saved={saved}/>
}
