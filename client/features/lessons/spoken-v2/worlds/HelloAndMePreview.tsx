'use client'
import { useReducer, useState, type ComponentType, type ReactNode } from 'react'
import Image from 'next/image'
import Link from 'next/link'
import { useAuth } from '@/components/auth/auth-provider'
import { LanguageSelector, useLanguage, type AppLocale } from '@/components/i18n/language-provider'
import { talkoraAssets } from '@/config/talkora-assets'
import { canShowModel,initialStoryState,storyTransition } from '../runtime/story-state'
import plan from './hello-and-me.json'
import { VoicePractice } from './VoicePractice'
import { JulieActor } from './JulieActor'
import type { StoryVoicePhase } from '../runtime/use-story-voice'
import styles from './hello-and-me.module.css'

type Step=typeof plan.sessions[number]
type SceneProps={children:ReactNode;step:Step;locale:AppLocale}
const labels={
 en:{back:'Back to plans',preview:'Staff preview · no student progress',step:'Scene',week:'Week',prev:'Back',next:'Next preview scene',end:'Finish preview',restart:'Start again',done:'You reached the end of the preview!',disclaimer:'Staff rehearsal only. Optional live voice test; no student scoring or saved progress.',show:'Show an example',hide:'Hide example',speak:'Say it in English',choose:'Explore the pictures',mission:'Your speaking mission',ready:'Ready to speak?',finish:'Great practice!',selected:'Say this word',meaning:'Meaning'},
 mr:{back:'योजनांकडे परत',preview:'शिक्षकांसाठी नमुना · प्रगती नोंद नाही',step:'दृश्य',week:'आठवडा',prev:'मागे',next:'पुढील नमुना दृश्य',end:'नमुना पूर्ण करा',restart:'पुन्हा सुरू करा',done:'तुम्ही नमुना पूर्ण पाहिला!',disclaimer:'फक्त शिक्षकांचा सराव. आवाजाची ऐच्छिक चाचणी; विद्यार्थ्यांचे गुण किंवा प्रगती नोंदवली जात नाही.',show:'उदाहरण पाहा',hide:'उदाहरण लपवा',speak:'इंग्रजीत बोला',choose:'चित्रे पाहा',mission:'बोलण्याचे उद्दिष्ट',ready:'बोलायला तयार?',finish:'छान सराव!',selected:'हा शब्द म्हणा',meaning:'अर्थ'},
 hi:{back:'योजनाओं पर वापस',preview:'शिक्षक पूर्वावलोकन · प्रगति दर्ज नहीं',step:'दृश्य',week:'सप्ताह',prev:'पीछे',next:'अगला दृश्य',end:'पूर्वावलोकन पूरा करें',restart:'फिर शुरू करें',done:'आपने पूरा पूर्वावलोकन देख लिया!',disclaimer:'केवल शिक्षक अभ्यास। आवाज़ की वैकल्पिक जाँच; विद्यार्थी के अंक या प्रगति दर्ज नहीं होती।',show:'उदाहरण देखें',hide:'उदाहरण छिपाएँ',speak:'अंग्रेज़ी में बोलो',choose:'चित्रों को देखो',mission:'बोलने का लक्ष्य',ready:'बोलने को तैयार?',finish:'बहुत अच्छा अभ्यास!',selected:'यह शब्द बोलो',meaning:'अर्थ'}
} as const

// These layouts belong to this world, not a mandatory template for other levels.
function Gate({children}:SceneProps){return <div className={styles.gate}><div className={styles.sun} aria-hidden="true"/><div className={styles.cloud} aria-hidden="true"/><div className={styles.school} aria-hidden="true"><div className={styles.roof}/><span>SCHOOL</span><div className={styles.windows}><i/><i/><i/></div><div className={styles.door}/></div><div className={styles.gatePath} aria-hidden="true"/>{children}</div>}
function Classroom({children}:SceneProps){return <div className={styles.classroom}><div className={styles.classWindow} aria-hidden="true"/><div className={styles.board} aria-hidden="true">A B C <span>✦</span></div><div className={styles.desk} aria-hidden="true"/>{children}</div>}
function Playground({children}:SceneProps){return <div className={styles.playground}><div className={styles.cloud} aria-hidden="true"/><div className={styles.tree} aria-hidden="true"/><div className={styles.slide} aria-hidden="true"/>{children}</div>}
function Showcase({children}:SceneProps){return <div className={styles.showcase}><div className={styles.spotlight} aria-hidden="true"/><div className={styles.curtain} aria-hidden="true"/><div className={styles.stageFloor} aria-hidden="true"/>{children}</div>}
const sceneLayouts:Record<string,ComponentType<SceneProps>>={gate:Gate,classroom:Classroom,playground:Playground,showcase:Showcase}
const picture:Record<string,string>={hello:'👋',goodbye:'👋',name:'🏷️',boy:'👦',girl:'👧',teacher:'👩‍🏫',friend:'🧒',school:'🏫',book:'📘',bag:'🎒'}

