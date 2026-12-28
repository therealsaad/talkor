'use client'
import { useReducer, useState, type ComponentType, type ReactNode } from 'react'
import Image from 'next/image'
import Link from 'next/link'
import { useAuth } from '@/components/auth/auth-provider'
import { LanguageSelector, useLanguage, type AppLocale } from '@/components/i18n/language-provider'
import { talkoraAssets } from '@/config/talkora-assets'
import { canShowModel,initialStoryState,storyTransition } from '../../../story-state'
import plan from './hello-and-me.json'
import { VoicePractice } from './VoicePractice'
import { StoryProp } from './StoryProp'
import { JulieActor } from './JulieActor'
import { StudentHelloCinematic } from './StudentHelloCinematic'
import type { StoryVoicePhase, StoryVoiceAudience, HelloPractice } from '../../../use-story-voice'
import styles from './hello-and-me.module.css'

type Step=typeof plan.sessions[number]
type SceneProps={children:ReactNode;step:Step;locale:AppLocale}
const labels={
 en:{back:'Back to plans',preview:'Staff preview · no student progress',step:'Scene',week:'Week',prev:'Back',next:'Next preview scene',end:'Finish preview',restart:'Start again',done:'You reached the end of the preview!',disclaimer:'Staff rehearsal only. Optional live voice test; no student scoring or saved progress.',show:'Show an example',hide:'Hide example',speak:'Say it in English',choose:'Explore the pictures',mission:'Your speaking mission',ready:'Ready to speak?',finish:'Great practice!',selected:'Say this word',meaning:'Meaning'},
 mr:{back:'योजनांकडे परत',preview:'शिक्षकांसाठी नमुना · प्रगती नोंद नाही',step:'दृश्य',week:'आठवडा',prev:'मागे',next:'पुढील नमुना दृश्य',end:'नमुना पूर्ण करा',restart:'पुन्हा सुरू करा',done:'तुम्ही नमुना पूर्ण पाहिला!',disclaimer:'फक्त शिक्षकांचा सराव. आवाजाची ऐच्छिक चाचणी; विद्यार्थ्यांचे गुण किंवा प्रगती नोंदवली जात नाही.',show:'उदाहरण पाहा',hide:'उदाहरण लपवा',speak:'इंग्रजीत बोला',choose:'चित्रे पाहा',mission:'बोलण्याचे उद्दिष्ट',ready:'बोलायला तयार?',finish:'छान सराव!',selected:'हा शब्द म्हणा',meaning:'अर्थ'},
 hi:{back:'योजनाओं पर वापस',preview:'शिक्षक पूर्वावलोकन · प्रगति दर्ज नहीं',step:'दृश्य',week:'सप्ताह',prev:'पीछे',next:'अगला दृश्य',end:'पूर्वावलोकन पूरा करें',restart:'फिर शुरू करें',done:'आपने पूरा पूर्वावलोकन देख लिया!',disclaimer:'केवल शिक्षक अभ्यास। आवाज़ की वैकल्पिक जाँच; विद्यार्थी के अंक या प्रगति दर्ज नहीं होती।',show:'उदाहरण देखें',hide:'उदाहरण छिपाएँ',speak:'अंग्रेज़ी में बोलो',choose:'चित्रों को देखो',mission:'बोलने का लक्ष्य',ready:'बोलने को तैयार?',finish:'बहुत अच्छा अभ्यास!',selected:'यह शब्द बोलो',meaning:'अर्थ'}
} as const

