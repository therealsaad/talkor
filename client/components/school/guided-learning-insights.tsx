'use client'
import {useEffect,useState} from 'react'
import {useAuth} from '@/components/auth/auth-provider'
import {apiClient,ApiError} from '@/lib/api-client'

type Skill={skill:string;label:string;acknowledged:number;planned:number}
type Unit={levelId:string;title:string;revision:string;speakingAcknowledged:number;speakingPlanned:number;skills:Skill[];
 participants?:number;started?:number;completed?:number;sessionsAcknowledged?:number;totalSessions?:number;suggestedPractice?:string;concepts?:{concept:string;acknowledged:number;planned:number}[]}
type Report={scope:'student'|'cohort';units:Unit[];disclaimer:string;rosterSample?:number;truncated?:boolean}
export function GuidedLearningInsights({studentId,division}:{studentId?:string;division?:'A'|'B'|'C'|'D'}){
 const {status,role,token}=useAuth()
 const [state,setState]=useState<{token:string;endpoint:string;report:Report|null;error?:string}|null>(null)
 const endpoint=studentId?'/analytics/guided-learning/students/'+encodeURIComponent(studentId):'/analytics/guided-learning/overview'+(division?'?division='+division:'')
 const allowed=status==='authenticated'&&(role==='SCHOOL_ADMIN'||role==='TEACHER')&&!!token
 useEffect(()=>{
  if(!allowed||!token)return
  const abort=new AbortController()
  void apiClient<Report>(endpoint,{signal:abort.signal}).then(report=>{if(!abort.signal.aborted)setState({token,endpoint,report})}).catch(error=>{
   if(!abort.signal.aborted)setState({token,endpoint,report:null,error:error instanceof ApiError&&error.status===404?undefined:'Guided speaking evidence is unavailable. Refresh to try again.'})
  })
  return ()=>abort.abort()
 },[allowed,token,endpoint])
 if(!allowed||state?.token!==token||state?.endpoint!==endpoint)return null
 if(!state.report)return state.error?<p role="status">{state.error}</p>:null
 const report=state.report
 return <section aria-label="Guided speaking evidence" style={{background:'#fff',border:'1px solid #e5e8ef',borderRadius:14,padding:20,margin:'20px 0',color:'#1e293b'}}>
  <h3 style={{margin:'0 0 6px'}}>Guided speaking evidence</h3>
  <p style={{fontSize:13,color:'#64748b',marginTop:0}}>{studentId?'Lifetime accepted playback evidence for approved lessons.':'Class 1 · current authorized roster · lifetime evidence'} {report.truncated?'Only the first 200 scoped students are included.':''}</p>
  {report.units.length===0?<p>No current consented and school-approved guided lesson evidence is available.</p>:<div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(min(100%, 260px),1fr))',gap:16}}>
   {report.units.map(unit=><article key={unit.levelId} style={{background:'#f8fafc',borderRadius:10,padding:16}}>
    <h4 style={{margin:'0 0 8px'}}>{unit.title}</h4>
    <strong style={{fontSize:24}}>{unit.speakingAcknowledged}/{unit.speakingPlanned}</strong><span style={{fontSize:13}}> speaking steps acknowledged</span>
    <p style={{fontSize:13}}>{report.scope==='cohort'?unit.participants+' consented · '+unit.started+' started · '+unit.completed+' completed':unit.sessionsAcknowledged+'/'+unit.totalSessions+' sessions acknowledged'}</p>
    {unit.skills.map(skill=><div key={skill.skill} style={{margin:'10px 0'}}>
      <div style={{display:'flex',justifyContent:'space-between',gap:8,fontSize:13}}><span>{skill.label}</span><strong>{skill.acknowledged}/{skill.planned}</strong></div>
      <progress aria-label={skill.label+' acknowledged speaking steps'} max={skill.planned||1} value={skill.acknowledged} style={{width:'100%',height:8,accentColor:'#6951b8'}}/>
    </div>)}
    {unit.suggestedPractice&&<p style={{fontSize:13}}><strong>Suggested practice:</strong> {unit.suggestedPractice}</p>}
    {!!unit.concepts?.length&&<details><summary>Vocabulary and concept evidence</summary><ul>{unit.concepts.map(c=><li key={c.concept}>{c.concept}: {c.acknowledged}/{c.planned}</li>)}</ul></details>}
   </article>)}
  </div>}
  <p style={{fontSize:12,color:'#64748b',marginBottom:0}}>{report.disclaimer}</p>
 </section>
}
