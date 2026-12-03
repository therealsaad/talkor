'use client'

import { useEffect, useState, type FormEvent } from 'react'
import { Plus, RefreshCw, ClipboardList, CalendarClock, CheckCircle2, AlertTriangle } from 'lucide-react'
import { SchoolShell } from '@/components/school/school-shell'
import { TeacherAnnouncementPanel } from '@/components/school/teacher-announcement-panel'
import { ApplicationState, MetricCard, PageHeader, SectionCard } from '@/components/educator-ui'
import { teacherEvaluationService, type AssessmentSummary } from '@/services/teacher-evaluation-service'
import styles from './assessments.module.css'

type Tab = 'all' | 'draft' | 'scheduled' | 'published' | 'completed' | 'archived'

function dateTimeLocal(value: string) {
  const date = new Date(value)
  return new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 16)
}

export default function AssessmentsPage() {
  const [tab,setTab]=useState<Tab>('all')
  const [rows,setRows]=useState<AssessmentSummary[]>([])
  const [overview,setOverview]=useState<Record<string,unknown>|null>(null)
  const [options,setOptions]=useState<{students:any[];grades:any[];classrooms:any[]}|null>(null)
  const [loading,setLoading]=useState(true)
  const [error,setError]=useState('')
  const [search,setSearch]=useState('')
  const [grade,setGrade]=useState('')
  const [className,setClassName]=useState('')
  const [sort,setSort]=useState<'soonest'|'newest'|'title'>('soonest')
  const [page,setPage]=useState(1)
  const [pagination,setPagination]=useState<{page:number;pages:number;total:number}|null>(null)
  const [creating,setCreating]=useState(false)
  const [editing,setEditing]=useState(false)
  const [exporting,setExporting]=useState(false)
  const [detail,setDetail]=useState<any>(null)
  const [questions,setQuestions]=useState<any[]>([])
  const [draftQuestions,setDraftQuestions]=useState<any[]>([])
  const [reload,setReload]=useState(0)

  useEffect(()=>{
    let active=true; setLoading(true)
    Promise.all([teacherEvaluationService.assessmentOverview(),teacherEvaluationService.assessmentOptions(),teacherEvaluationService.assessments({status:tab==='all'?undefined:tab,search:search||undefined,grade:grade?Number(grade):undefined,className:className||undefined,sort,page,limit:25})])
      .then(([summary,choices,list])=>{if(!active)return;setOverview(summary);setOptions(choices);setRows(list.rows);setPagination(list.pagination)})
      .catch((reason)=>{if(active)setError(reason instanceof Error?reason.message:'Assessments could not be loaded.')})
      .finally(()=>{if(active)setLoading(false)})
    return()=>{active=false}
  },[tab,search,grade,className,sort,page,reload])

  async function openDetail(id:string){try{const data=await teacherEvaluationService.assessmentDetail(id);setDetail(data);setDraftQuestions(data.questions||[]);setEditing(false);setError('')}catch(reason){setError(reason instanceof Error?reason.message:'Assessment could not be loaded.')}}

  function addQuestion(){setQuestions((items)=>[...items,{id:String(items.length+1),type:'mcq',prompt:'',options:['',''],correctAnswer:'',marks:1}])}
  async function create(event:FormEvent<HTMLFormElement>) {
    event.preventDefault(); const form=new FormData(event.currentTarget)
    const studentIds=form.getAll('studentIds').map(String)
    if(!studentIds.length){setError('Select at least one eligible student.');return}
    if(!questions.length){setError('Add at least one question.');return}
    try{
      await teacherEvaluationService.createAssessment({
        title:form.get('title'),topic:form.get('topic'),description:form.get('description'),instructions:form.get('instructions'),
        assessmentType:form.get('assessmentType'),grade:Number(form.get('grade')),className:String(form.get('className')|| '')||undefined,
        eligibleStudentIds:studentIds,scheduledAt:new Date(String(form.get('scheduledAt'))).toISOString(),durationMinutes:Number(form.get('durationMinutes')),
        maximumMarks:questions.reduce((sum,q)=>sum+Number(q.marks||0),0),questions,
      })
      setCreating(false);setQuestions([]);setReload((value)=>value+1);setError('')
    }catch(reason){setError(reason instanceof Error?reason.message:'Assessment could not be created.')}
  }
  async function transition(id:string,action:string,body:Record<string,unknown>={}){try{await teacherEvaluationService.transitionAssessment(id,action,body);setDetail(null);setReload((value)=>value+1);setError('')}catch(reason){setError(reason instanceof Error?reason.message:'Action could not be completed.')}}
  async function saveDraft(event:FormEvent<HTMLFormElement>){
    event.preventDefault();if(!detail?.id)return
    const form=new FormData(event.currentTarget)
    const maximumMarks=draftQuestions.reduce((sum,q)=>sum+Number(q.marks||0),0)
    try{
      await teacherEvaluationService.updateAssessment(detail.id,{
        title:form.get('title'),topic:form.get('topic'),description:form.get('description'),instructions:form.get('instructions'),
        assessmentType:form.get('assessmentType'),scheduledAt:new Date(String(form.get('scheduledAt'))).toISOString(),
        durationMinutes:Number(form.get('durationMinutes')),maximumMarks,questions:draftQuestions,
        eligibleStudentIds:form.getAll('studentIds').map(String),
      })
      setEditing(false);await openDetail(detail.id);setReload((value)=>value+1)
    }catch(reason){setError(reason instanceof Error?reason.message:'Draft could not be saved.')}
  }

  return(
    <SchoolShell title="Assessments & Tests" subtitle="Build, schedule and grade authorized classroom assessments." workspaceClassName="assessment-workspace">
      <main className={styles.root}>
        <PageHeader title="Assessment workspace" description="Objective and teacher-reviewed assessment records" icon={ClipboardList}
          actions={<div className={styles.actions}><button className={styles.secondary} type="button" disabled={exporting} onClick={async()=>{setExporting(true);try{await teacherEvaluationService.exportAssessmentResults({status:tab==='all'?undefined:tab,search:search||undefined,grade:grade?Number(grade):undefined,className:className||undefined})}catch(reason){setError(reason instanceof Error?reason.message:'Export failed.')}finally{setExporting(false)}}}>{exporting?'Exporting…':'Export CSV'}</button><button className={styles.primary} type="button" onClick={()=>setCreating(true)}><Plus size={16}/> Create assessment</button></div>}/>
        {error?<ApplicationState kind="error" title="Unable to complete the request" description={error}/>:null}
        <section className={styles.metrics}>
          <MetricCard label="Total" value={overview?.totalAssessments as number??null} loading={loading} icon={ClipboardList}/>
          <MetricCard label="Upcoming" value={overview?.upcomingAssessments as number??null} loading={loading} icon={CalendarClock}/>
          <MetricCard label="Active" value={overview?.activeAssessments as number??null} loading={loading} icon={CheckCircle2} variant="success"/>
          <MetricCard label="Completed" value={overview?.completedAssessments as number??null} loading={loading} icon={CheckCircle2}/>
          <MetricCard label="Pending grading" value={overview?.pendingGrading as number??null} loading={loading} icon={AlertTriangle} variant="warning"/>
        </section>
        <SectionCard title="Assessments" description="Scheduled, published and completed teacher assessments">
          <div className={styles.toolbar}>
            <input aria-label="Search assessments" value={search} onChange={(event)=>{setSearch(event.target.value);setPage(1)}} placeholder="Search assessments…"/>
            <select aria-label="Filter grade" value={grade} onChange={(event)=>{setGrade(event.target.value);setPage(1)}}><option value="">All grades</option>{options?.grades.map((item)=><option key={item.value} value={item.value}>{item.label}</option>)}</select>
            <select aria-label="Filter classroom" value={className} onChange={(event)=>{setClassName(event.target.value);setPage(1)}}><option value="">All classrooms</option>{options?.classrooms.map((item)=><option key={item.value} value={item.value}>{item.label}</option>)}</select>
            <select aria-label="Sort assessments" value={sort} onChange={(event)=>{setSort(event.target.value as typeof sort);setPage(1)}}><option value="soonest">Scheduled soonest</option><option value="newest">Newest first</option><option value="title">Title</option></select>
            <button className={styles.secondary} type="button" onClick={()=>setReload((value)=>value+1)}><RefreshCw size={16}/> Refresh</button>
          </div>
          <div className={styles.tabs}>
            {([['all','All'],['draft','Drafts'],['scheduled','Scheduled'],['published','Active'],['completed','Completed'],['archived','Archived']] as [Tab,string][]).map(([id,label])=><button type="button" key={id} className={tab===id?styles.active:''} onClick={()=>{setTab(id);setPage(1)}}>{label}</button>)}
          </div>
          {loading?<div className={styles.empty}>Loading assessments…</div>:rows.length===0?<div className={styles.empty}>No assessments match this view.</div>:<div className={styles.tableWrap}><table className={styles.table}>
            <thead><tr><th>Assessment</th><th>Topic</th><th>Grade / class</th><th>Scheduled</th><th>Duration</th><th>Eligible</th><th>Submitted</th><th>Status</th><th>Action</th></tr></thead>
            <tbody>{rows.map((row)=><tr key={row.id}><td><b>{row.title}</b></td><td>{row.topic}</td><td>{row.grade===0?'KG':`Grade ${row.grade}`} · {row.className||'All'}</td><td>{new Date(row.scheduledAt).toLocaleString()}</td><td>{row.durationMinutes} min</td><td>{row.eligibleCount}</td><td>{row.submittedCount}</td><td>{row.status}</td><td><button className={styles.secondary} type="button" onClick={()=>void openDetail(row.id)}>Open</button></td></tr>)}</tbody>
          </table></div>}
          {pagination&&pagination.pages>1?<div className={styles.actions}><button className={styles.secondary} type="button" disabled={page<=1} onClick={()=>setPage((value)=>Math.max(1,value-1))}>Previous</button><span>Page {page} of {pagination.pages} · {pagination.total} assessments</span><button className={styles.secondary} type="button" disabled={page>=pagination.pages} onClick={()=>setPage((value)=>Math.min(pagination.pages,value+1))}>Next</button></div>:null}
        </SectionCard>

        {creating?<SectionCard title="Create assessment" description="Add only question types with an implemented delivery and grading workflow">
          <form className={styles.form} onSubmit={create}>
            <label>Title<input name="title" required minLength={3} maxLength={160}/></label>
            <label>Topic<input name="topic" required minLength={2} maxLength={200}/></label>
            <label className={styles.wide}>Description<textarea name="description" maxLength={5000}/></label>
            <label className={styles.wide}>Instructions<textarea name="instructions" maxLength={10000}/></label>
            <label>Assessment type<select name="assessmentType" defaultValue="quiz"><option value="quiz">Quiz</option><option value="unit_test">Unit test</option><option value="practice_test">Practice test</option><option value="written">Written response</option></select></label>
            <label>Grade<select name="grade" required>{options?.grades.map((item)=><option key={item.value} value={item.value}>{item.label}</option>)}</select></label>
            <label>Classroom<select name="className"><option value="">Not specified</option>{options?.classrooms.map((item)=><option key={item.value} value={item.value}>{item.label}</option>)}</select></label>
            <label>Scheduled date<input name="scheduledAt" type="datetime-local" required/></label>
            <label>Duration (minutes)<input name="durationMinutes" type="number" min={5} max={300} defaultValue={30} required/></label>
            <label className={styles.wide}>Eligible students<select name="studentIds" multiple required size={Math.min(8,options?.students.length||3)}>{options?.students.map((item)=><option key={item.value} value={item.value}>{item.label}</option>)}</select></label>
            <div className={`${styles.wide} ${styles.questions}`}>
              <div className={styles.actions}><b>Questions</b><button className={styles.secondary} type="button" onClick={addQuestion}>Add question</button></div>
              {questions.map((question,index)=><div className={styles.question} key={question.id}>
                <label>Question type<select value={question.type} onChange={(event)=>setQuestions((items)=>items.map((item,i)=>i===index?{...item,type:event.target.value}:item))}><option value="mcq">Multiple choice</option><option value="true_false">True / false</option><option value="fill_blank">Fill in the blank</option><option value="short_text">Short text</option><option value="written">Teacher-reviewed written</option></select></label>
                <label>Prompt<input value={question.prompt} onChange={(event)=>setQuestions((items)=>items.map((item,i)=>i===index?{...item,prompt:event.target.value}:item))} required/></label>
                {(question.type==='mcq'||question.type==='true_false')&&<label>{question.type==='true_false'?'Correct answer':'Options'}{question.type==='true_false'?<select value={question.correctAnswer} onChange={(event)=>setQuestions((items)=>items.map((item,i)=>i===index?{...item,options:['True','False'],correctAnswer:event.target.value}:item))}><option value="">Choose</option><option>True</option><option>False</option></select>:<input value={question.options.join('|')} onChange={(event)=>{const options=event.target.value.split('|');setQuestions((items)=>items.map((item,i)=>i===index?{...item,options}:item))}} placeholder="Option A|Option B|Option C"/>}</label>}
                {question.type==='mcq'&&<label>Correct answer<input value={question.correctAnswer} onChange={(event)=>setQuestions((items)=>items.map((item,i)=>i===index?{...item,correctAnswer:event.target.value}:item))}/></label>}
                {question.type==='fill_blank'&&<label>Expected answer<input value={question.correctAnswer||''} onChange={(event)=>setQuestions((items)=>items.map((item,i)=>i===index?{...item,correctAnswer:event.target.value}:item))}/></label>}
                <label>Marks<input type="number" min={1} max={1000} value={question.marks} onChange={(event)=>setQuestions((items)=>items.map((item,i)=>i===index?{...item,marks:Number(event.target.value)}:item))}/></label>
              </div>)}
            </div>
            <div className={`${styles.actions} ${styles.wide}`}><button className={styles.primary} type="submit">Save draft</button><button className={styles.secondary} type="button" onClick={()=>{setCreating(false);setQuestions([])}}>Cancel</button></div>
          </form>
        </SectionCard>:null}

        {detail?<SectionCard title={detail.title} description="Assessment details, questions and attempts">
          <div className={styles.detail}>
            <div className={styles.card}><b>Instructions</b><p>{detail.instructions||'No additional instructions.'}</p><b>Question count</b><p>{detail.questions?.length||0}</p>
              <div className={styles.actions}>
                {detail.status==='draft'?<><button className={styles.primary} type="button" onClick={()=>void transition(detail.id,'schedule',{scheduledAt:detail.scheduledAt})}>Schedule</button><button className={styles.secondary} type="button" onClick={()=>void transition(detail.id,'publish')}>Publish now</button><button className={styles.danger} type="button" onClick={async()=>{await teacherEvaluationService.deleteAssessment(detail.id);setDetail(null);setReload((value)=>value+1)}}>Delete draft</button></>:null}
                {detail.status==='draft'?<button className={styles.secondary} type="button" onClick={()=>setEditing((value)=>!value)}>{editing?'Cancel editing':'Edit draft'}</button>:null}
                {detail.status==='scheduled'?<><button className={styles.primary} type="button" onClick={()=>void transition(detail.id,'publish')}>Publish now</button><button className={styles.secondary} type="button" onClick={()=>void transition(detail.id,'cancel')}>Cancel schedule</button></>:null}
                {detail.status==='published'||detail.status==='scheduled'?<button className={styles.secondary} type="button" onClick={()=>void transition(detail.id,'close')}>Close</button>:null}
                {detail.status!=='archived'?<button className={styles.secondary} type="button" onClick={()=>void transition(detail.id,'archive')}>Archive</button>:null}
              </div>
              {editing&&detail.status==='draft'?<form className={styles.form} onSubmit={saveDraft}>
                <label>Title<input name="title" defaultValue={detail.title} required minLength={3}/></label>
                <label>Topic<input name="topic" defaultValue={detail.topic} required minLength={2}/></label>
                <label className={styles.wide}>Description<textarea name="description" defaultValue={detail.description||''}/></label>
                <label className={styles.wide}>Instructions<textarea name="instructions" defaultValue={detail.instructions||''}/></label>
                <label>Type<select name="assessmentType" defaultValue={detail.assessmentType||'quiz'}><option value="quiz">Quiz</option><option value="unit_test">Unit test</option><option value="practice_test">Practice test</option><option value="written">Written response</option></select></label>
                <label>Scheduled date<input name="scheduledAt" type="datetime-local" defaultValue={dateTimeLocal(detail.scheduledAt)} required/></label>
                <label>Duration (minutes)<input name="durationMinutes" type="number" min={5} max={300} defaultValue={detail.durationMinutes} required/></label>
                <label className={styles.wide}>Eligible students<select name="studentIds" multiple required size={Math.min(8,options?.students.length||3)} defaultValue={detail.eligibleStudentIds?.map(String)}>{options?.students.map((item)=><option key={item.value} value={item.value}>{item.label}</option>)}</select></label>
                <div className={`${styles.wide} ${styles.questions}`}><b>Questions</b>{draftQuestions.map((question:any,index:number)=><div className={styles.question} key={question.id}>
                  <label>Type<select value={question.type} onChange={(event)=>setDraftQuestions(items=>items.map((item,i)=>i===index?{...item,type:event.target.value}:item))}><option value="mcq">Multiple choice</option><option value="true_false">True / false</option><option value="fill_blank">Fill in the blank</option><option value="short_text">Short text</option><option value="written">Teacher-reviewed written</option></select></label>
                  <label>Prompt<input value={question.prompt} onChange={(event)=>setDraftQuestions(items=>items.map((item,i)=>i===index?{...item,prompt:event.target.value}:item))}/></label>
                  {question.type==='mcq'||question.type==='true_false'?<label>Options (separate with |)<input value={(question.options||[]).join('|')} onChange={(event)=>setDraftQuestions(items=>items.map((item,i)=>i===index?{...item,options:event.target.value.split('|')}:item))}/></label>:null}
                  {question.type!=='written'?<label>Correct answer<input value={question.correctAnswer||''} onChange={(event)=>setDraftQuestions(items=>items.map((item,i)=>i===index?{...item,correctAnswer:event.target.value}:item))}/></label>:null}
                  <label>Marks<input type="number" min={1} max={1000} value={question.marks} onChange={(event)=>setDraftQuestions(items=>items.map((item,i)=>i===index?{...item,marks:Number(event.target.value)}:item))}/></label>
                </div>)}<button className={styles.secondary} type="button" onClick={()=>setDraftQuestions(items=>[...items,{id:String(Date.now()),type:'written',prompt:'',options:[],correctAnswer:'',marks:1}])}>Add question</button></div>
                <div className={styles.wide}><button className={styles.primary} type="submit">Save draft</button></div>
              </form>:null}
            </div>
            <div className={styles.card}><b>Attempts</b><div className={styles.questions}>{detail.recipients?.map((recipient:any)=><div className={styles.question} key={recipient.studentId}>
              <b>{recipient.name}</b><small>{recipient.result.status}{recipient.result.releasedAt ? ' · released' : ''}</small>
              {recipient.result.answers?.map((answer:any)=><p key={answer.questionId}><strong>{detail.questions?.find((question:any)=>question.id===answer.questionId)?.prompt || 'Response'}:</strong> {answer.answer}</p>)}
              {['submitted','awaiting_review','graded'].includes(recipient.result.status)?<form className={styles.actions} onSubmit={async(event)=>{event.preventDefault();const form=new FormData(event.currentTarget);const raw=String(form.get('score')||'');if(!raw){setError('Enter a mark before saving.');return}try{await teacherEvaluationService.gradeAssessment(detail.id,recipient.studentId,{score:Number(raw),feedback:String(form.get('feedback')||''),release:form.get('release')==='yes'});await openDetail(detail.id);setError('')}catch(reason){setError(reason instanceof Error?reason.message:'Grade could not be saved.')}}}>
                <label>Mark (0–{detail.maximumMarks})<input name="score" type="number" min={0} max={detail.maximumMarks} step="any" defaultValue={recipient.result.score ?? ''} required /></label>
                <label>Feedback<textarea name="feedback" maxLength={5000} defaultValue={recipient.result.feedback || ''}/></label>
                <label><input type="checkbox" name="release" value="yes" defaultChecked={Boolean(recipient.result.releasedAt)}/> Release to student</label>
                <button className={styles.primary} type="submit">Save mark</button>
              </form>:null}
            </div>)}</div></div>
          </div><button className={styles.secondary} type="button" onClick={()=>setDetail(null)}>Close details</button>
        </SectionCard>:null}
        <TeacherAnnouncementPanel />
      </main>
    </SchoolShell>
  )
}
