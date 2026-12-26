'use client'
import {useEffect,useState,useRef} from 'react'
import {useAuth} from '@/components/auth/auth-provider'
import {apiClient,ApiError} from '@/lib/api-client'

type Skill={skill:string;label:string;acknowledged:number;planned:number}
type RevisionSummary={recordedItems:number;dueCount:number;reviewedItems:number;participants?:number;nextDueAt?:string|null;recommendation?:string}
type Unit={levelId:string;title:string;revision:string;speakingAcknowledged:number;speakingPlanned:number;skills:Skill[];
 revisionSummary?:RevisionSummary;participants?:number;started?:number;completed?:number;sessionsAcknowledged?:number;totalSessions?:number;suggestedPractice?:string;concepts?:{concept:string;acknowledged:number;planned:number}[]}
type Report={dashboardEnabled?:boolean;scope:'student'|'cohort';units:Unit[];disclaimer:string;rosterSample?:number;truncated?:boolean}
export function GuidedLearningInsights({studentId,division}:{studentId?:string;division?:'A'|'B'|'C'|'D'}){
 const {status,role,token}=useAuth()
 const [state,setState]=useState<{token:string;endpoint:string;report:Report|null;error?:string}|null>(null)
 const [refresh,setRefresh]=useState(0)
 const [pendingKey,setPendingKey]=useState<string|null>(null)
 const endpoint=studentId?'/analytics/guided-learning/students/'+encodeURIComponent(studentId):'/analytics/guided-learning/overview'+(division?'?division='+division:'')
 const viewKey=token+':'+endpoint
 const pending=pendingKey===viewKey
 const allowed=status==='authenticated'&&(role==='SCHOOL_ADMIN'||role==='TEACHER')&&!!token
 useEffect(()=>{
  if(!allowed||!token||pending)return
  const abort=new AbortController()
  setState(null)
  void apiClient<Report>(endpoint,{signal:abort.signal}).then(report=>{if(!abort.signal.aborted)setState({token,endpoint,report})}).catch(error=>{
   if(!abort.signal.aborted)setState({token,endpoint,report:null,error:error instanceof ApiError&&error.status===404?undefined:'Guided speaking evidence is unavailable. Refresh to try again.'})
  })
  return ()=>abort.abort()
 },[allowed,token,endpoint,refresh,pending])
 useEffect(()=>{
  if(!allowed||!state?.report?.dashboardEnabled)return
  const refreshVisible=()=>{if(document.visibilityState==='visible'&&!pending)setRefresh(n=>n+1)}
  window.addEventListener('focus',refreshVisible)
  document.addEventListener('visibilitychange',refreshVisible)
  const timer=window.setInterval(refreshVisible,30000)
  return ()=>{window.clearInterval(timer);window.removeEventListener('focus',refreshVisible);document.removeEventListener('visibilitychange',refreshVisible)}
 },[allowed,pending,state?.report?.dashboardEnabled])
 if(!allowed)return null
 if(state?.token!==token||state?.endpoint!==endpoint)return <p role="status">Loading guided evidence…</p>
 if(!state.report)return state.error?<p role="status">{state.error}</p>:null
 const report=state.report
 return <section aria-label="Guided speaking evidence" style={{background:'#fff',border:'1px solid #e5e8ef',borderRadius:14,padding:20,margin:'20px 0',color:'#1e293b'}}>
  <div style={{display:'flex',justifyContent:'space-between',alignItems:'center',gap:12}}><h3 style={{margin:'0 0 6px'}}>Guided speaking evidence</h3><button type="button" disabled={pending} onClick={()=>setRefresh(n=>n+1)}>Refresh evidence</button></div>
  <p style={{fontSize:13,color:'#64748b',marginTop:0}}>{studentId?'Lifetime accepted playback evidence for approved lessons.':'Class 1 · current authorized roster · lifetime evidence'} {report.scope==='cohort'?' · '+report.rosterSample+' active students in scope.':''} {report.truncated?'Only the first 200 scoped students are included.':''}</p>
  {pending?<p role="status">Updating consent; evidence hidden.</p>:report.units.length===0?<p>No current consented and school-approved guided lesson evidence is available.</p>:<div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(min(100%, 260px),1fr))',gap:16}}>
   {report.units.map(unit=><article key={unit.levelId} style={{background:'#f8fafc',borderRadius:10,padding:16}}>
    <h4 style={{margin:'0 0 8px'}}>{unit.title}</h4>
    <strong style={{fontSize:24}}>{unit.speakingAcknowledged}/{unit.speakingPlanned}</strong><span style={{fontSize:13}}> speaking steps acknowledged</span>
    <p style={{fontSize:13}}>{report.scope==='cohort'?unit.participants+' consented · '+unit.started+' started · '+unit.completed+' completed':unit.sessionsAcknowledged+'/'+unit.totalSessions+' sessions acknowledged'}</p>
        {report.scope==='cohort'&&unit.totalSessions!==undefined&&<p style={{fontSize:13}}>{unit.sessionsAcknowledged}/{unit.totalSessions} consented session completions</p>}
    {unit.revisionSummary&&<div style={{borderTop:'1px solid #dfe5ed',paddingTop:10,marginTop:10}}>
      <strong>Spaced revision</strong>
      {unit.revisionSummary.participants===0?<p>No separately approved revision memory evidence.</p>:<><p style={{fontSize:13}}>{unit.revisionSummary.dueCount} due · {unit.revisionSummary.recordedItems} recorded prompts · {unit.revisionSummary.reviewedItems} reviewed at least once{unit.revisionSummary.participants!==undefined?' · '+unit.revisionSummary.participants+' memory-approved learners':''}</p>
      {unit.revisionSummary.nextDueAt&&<p style={{fontSize:13}}>Next scheduled review: {new Date(unit.revisionSummary.nextDueAt).toLocaleDateString()}</p>}
      <p style={{fontSize:13}}>{unit.revisionSummary.recommendation||(unit.revisionSummary.dueCount?'Schedule a short revision activity; do not use this count as a difficulty score.':'No recorded prompts currently due.')}</p></>}
    </div>}
    {unit.skills.map(skill=><div key={skill.skill} style={{margin:'10px 0'}}>
      <div style={{display:'flex',justifyContent:'space-between',gap:8,fontSize:13}}><span>{skill.label}</span><strong>{skill.acknowledged}/{skill.planned}</strong></div>
      <progress aria-label={skill.label+' acknowledged speaking steps'} max={skill.planned||1} value={skill.acknowledged} style={{width:'100%',height:8,accentColor:'#6951b8'}}/>
    </div>)}
    {unit.suggestedPractice&&<p style={{fontSize:13}}><strong>Suggested practice:</strong> {unit.suggestedPractice}</p>}
    {!!unit.concepts?.length&&<details><summary>Vocabulary and concept evidence</summary><ul>{unit.concepts.map(c=><li key={c.concept}>{c.concept}: {c.acknowledged}/{c.planned}</li>)}</ul></details>}
   </article>)}
  </div>}
  <p style={{fontSize:12,color:'#64748b',marginBottom:0}}>{report.disclaimer}</p>
  {report.dashboardEnabled&&role==='SCHOOL_ADMIN'&&studentId&&<GuidedConsentControls key={studentId+':'+token} studentId={studentId} onChanged={()=>setRefresh(n=>n+1)} onPending={value=>setPendingKey(value?viewKey:null)}/>}

 </section>
}