// Presentation scenes use existing Talkora artwork and character assets.
const sceneLabels={
 en:{gate:'School adventure',classroom:'Inside our classroom',playground:'Meet a friend',showcase:'The speaking stage',journey:'Your journey',weeks:['Learn','Use','Perform','Review'],classLabel:'CLASS 1 • SPOKEN ENGLISH',scenePicker:'Choose a preview scene',listen:'Listen',speak:'Speak',try:'Try'},
 mr:{gate:'शाळेची सफर',classroom:'आपला वर्ग',playground:'मित्राला भेटा',showcase:'बोलण्याचा मंच',journey:'तुमचा प्रवास',weeks:['शिका','वापरा','सादर करा','उजळणी'],classLabel:'इयत्ता १ • इंग्रजी संभाषण',scenePicker:'नमुना दृश्य निवडा',listen:'ऐका',speak:'बोला',try:'प्रयत्न करा'},
 hi:{gate:'स्कूल की सैर',classroom:'हमारी कक्षा',playground:'दोस्त से मिलो',showcase:'बोलने का मंच',journey:'तुम्हारा सफर',weeks:['सीखो','इस्तेमाल करो','प्रस्तुत करो','दोहराओ'],classLabel:'कक्षा १ • अंग्रेज़ी बोलना',scenePicker:'पूर्वावलोकन दृश्य चुनें',listen:'सुनो',speak:'बोलो',try:'कोशिश करो'}
} as const
function SceneBackdrop({scene}:{scene:Step['scene']}){
 const background=scene==='classroom'?talkoraAssets.environments.classroom:scene==='gate'?talkoraAssets.environments.landing:scene==='playground'?talkoraAssets.environments.landing:talkoraAssets.environments.lesson
 return <div className={styles.scenery} aria-hidden="true"><Image src={background} fill sizes="(max-width: 800px) 100vw, 1400px" alt="" className={styles.sceneryImage}/><div className={styles.sceneryVeil}/><span className={styles.sparkOne}>✦</span><span className={styles.sparkTwo}>✧</span><span className={styles.sparkThree}>✦</span></div>
}
function Gate({children}:SceneProps){return <div className={styles.gate}><SceneBackdrop scene="gate"/>{children}</div>}
function Classroom({children}:SceneProps){return <div className={styles.classroom}><SceneBackdrop scene="classroom"/>{children}</div>}
function Playground({children}:SceneProps){return <div className={styles.playground}><SceneBackdrop scene="playground"/><div className={styles.playmate} aria-hidden="true"><Image src={talkoraAssets.students.GIRL} width={120} height={160} alt=""/></div>{children}</div>}
function Showcase({children}:SceneProps){return <div className={styles.showcase}><SceneBackdrop scene="showcase"/><div className={styles.showcaseLight} aria-hidden="true"/>{children}</div>}
const sceneLayouts:Record<string,ComponentType<SceneProps>>={gate:Gate,classroom:Classroom,playground:Playground,showcase:Showcase}