function StoryPlayer(){
 const {locale}=useLanguage()
 const l=labels[locale]
 const [state,send]=useReducer((s:typeof initialStoryState,e:Parameters<typeof storyTransition>[1])=>storyTransition(s,e,plan.sessions),initialStoryState)
 const [voicePhase,setVoicePhase]=useState<StoryVoicePhase>('idle')
 const step=plan.sessions[state.index]
 const Scene=sceneLayouts[step.scene]
 const selected=plan.vocabulary.find(w=>w.en===state.selected)
 const visual=step.module==='visual_vocabulary'||step.module==='assessment'
 return <main className={styles.world} lang={locale}>
  <header className={styles.top}><Link href="/school/curriculum-map?curriculum=spoken-v2">{l.back}</Link><span>{l.preview}</span><LanguageSelector/></header>
  <div className={styles.chapter}><div><small>{l.week} {step.week} · {l.step} {state.index+1}/{plan.sessions.length}</small><h1 lang="en">Hello and Me</h1><p>{step.titleText[locale]}</p></div><progress aria-label={l.step} value={state.index+1} max={plan.sessions.length}/></div>
  {state.finished?<div className={styles.finish}><Image src={talkoraAssets.julie.celebrating} width={280} height={350} alt="" className={styles.finishedJulie}/><h2>{l.done}</h2><p>{l.disclaimer}</p><button type="button" onClick={()=>send({type:'RESET'})}>{l.restart}</button></div>:
   <Scene key={step.id} step={step} locale={locale}>
    <div className={styles.julie}><JulieActor key={step.id} phase={voicePhase}/></div>
    <div className={styles.speech}><small>MISS JULIE</small><h2 lang="en">{step.instruction.en}</h2>{locale!=='en'&&<p>{step.instruction[locale]}</p>}</div>
    <div className={styles.activity}>
     <h3>{visual?l.choose:l.mission}</h3>
     {visual?<div className={styles.objects}>{step.words.map(word=><button type="button" key={word} aria-label={word} aria-pressed={state.selected===word} onClick={()=>send({type:'SELECT',word})}><span aria-hidden="true">{picture[word]}</span>{!step.recall&&!step.independent&&<b lang="en">{word}</b>}</button>)}</div>:<div className={styles.mission}><span aria-hidden="true">✦</span><strong>{l.ready}</strong><p>{l.speak}</p></div>}
     {selected&&!step.recall&&!step.independent&&<p className={styles.word} aria-live="polite"><strong lang="en">{selected.en}</strong>{locale!=='en'&&<> · {selected[locale]}</>}</p>}
     {state.selected&&(step.recall||step.independent)&&<p aria-live="polite">{l.speak}</p>}
     {canShowModel(step)&&<button type="button" className={styles.hint} aria-expanded={state.support} onClick={()=>send({type:'SUPPORT'})}>{state.support?l.hide:l.show}</button>}
     {state.support&&canShowModel(step)&&<p className={styles.model} lang="en">{step.model}</p>}
     <VoicePractice key={step.id} sessionId={step.id} locale={locale} onPhase={setVoicePhase}/>
    </div>
   </Scene>}
  <footer className={styles.footer}><p>{l.disclaimer}</p><div><button type="button" disabled={state.index===0&&!state.finished} onClick={()=>send({type:'BACK'})}>{l.prev}</button>{!state.finished&&<button type="button" onClick={()=>send({type:'NEXT'})}>{state.index===plan.sessions.length-1?l.end:l.next}</button>}</div></footer>
 </main>
}
export function HelloAndMePreview(){
 const {status,role}=useAuth()
 if(status!=='authenticated'||(role!=='TEACHER'&&role!=='SCHOOL_ADMIN'))return null
 return <StoryPlayer/>
}
