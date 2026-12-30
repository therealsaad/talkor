'use client'

import Link from 'next/link'
import { useEffect, useState } from 'react'
import { ArrowLeft, BookOpen, BusFront, Check, CloudSun, Heart, HeartPulse, Lock, PartyPopper, Play, RotateCcw, School, Sprout, Store } from 'lucide-react'
import { apiClient } from '@/lib/api-client'
import { spokenGradePlan } from '../../spoken-curriculum-registry'
import s from './town.module.css'

const stations = spokenGradePlan(4)!.levels
const icons = [Heart,Store,BusFront,CloudSun,School,HeartPulse,PartyPopper,BookOpen]
const routes = ['/student/likes-and-dislikes','/student/market-and-money']
type Access = {eligible:boolean; complete?:boolean}

export function GardenButton({open,floating=false}:{open:()=>void;floating?:boolean}){
  return <button type="button" className={floating?s.introOpen:s.open} onClick={open}><Sprout size={20}/>My Garden</button>
}

export function Class4Garden({student,division,onReturn}:{student:boolean;division?:string;onReturn?:()=>void}){
  const [access,setAccess]=useState<Access[]>()
  const [error,setError]=useState(false)
  const [retry,setRetry]=useState(0)
  useEffect(()=>{
    if(!student)return
    const controller=new AbortController()
    const load=(name:string)=>apiClient<Access>('/spoken-v2-student/'+name,{signal:controller.signal})
    void Promise.all([load('likes'),load('market')]).then(data=>{
      if(!controller.signal.aborted)setAccess(data)
    }).catch(()=>{if(!controller.signal.aborted)setError(true)})
    return ()=>controller.abort()
  },[student,retry])
  return <main className={s.town}>
    <header className={s.bar}>
      {onReturn?<button type="button" onClick={onReturn}><ArrowLeft size={18}/>Back to lesson</button>:
        <Link href={student?'/student/levels':'/school/curriculum-map?curriculum=spoken-v2'}><ArrowLeft size={18}/>{student?'All levels':'Curriculum'}</Link>}
      <strong>Class 4{!student?' / Staff preview':''}</strong>
    </header>
    <div className={s.banner}><span>Market Town</span><h1><Sprout/>My Garden</h1></div>
    {student&&!access ? <div className={s.notice} role="status">{error?<button onClick={()=>{setError(false);setRetry(n=>n+1)}}>Try loading My Garden again</button>:'Opening My Garden...'}</div> :
    <div className={s.park}>
      <svg className={s.road} viewBox="0 0 1000 500" preserveAspectRatio="none" aria-hidden="true">
        <path id="town-road" d="M125 125 H875 C1010 125 1010 375 875 375 H125"/>
        <use href="#town-road"/><use href="#town-road"/>
      </svg>
      <svg className={s.lane} viewBox="0 0 400 800" preserveAspectRatio="none" aria-hidden="true">
        <path id="market-lane" d="M100 100 H300 C420 100 420 300 300 300 H100 C-20 300 -20 500 100 500 H300 C420 500 420 700 300 700 H100"/>
        <use href="#market-lane"/><use href="#market-lane"/>
      </svg>
      <ol className={s.stations}>
        {stations.map((level,i)=>{
          const Icon=icons[i]
          const previousComplete=access?.[0]?.complete===true
          const active=i<routes.length && (!student ||
            (i===0 ? access?.[0]?.eligible===true : previousComplete && access?.[i]?.eligible===true))
          const done=active && student && access?.[i]?.complete===true
          const content=<>
            <span className={s.sign}><b>{i+1}</b><Icon size={32} strokeWidth={2.3}/>{done?<Check/>:active?<Play/>:<Lock/>}</span>
            <strong>{level.title.en}</strong>
            <span className={s.action}>{done?<><RotateCcw size={14}/>Review</>:active?student?'Continue':'Preview':'Locked'}</span>
          </>
          return <li key={level.id} className={done?s.done:active?s.current:s.locked}>
            {!active?<button disabled>{content}</button>:student?
              // Re-enter even the current page through its server checkpoint.
              <a href={routes[i]}>{content}</a>:
              <a href={'/school/spoken-v2/story/'+level.id+(division?'?division='+division:'')}>{content}</a>}
          </li>
        })}
      </ol>
    </div>}
  </main>
}