export function StoryPlayer({audience='staff',initialPractice,autoStart=false,runMode='learning'}:{audience?:StoryVoiceAudience;initialPractice?:HelloPractice;autoStart?:boolean;runMode?:'learning'|'replay'}){
 return audience==='student'?<StudentHelloCinematic initialPractice={initialPractice} autoStart={autoStart} runMode={runMode}/>:<LegacyStoryPlayer audience={audience} initialPractice={initialPractice}/>
}
function LegacyStoryPlayer({audience='staff',initialPractice}:{audience?:StoryVoiceAudience;initialPractice?:HelloPractice}){
 const {locale}=useLanguage()
 const {logout}=useAuth()
 const [practice,setPractice]=useState(initialPractice)
 const l=labels[locale]
 const t=sceneLabels[locale]
 const [state,send]=useReducer((s:typeof initialStoryState,e:Parameters<typeof storyTransition>[1])=>storyTransition(s,e,plan.sessions),{...initialStoryState,index:Math.max(0,plan.sessions.findIndex(s=>s.id===initialPractice?.nextSessionId))})
 const [voicePhase,setVoicePhase]=useState<StoryVoicePhase>('idle')
 const step=plan.sessions[state.index]
 const Scene=sceneLayouts[step.scene]
 const selected=plan.vocabulary.find(w=>w.en===state.selected)
 const visual=step.module==='visual_vocabulary'||step.module==='assessment'
 const busy=['loading','speaking','listening','thinking'].includes(voicePhase)
 return <main className={styles.world} lang={locale}>
  <header className={styles.top}>{audience==='staff'?<Link href="/school/curriculum-map?curriculum=spoken-v2">{l.back}</Link>:<button type="button" disabled={busy} onClick={()=>void logout()}>{locale==='mr'?'बाहेर पडा':locale==='hi'?'लॉग आउट':'Sign out'}</button>}<span>{audience==='staff'?l.preview:(practice?.practisedSessionIds.length??0)+' / 16 '+(locale==='mr'?'सराव झाले':locale==='hi'?'अभ्यास हुए':'speaking sessions practised')}</span><LanguageSelector/></header>
  <div className={styles.chapter}><div><small className={styles.eyebrow}>{t.classLabel}</small><h1 lang="en">Hello and Me<span aria-hidden="true"> ✦</span></h1><p>{step.titleText[locale]}</p></div><div className={styles.scenePicker}><label htmlFor="hello-scene-picker">{audience==='staff'?t.scenePicker:locale==='mr'?'सराव निवडा':locale==='hi'?'अभ्यास चुनें':'Choose a speaking session'}</label><select id="hello-scene-picker" value={state.index} disabled={busy} onChange={e=>send({type:'JUMP',index:Number(e.target.value)})}>{plan.sessions.map((s,i)=><option key={s.id} value={i}>{String(i+1).padStart(2,'0')} · {s.titleText[locale]}</option>)}</select><progress aria-label={l.step} value={state.index+1} max={plan.sessions.length}/></div></div>
  <nav className={styles.journey} aria-label={t.journey}>{t.weeks.map((label,i)=><button key={label} type="button" disabled={busy} aria-current={step.week===i+1?'step':undefined} onClick={()=>send({type:'JUMP',index:i*4})}><span>{String(i+1).padStart(2,'0')}</span><div><small>{l.week} {i+1}</small><strong>{label}</strong></div><i aria-hidden="true">›</i></button>)}</nav>
  {state.finished?<div className={styles.finish}><Image src={talkoraAssets.julie.celebrating} width={280} height={350} alt="" className={styles.finishedJulie}/><h2>{audience==='staff'?l.done:locale==='mr'?'छान सराव!':locale==='hi'?'अच्छा अभ्यास!':'Great speaking practice!'}</h2><p>{audience==='staff'?l.disclaimer:locale==='mr'?'सरावाची नोंद ठेवली जाते; गुण किंवा अंतिम मूल्यांकन नाही.':locale==='hi'?'अभ्यास दर्ज होता है; अंक या अंतिम मूल्यांकन नहीं।':'Practice is saved. This is not a scored assessment.'}</p><button type="button" onClick={()=>send({type:'RESET'})}>{l.restart}</button></div>:
   <Scene key={step.id} step={step} locale={locale}>
    <div className={styles.julie}><div className={styles.sceneName}><i aria-hidden="true">✦</i> {t[step.scene as 'gate'|'classroom'|'playground'|'showcase']}</div><div className={styles.actorSpot}/><JulieActor key={step.id} phase={voicePhase}/><div className={styles.teacherName}><span aria-hidden="true">✦</span> Miss Julie</div></div>
    <div className={styles.speech}><small>{l.step} {state.index+1} / {plan.sessions.length} · MISS JULIE</small><h2 lang="en">{step.instruction.en}</h2>{locale!=='en'&&<p>{step.instruction[locale]}</p>}</div>
    <div className={styles.activity}>
     <h3>{visual?l.choose:l.mission}</h3>
     {visual?<div className={styles.objects}>{step.words.map(word=><button type="button" key={word} aria-label={word} aria-pressed={state.selected===word} onClick={()=>send({type:'SELECT',word})}><StoryProp word={word}/>{!step.recall&&!step.independent&&<b lang="en">{word}</b>}</button>)}</div>:<div className={styles.mission}><div className={styles.missionSteps} aria-hidden="true"><span><i>01</i>{t.listen}</span><b>›</b><span><i>02</i>{t.speak}</span><b>›</b><span><i>03</i>{t.try}</span></div><strong>{l.ready}</strong><p>{l.speak}</p></div>}
     {selected&&!step.recall&&!step.independent&&<p className={styles.word} aria-live="polite"><strong lang="en">{selected.en}</strong>{locale!=='en'&&<> · {selected[locale]}</>}</p>}
     {state.selected&&(step.recall||step.independent)&&<p aria-live="polite">{l.speak}</p>}
     {canShowModel(step)&&<button type="button" className={styles.hint} aria-expanded={state.support} onClick={()=>send({type:'SUPPORT'})}>{state.support?l.hide:l.show}</button>}
     {state.support&&canShowModel(step)&&<p className={styles.model} lang="en">{step.model}</p>}
     <VoicePractice key={step.id} sessionId={step.id} locale={locale} onPhase={setVoicePhase} audience={audience} onPractice={setPractice}/>
    </div>
   </Scene>}
  <footer className={styles.footer}><p>{audience==='staff'?l.disclaimer:locale==='mr'?'बोलण्याचा सराव जतन होतो; अंतिम गुण नाहीत.':locale==='hi'?'बोलने का अभ्यास सहेजा जाता है; अंतिम अंक नहीं।':'Speaking practice is saved; no final grades are awarded.'}</p><div><button type="button" disabled={busy||(state.index===0&&!state.finished)} onClick={()=>send({type:'BACK'})}>{l.prev}</button>{!state.finished&&<button type="button" disabled={busy} onClick={()=>send({type:'NEXT'})}>{audience==='staff'?(state.index===plan.sessions.length-1?l.end:l.next):state.index===plan.sessions.length-1?(locale==='mr'?'सराव समाप्त':locale==='hi'?'अभ्यास समाप्त':'Finish practice'):(locale==='mr'?'पुढे':locale==='hi'?'आगे':'Next session')}</button>}</div></footer>
 </main>
}
export function HelloAndMePreview(){
 const {status,role}=useAuth()
 if(status!=='authenticated'||(role!=='TEACHER'&&role!=='SCHOOL_ADMIN'))return null
 return <StoryPlayer/>
}
