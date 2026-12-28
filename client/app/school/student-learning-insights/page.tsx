'use client'

import { useEffect, useState, type FormEvent } from 'react'
import { BrainCircuit, RefreshCw, Users, Activity, Target, Clock3 } from 'lucide-react'
import { SchoolShell } from '@/components/school/school-shell'
import { GuidedLearningInsights } from '@/components/school/guided-learning-insights'
import { TeacherAnnouncementPanel } from '@/components/school/teacher-announcement-panel'
import { ApplicationState, MetricCard, PageHeader, SectionCard } from '@/components/educator-ui'
import { teacherEvaluationService } from '@/services/teacher-evaluation-service'
import styles from './insights.module.css'

function periodFrom(period:string) {
  const days=period==='30'?30:period==='7'?7:0
  return days?new Date(Date.now()-days*864e5).toISOString():undefined
}

export default function LearningInsightsPage(){
  const [overview,setOverview]=useState<any>(null)
  const [interventions,setInterventions]=useState<any[]>([])
  const [selected,setSelected]=useState<any>(null)
  const [guidedDivision,setGuidedDivision]=useState<''|'A'|'B'|'C'|'D'>('')
  const [grade,setGrade]=useState('')
  const [className,setClassName]=useState('')
  const [period,setPeriod]=useState('')
  const [loading,setLoading]=useState(true)
  const [error,setError]=useState('')
  const [creating,setCreating]=useState(false)
  const [exporting,setExporting]=useState(false)
  const [reload,setReload]=useState(0)

  useEffect(()=>{
    let active=true;setLoading(true)
    const from=periodFrom(period)
    Promise.all([teacherEvaluationService.learningOverview({grade:grade?Number(grade):undefined,className:className||undefined,from}),teacherEvaluationService.interventions({page:1,limit:25})])
      .then(([summary,items])=>{if(!active)return;setOverview(summary);setInterventions(items.rows||[])})
      .catch((reason)=>{if(active)setError(reason instanceof Error?reason.message:'Learning insights could not be loaded.')})
      .finally(()=>{if(active)setLoading(false)})
    return()=>{active=false}
  },[grade,className,period,reload])

  async function openStudent(id:string){try{setSelected(await teacherEvaluationService.studentInsight(id,{from:periodFrom(period)}));setError('')}catch(reason){setError(reason instanceof Error?reason.message:'Student insights could not be loaded.')}}
  async function exportCsv(kind:'classroom'|'student'){
    setExporting(true)
    const from=periodFrom(period)
    try{
      if(kind==='student'&&selected)await teacherEvaluationService.exportStudentLearning(selected.student.id,{from})
      else await teacherEvaluationService.exportClassroomLearning({grade:grade?Number(grade):undefined,className:className||undefined,from})
      setError('')
    }catch(reason){setError(reason instanceof Error?reason.message:'CSV export failed.')}
    finally{setExporting(false)}
  }
  async function updateIntervention(id:string,status:string){
    try{
      await teacherEvaluationService.updateIntervention(id,{status})
      setInterventions((items)=>items.map((item)=>item._id===id?{...item,status}:item))
      setError('')
    }catch(reason){setError(reason instanceof Error?reason.message:'Intervention could not be updated.')}
  }
  async function createIntervention(event:FormEvent<HTMLFormElement>){
    event.preventDefault();const form=new FormData(event.currentTarget)
    if(!selected){setError('Open an authorized student before creating an intervention.');return}
    try{
      await teacherEvaluationService.createIntervention({studentId:selected.student.id,grade:selected.student.grade,className:selected.student.className||undefined,concern:String(form.get('concern')),recommendedPractice:String(form.get('recommendedPractice')),reviewAt:new Date(String(form.get('reviewAt'))).toISOString(),status:String(form.get('status')),notes:String(form.get('notes')||'')||undefined})
      setCreating(false);setReload((value)=>value+1);setError('')
    }catch(reason){setError(reason instanceof Error?reason.message:'Intervention could not be created.')}
  }

  const summary=overview?.summary
  const classes=[...new Set((overview?.students||[]).map((student:any)=>student.className).filter(Boolean))] as string[]
  const grades=[...new Set((overview?.students||[]).map((student:any)=>student.grade))].sort((a:any,b:any)=>a-b) as number[]

  return(
    <SchoolShell title="Student Learning Insights" subtitle="Evidence-based progress, difficulties and authorized interventions." workspaceClassName="insights-workspace">
      <main className={styles.root}>
        <PageHeader title="Learning insights" description="Only your authorized classroom and recorded learning evidence" icon={BrainCircuit}
          actions={<div className={styles.toolbar}><button className={styles.secondary} type="button" disabled={exporting} onClick={()=>void exportCsv('classroom')}>{exporting?'Exporting…':'Export classroom CSV'}</button><button className={styles.secondary} type="button" onClick={()=>setReload((value)=>value+1)}><RefreshCw size={16}/> Refresh</button></div>}/>
        {error?<ApplicationState kind="error" title="Unable to complete the request" description={error}/>:null}
        <section className={styles.metrics}>
          <MetricCard label="Students" value={summary?.students??null} loading={loading} icon={Users}/>
          <MetricCard label="Recorded learners" value={summary?.recordedLearners??null} loading={loading} icon={Activity}/>
          <MetricCard label="Recorded accuracy" value={summary?.averageAccuracy==null?null:`${summary.averageAccuracy}%`} loading={loading} icon={Target}/>
          <MetricCard label="Learning time" value={summary?.learningTimeMinutes==null?null:`${summary.learningTimeMinutes} min`} loading={loading} icon={Clock3}/>
          <MetricCard label="Completed curriculum levels" value={summary?.completedLevels??null} loading={loading} icon={Activity}/>
          <MetricCard label="Assignment submission rate" value={summary?.assignmentSubmissionRate==null?null:`${summary.assignmentSubmissionRate}%`} loading={loading} icon={Target}/>
          <MetricCard label="Normalized assessment average" value={summary?.assessmentPerformance==null?null:`${summary.assessmentPerformance}%`} loading={loading} icon={Target}/>
        </section>
        <SectionCard title="Spoken-English classroom report" description="Current Class 1 signed practice evidence; separate from the date filters for generic activities.">
          <select aria-label="Guided classroom division" value={guidedDivision} onChange={event=>setGuidedDivision(event.target.value as typeof guidedDivision)}><option value="">All assigned divisions</option>{(['A','B','C','D'] as const).map(d=><option key={d} value={d}>Division {d}</option>)}</select>
          <GuidedLearningInsights division={guidedDivision||undefined}/>
        </SectionCard>
        <SectionCard title="Authorized classroom evidence" description="Filters apply to actual persisted activity records">
          {overview?.evidenceDefinitions?<p>{overview.evidenceDefinitions.specializedAttempts}</p>:null}
          <div className={styles.toolbar}>
            <select aria-label="Grade filter" value={grade} onChange={(event)=>setGrade(event.target.value)}><option value="">All grades</option>{grades.map((item)=><option key={item} value={item}>{item===0?'KG':`Grade ${item}`}</option>)}</select>
            <select aria-label="Classroom filter" value={className} onChange={(event)=>setClassName(event.target.value)}><option value="">All classrooms</option>{classes.map((item)=><option key={item} value={item}>{item}</option>)}</select>
            <select aria-label="Period" value={period} onChange={(event)=>setPeriod(event.target.value)}><option value="">All recorded dates</option><option value="7">Last 7 days</option><option value="30">Last 30 days</option></select>
          </div>
          <div className={styles.grid}>
            <div className={styles.card}><b>Students</b><div className={styles.list}>{loading?<div className={styles.empty}>Loading…</div>:overview?.students?.length?(overview.students.map((student:any)=><button className={styles.student} type="button" key={student.id} onClick={()=>void openStudent(student.id)}><b>{student.name}</b><br/><small>{student.grade===0?'KG':`Grade ${student.grade}`} · {student.className||'No section'} · {student.recordedActivity?'Recorded activity':'No activity evidence'}</small></button>)):<div className={styles.empty}>No authorized student records.</div>}</div></div>
            <div className={styles.card}>
              {selected?<div className={styles.detail}>
                <h3 style={{margin:0}}>{selected.student.name}</h3>
                <small>{selected.student.grade===0?'KG':`Grade ${selected.student.grade}`} · {selected.student.className||'No section'}</small>
                <button className={styles.secondary} type="button" disabled={exporting} onClick={()=>void exportCsv('student')}>{exporting?'Exporting…':'Export student CSV'}</button>
                <div className={styles.chips}><span className={styles.chip}>Recorded activities: {selected.recordedActivities}</span><span className={styles.chip}>Average accuracy: {selected.averageAccuracy==null?'Insufficient evidence':`${selected.averageAccuracy}%`}</span></div>
                {selected.student.grade===1&&<GuidedLearningInsights key={selected.student.id} studentId={selected.student.id}/>}
                <b>Recent attempts</b>
                {selected.recentAttempts?.length?<div className={styles.tableWrap}><table className={styles.table}><thead><tr><th>Submitted</th><th>Score</th><th>Correct</th></tr></thead><tbody>{selected.recentAttempts.map((attempt:any)=><tr key={attempt.id}><td>{new Date(attempt.submittedAt).toLocaleString()}</td><td>{attempt.score}</td><td>{attempt.correct?'Yes':'No'}</td></tr>)}</tbody></table></div>:<div className={styles.empty}>No recorded attempts.</div>}
                <b>Curriculum completion</b>
                {selected.curriculumProgress?.levels?.length?<div className={styles.tableWrap}><table className={styles.table}><thead><tr><th>Level</th><th>Status</th><th>Accuracy</th></tr></thead><tbody>{selected.curriculumProgress.levels.map((level:any,index:number)=><tr key={String(level.levelId||index)}><td>{level.title||`Level ${index+1}`}</td><td>{level.status}</td><td>{typeof level.accuracy==='number'?`${level.accuracy}%`:'Insufficient evidence'}</td></tr>)}</tbody></table></div>:<p>Insufficient generic curriculum progress evidence.</p>}
                <b>Assignments & assessments</b>
                {selected.assignments?.length||selected.assessments?.length?<div className={styles.tableWrap}><table className={styles.table}><thead><tr><th>Work</th><th>Status</th><th>Score</th><th>Feedback</th></tr></thead><tbody>{selected.assignments.map((item:any)=><tr key={item.id}><td>{item.title}</td><td>{item.status}</td><td>{item.score==null?'Not marked':item.score}</td><td>{item.feedback||'—'}</td></tr>)}{selected.assessments.map((item:any)=><tr key={item.id}><td>{item.title}</td><td>{item.status}</td><td>{item.score==null?'Not marked':item.maximumMarks>0?`${item.score}/${item.maximumMarks} (${Math.round(item.score/item.maximumMarks*100)}%)`:'Insufficient evidence'}</td><td>{item.feedback||'—'}</td></tr>)}</tbody></table></div>:<p>No evaluation records for this student.</p>}
                <b>Recorded difficulties</b>
                {selected.mistakes?.length?<div className={styles.chips}>{selected.mistakes.map((mistake:any)=><span className={styles.chip} key={`${mistake.skill}-${mistake.lastOccurredAt}`}>{mistake.skill}: {mistake.occurrences}</span>)}</div>:<p>No unresolved mistake records.</p>}
                <b>Recommendations</b>
                {selected.recommendations?.length?<ul>{selected.recommendations.map((item:string)=><li key={item}>{item}</li>)}</ul>:<p>No evidence-based revision recommendation is available.</p>}
                <button className={styles.primary} type="button" onClick={()=>setCreating(true)}>Create intervention</button>
              </div>:<div className={styles.empty}>Select a student to view authorized evidence.</div>}
            </div>
          </div>
        </SectionCard>

        <SectionCard title="Weekly learning trend" description="Generic ActivityAttempt evidence only; no fabricated values when records are absent">
          {overview?.trends?.weekly?.length?<div className={styles.tableWrap}><table className={styles.table}><thead><tr><th>Week starting (UTC)</th><th>Recorded attempts</th><th>Average score</th></tr></thead><tbody>{overview.trends.weekly.map((item:any)=><tr key={item.period}><td>{item.period}</td><td>{item.attempts}</td><td>{item.averageScore==null?'Insufficient evidence':`${item.averageScore}%`}</td></tr>)}</tbody></table></div>:<div className={styles.empty}>Insufficient generic activity evidence for weekly trends.</div>}
        </SectionCard>

        <SectionCard title="Monthly learning trend" description="Generic ActivityAttempt evidence only">
          {overview?.trends?.monthly?.length?<div className={styles.tableWrap}><table className={styles.table}><thead><tr><th>Month (UTC)</th><th>Recorded attempts</th><th>Average score</th></tr></thead><tbody>{overview.trends.monthly.map((item:any)=><tr key={item.period}><td>{item.period}</td><td>{item.attempts}</td><td>{item.averageScore==null?'Insufficient evidence':`${item.averageScore}%`}</td></tr>)}</tbody></table></div>:<div className={styles.empty}>Insufficient generic activity evidence for monthly trends.</div>}
        </SectionCard>

        <SectionCard title="Classroom comparisons" description="Comparison metrics use only evidence available in each classroom">
          {overview?.classrooms?.length?<div className={styles.tableWrap}><table className={styles.table}><thead><tr><th>Grade / classroom</th><th>Students</th><th>Recorded activities</th><th>Activity average</th><th>Completed levels</th><th>Normalized assessment</th><th>Assignment submission</th></tr></thead><tbody>{overview.classrooms.map((item:any)=><tr key={`${item.grade}-${item.className}`}><td>{item.grade===0?'KG':`Grade ${item.grade}`} · {item.className}</td><td>{item.students}</td><td>{item.recordedActivities}</td><td>{item.averageAccuracy==null?'Insufficient evidence':`${item.averageAccuracy}%`}</td><td>{item.completedLevels}</td><td>{item.assessmentPerformance==null?'Insufficient evidence':`${item.assessmentPerformance}%`}</td><td>{item.assignmentSubmissionRate==null?'Insufficient evidence':`${item.assignmentSubmissionRate}%`}</td></tr>)}</tbody></table></div>:<div className={styles.empty}>No authorized classroom comparison data.</div>}
        </SectionCard>

        <SectionCard title="Common learning difficulties" description="Unresolved recorded MistakeRecord evidence across authorized students">
          {overview?.commonDifficulties?.length?<div className={styles.chips}>{overview.commonDifficulties.map((item:any)=><span className={styles.chip} key={item.skill}>{item.skill} · {item.students} students · {item.occurrences} records</span>)}</div>:<div className={styles.empty}>No unresolved difficulty records are available.</div>}
        </SectionCard>

        {creating&&selected?<SectionCard title="Create academic intervention" description="The intervention is advisory and shared with authorized school monitoring">
          <form className={styles.form} onSubmit={createIntervention}>
            <label className={styles.wide}>Concern<textarea name="concern" required minLength={3} maxLength={500}/></label>
            <label className={styles.wide}>Recommended practice<textarea name="recommendedPractice" required minLength={3} maxLength={1000}/></label>
            <label>Review date<input name="reviewAt" type="datetime-local" required/></label>
            <label>Status<select name="status" defaultValue="open"><option value="open">Open</option><option value="monitoring">Monitoring</option><option value="completed">Completed</option><option value="cancelled">Cancelled</option></select></label>
            <label className={styles.wide}>Teacher notes<textarea name="notes" maxLength={5000}/></label>
            <div className={styles.wide}><button className={styles.primary} type="submit">Save intervention</button> <button className={styles.secondary} type="button" onClick={()=>setCreating(false)}>Cancel</button></div>
          </form>
        </SectionCard>:null}

        <SectionCard title="Academic interventions" description="Authorized teacher-created and existing intervention records">
          {interventions.length?<div className={styles.tableWrap}><table className={styles.table}><thead><tr><th>Concern</th><th>Practice</th><th>Review</th><th>Status</th></tr></thead><tbody>{interventions.map((item:any)=><tr key={item._id}><td>{item.concern}</td><td>{item.recommendedPractice}</td><td>{new Date(item.reviewAt).toLocaleDateString()}</td><td>{item.canManage?<select aria-label={`Update status for ${item.concern}`} value={item.status} onChange={(event)=>void updateIntervention(item._id,event.target.value)}><option value="open">Open</option><option value="monitoring">Monitoring</option><option value="completed">Completed</option><option value="cancelled">Cancelled</option></select>:item.status}</td></tr>)}</tbody></table></div>:<div className={styles.empty}>No intervention records in this scope.</div>}
        </SectionCard>
        <TeacherAnnouncementPanel />
      </main>
    </SchoolShell>
  )
}
