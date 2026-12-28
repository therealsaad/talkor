'use client'
import {useEffect,useState} from 'react'
import Link from 'next/link'
import {useAuth} from '@/components/auth/auth-provider'
import {useLanguage} from '@/components/i18n/language-provider'
import {apiClient} from '@/lib/api-client'
import {Class1AdventurePlayer} from '../../../Class1AdventurePlayer'
import type {GuidedClassroomState} from '../../../use-story-voice'
import {coloursPresentation} from './ColoursPreview'
import plan from './colours-draft.json'
const copy={
 en:{loading:'Checking your Rainbow Workshop…',locked:'This lesson is not available yet. Ask your teacher.',back:'Back to My Journey',retry:'Check again'},
 hi:{loading:'रंगों की कार्यशाला जाँच रहे हैं…',locked:'यह पाठ अभी उपलब्ध नहीं है। अपने शिक्षक से पूछो।',back:'मेरे सफर पर वापस',retry:'फिर जाँचें'},
 mr:{loading:'रंगांची कार्यशाळा तपासत आहोत…',locked:'हा धडा अजून उपलब्ध नाही. तुमच्या शिक्षकांना विचारा.',back:'माझ्या प्रवासाकडे परत',retry:'पुन्हा तपासा'}
} as const
/** No local completion or unlock. The same player and server-authorized cursor
 * are used; this page renders nothing interactive until the grant succeeds. */
export function StudentColours({autoStart=false,runMode='learning'}:{autoStart?:boolean;runMode?:'learning'|'replay'}){
 const {status,role,student}=useAuth()
 const {locale}=useLanguage()
 const t=copy[locale]
 const [state,setState]=useState<'checking'|'locked'|'ready'>('checking')
 const [initialGuidedState,setInitialGuidedState]=useState<GuidedClassroomState|undefined>(undefined)
 const [attempt,setAttempt]=useState(0)
 const eligible=status==='authenticated'&&role==='STUDENT'&&student?.grade===1
 useEffect(()=>{
  if(!eligible){setState('locked');setInitialGuidedState(undefined);return}
  const abort=new AbortController()
  setState('checking')
  const query=runMode==='replay'?'?mode=replay':''
  void apiClient<{available:boolean;guidedState?:GuidedClassroomState}>('/spoken-v2-student/colours/availability'+query,{signal:abort.signal}).then(r=>{
   if(!abort.signal.aborted){
    const ready=r.available&&r.guidedState?.revision==='v1-colours-guided-draft'
    setInitialGuidedState(ready?r.guidedState:undefined)
    setState(ready?'ready':'locked')
   }
  }).catch(()=>{if(!abort.signal.aborted){setInitialGuidedState(undefined);setState('locked')}})
  return ()=>abort.abort()
 },[eligible,student,attempt,runMode])
 if(eligible&&state==='ready')return <Class1AdventurePlayer key={plan.levelId+':'+runMode} plan={plan} presentation={coloursPresentation} initialGuidedState={initialGuidedState} autoStart={autoStart} runMode={runMode}/>
 return <main lang={locale} style={{padding:'2rem',display:'grid',gap:'1rem'}}><p role="status">{state==='checking'&&eligible?t.loading:t.locked}</p><Link href="/student/levels">{t.back}</Link>{eligible&&state==='locked'&&<button type="button" onClick={()=>setAttempt(i=>i+1)}>{t.retry}</button>}</main>
}