type ConsentUnit={unit:'hello'|'colours';title:string;voice:boolean;reporting:boolean;memory:boolean;expiresAt:string|null;reportingRevoked:boolean}
function GuidedConsentControls({studentId,onChanged,onPending}:{studentId:string;onChanged:()=>void;onPending:(value:boolean)=>void}){
 const [units,setUnits]=useState<ConsentUnit[]>([])
 const [busy,setBusy]=useState(false)
 const [error,setError]=useState('')
 const active=useRef(true)
 const endpoint='/analytics/guided-learning/consents/'+encodeURIComponent(studentId)
 useEffect(()=>{
  active.current=true
  const abort=new AbortController()
  void apiClient<{units:ConsentUnit[]}>(endpoint,{signal:abort.signal}).then(r=>{if(!abort.signal.aborted)setUnits(r.units)}).catch(()=>{if(!abort.signal.aborted)setError('Consent status unavailable.')})
  return ()=>{active.current=false;abort.abort()}
 },[endpoint])
 async function revoke(unit:ConsentUnit,kind:'reporting'|'memory'){
  if(busy||!window.confirm('Withdraw '+kind+' consent for '+unit.title+'? Lesson progress and voice consent will remain unchanged.'))return
  setBusy(true);onPending(true);setError('')
  try{
   const result=await apiClient<{units:ConsentUnit[]}>(endpoint+'/revoke',{method:'POST',body:JSON.stringify({unit:unit.unit,kind})})
   if(active.current)setUnits(result.units)
  }catch{if(active.current)setError('Withdrawal could not be verified. Refresh the status before trying again.')}
  finally{if(active.current){setBusy(false);onPending(false);onChanged()}}
 }
 return <div style={{borderTop:'1px solid #e5e8ef',marginTop:16,paddingTop:14}}>
  <h4>School consent controls</h4>
  <p style={{fontSize:13}}>Withdraw reporting or revision-memory permission separately. New approvals require independently verified consent recorded by the authorized release operator.</p>
  {error&&<p role="alert">{error}</p>}
  {units.map(unit=><div key={unit.unit} style={{padding:'10px 0',borderBottom:'1px solid #eee'}}><strong>{unit.title}</strong>
   <p style={{fontSize:13}}>Voice: {unit.voice?'approved':'not approved'} · Reporting: {unit.reporting?'approved':unit.reportingRevoked?'withdrawn':'not approved'} · Revision memory: {unit.memory?'approved':'not approved'}</p>
   {unit.expiresAt&&<p style={{fontSize:13}}>Voice consent expires {new Date(unit.expiresAt).toLocaleDateString()}</p>}
   <div style={{display:'flex',gap:8,flexWrap:'wrap'}}>
    <button type="button" disabled={busy||!unit.voice||unit.reportingRevoked} onClick={()=>void revoke(unit,'reporting')}>Withdraw reporting</button>
    <button type="button" disabled={busy||!unit.memory} onClick={()=>void revoke(unit,'memory')}>Withdraw revision memory</button>
   </div>
  </div>)}
 </div>
}
