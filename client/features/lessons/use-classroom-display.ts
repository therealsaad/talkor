'use client'
import { useEffect, useRef, useState } from 'react'
type Orientation = ScreenOrientation & {lock?:(orientation:'landscape'|'portrait')=>Promise<void>}
export function useClassroomDisplay(enabled:boolean){
 const root=useRef<HTMLElement>(null)
 const attempted=useRef(false)
 const orientationOwned=useRef(false)
 const [fullscreen,setFullscreen]=useState(false)
 const [failed,setFailed]=useState(false)
 const [orientationTarget,setOrientationTarget]=useState<'landscape'|'portrait'>('landscape')
 const [rotationHint,setRotationHint]=useState<string|null>(null)
 const unlock=()=>{
  if(orientationOwned.current){orientationOwned.current=false;try{screen.orientation?.unlock()}catch{}}
 }
 useEffect(()=>{
  if(!enabled)return
  const element=root.current
  const sync=()=>{const active=document.fullscreenElement===element;setFullscreen(active);if(!active)unlock()}
  document.addEventListener('fullscreenchange',sync)
  return ()=>{
   document.removeEventListener('fullscreenchange',sync)
   unlock()
   if(document.fullscreenElement===element&&element)void document.exitFullscreen().catch(()=>{})
  }
 },[enabled])
 const enter=async()=>{
  const element=root.current
  if(!enabled||!element)return
  setFailed(false)
  if(document.fullscreenElement===element)return
  try{
   if(!element.requestFullscreen)throw Error('unsupported')
   await element.requestFullscreen()
   if(!element.isConnected||document.fullscreenElement!==element)return
   if(window.matchMedia('(pointer: coarse)').matches){
    const orientation=screen.orientation as Orientation|undefined
    if(orientation?.lock){
     try{
      await orientation.lock('landscape')
      if(element.isConnected&&document.fullscreenElement===element)orientationOwned.current=true
      else orientation.unlock()
     }catch{/* Manual rotation remains available. */}
    }
   }
  }catch{setFailed(true)}
 }
 const toggle=async()=>{
  if(document.fullscreenElement===root.current&&root.current){unlock();try{await document.exitFullscreen()}catch{setFailed(true)}}
  else await enter()
 }
 const rotate=async()=>{
  const isCurrentlyLandscape=typeof window!=='undefined'&&window.innerWidth>=window.innerHeight
  const next:'landscape'|'portrait'=isCurrentlyLandscape?'portrait':'landscape'
  setOrientationTarget(next)
  setRotationHint(null)
  const orientation=typeof screen!=='undefined'?(screen.orientation as Orientation|undefined):undefined
  if(orientation?.lock){
   try{
    await orientation.lock(next)
    orientationOwned.current=true
    return
   }catch{
    /* Screen Orientation API often requires fullscreen/mobile; provide graceful guidance. */
   }
  }
  setRotationHint(next==='landscape'?'Rotate your device sideways for landscape view.':'Rotate your device upright for portrait view.')
 }
 const clearRotationHint=()=>setRotationHint(null)
 const enterOnStart=()=>{
  if(!enabled||attempted.current)return
  attempted.current=true
  if(window.matchMedia('(pointer: coarse)').matches)void enter()
 }
 return {root,fullscreen,failed,toggle,enterOnStart,rotate,orientationTarget,rotationHint,clearRotationHint}
}
