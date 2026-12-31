'use client'
import { useState } from 'react'
import Link from 'next/link'
import { useAuth } from '@/components/auth/auth-provider'
import { SchoolShell } from '@/components/school/school-shell'
import { LanguageSelector, useLanguage } from '@/components/i18n/language-provider'
import { spokenGradePlan } from '@/features/lessons/spoken-curriculum-registry'

const copy={
 en:{title:'Spoken English · V2',subtitle:'64 level plans · curriculum development only',notice:'Planning view only. Existing lessons and student progress are unchanged.',legacy:'Existing curriculum',grade:'Class',level:'Level',sessions:'sessions planned',words:'words',status:'Not published',reference:'Reference plan',preview:'Open story preview'},
 mr:{title:'बोलण्याचे इंग्रजी · V2',subtitle:'६४ पातळ्यांचे नियोजन',notice:'केवळ नियोजन. सध्याचे धडे व विद्यार्थ्यांची प्रगती बदललेली नाही.',legacy:'सध्याचा अभ्यासक्रम',grade:'इयत्ता',level:'पातळी',sessions:'नियोजित सत्रे',words:'शब्द',status:'प्रकाशित नाही',reference:'नमुना योजना',preview:'कथेचा नमुना उघडा'},
 hi:{title:'बोलचाल की अंग्रेज़ी · V2',subtitle:'६४ स्तरों की योजना',notice:'केवल योजना। मौजूदा पाठ और विद्यार्थियों की प्रगति नहीं बदली है।',legacy:'मौजूदा पाठ्यक्रम',grade:'कक्षा',level:'स्तर',sessions:'नियोजित सत्र',words:'शब्द',status:'प्रकाशित नहीं',reference:'नमूना योजना',preview:'कहानी का पूर्वावलोकन'}
} as const
/** Read-only curriculum planning: no student IDs, API calls, playback, or publishing. */
export function SpokenCurriculumPlan(){
 const {status,role}=useAuth()
 const {locale}=useLanguage()
 const [grade,setGrade]=useState(1)
 if(status!=='authenticated'||(role!=='TEACHER'&&role!=='SCHOOL_ADMIN'))return null
 const labels=copy[locale], plan=spokenGradePlan(grade)!
 return <SchoolShell title={labels.title} subtitle={labels.subtitle}>
  <section style={{padding:'1rem',display:'grid',gap:'1rem'}}>
   <div style={{display:'flex',gap:'1rem',flexWrap:'wrap',alignItems:'center'}}>
    <LanguageSelector/>
    <Link href="/school/curriculum-map">{labels.legacy}</Link>
   </div>
   <p role="status">{labels.notice}</p>
   <label>{labels.grade}{' '}<select value={grade} onChange={e=>{const next=Number(e.target.value);if(spokenGradePlan(next))setGrade(next)}}>
    {Array.from({length:8},(_,i)=><option key={i+1} value={i+1}>{labels.grade} {i+1}</option>)}
   </select></label>
   <p>{plan.profile.cefr} · {plan.profile.minutesMin}–{plan.profile.minutesMax} min</p>
   <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(min(240px,100%),1fr))',gap:'1rem'}}>
    {plan.levels.map(level=><article key={level.id} style={{border:'1px solid #94a3b8',borderRadius:16,padding:16,background:level.theme.palette[2],color:'#17243a',borderTop:'5px solid '+level.theme.palette[0]}}>
      <small>{labels.level} {level.level} · {labels.status}</small>
      <h2>{level.title[locale]}</h2>
      {locale!=='en'&&<p lang="en">{level.title.en}</p>}
      <p>{level.sessionCount} {labels.sessions} · {level.vocabularyCount} {labels.words}</p>
      {(level.id==='spoken-v2-g06-l02'||level.id==='spoken-v2-g06-l01'||level.id==='spoken-v2-g04-l02'||level.id==='spoken-v2-g04-l01'||level.id==='spoken-v2-g01-l02'||level.id==='spoken-v2-g02-l01'||level.id==='spoken-v2-g02-l02'||level.id==='spoken-v2-g02-l03')&&<Link href={'/school/spoken-v2/story/'+level.id}>{labels.preview}</Link>}
      {level.contentStatus==='reference-plan'&&<><p>{labels.reference}</p><Link href={'/school/spoken-v2/story/'+level.id}>{labels.preview}</Link></>}
    </article>)}
   </div>
  </section>
 </SchoolShell>
}
