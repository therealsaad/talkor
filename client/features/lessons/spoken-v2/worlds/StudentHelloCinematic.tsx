'use client'
import { useReducer, useState } from 'react'
import Image from 'next/image'
import { useAuth } from '@/components/auth/auth-provider'
import { useLanguage } from '@/components/i18n/language-provider'
import { talkoraAssets } from '@/config/talkora-assets'
import { canShowModel, initialStoryState, storyTransition } from '../runtime/story-state'
import { useStoryVoice, type HelloPractice } from '../runtime/use-story-voice'
import { JulieActor } from './JulieActor'
import { StoryProp } from './StoryProp'
import plan from './hello-and-me.json'
import s from './hello-cinematic.module.css'

const copy={
 en:{title:'Hello and Me',class:'Class 1 • Level 1',listen:'Listen',speak:'Speak',act:'Act',try:'Try',journey:'My Journey',rewards:'My Practice',settings:'Settings',close:'Close',previous:'Previous',next:'Next',finish:'Finish',restart:'Start again',sessions:'sessions practised',progress:'Your practice',privacy:'Voice privacy',notice:'Use a pretend name. Speech is processed by Sarvam and replies use Azure. Talkora saves practice status, not your recording or transcript.',logout:'Sign out',idle:'Tap to speak',loading:'Getting ready…',speaking:'Miss Julie is speaking',listening:'Your turn — speak!',thinking:'Listening to your answer…',feedback:'Great practice!',retry:'Try again',error:'Voice unavailable. Check your mic or connection.',unavailable:'Voice is not available right now.',stop:'Stop',example:'Example',pictures:'Explore the pictures',noModel:'Try this one on your own.',done:'Great speaking practice!',saved:'Practice is saved; this is not a final assessment.',completed:'Practised',notCompleted:'Not yet practised'},
 mr:{title:'नमस्कार आणि मी',class:'इयत्ता १ • स्तर १',listen:'ऐका',speak:'बोला',act:'करून पाहा',try:'प्रयत्न करा',journey:'माझा प्रवास',rewards:'माझा सराव',settings:'सेटिंग्ज',close:'बंद करा',previous:'मागे',next:'पुढे',finish:'पूर्ण करा',restart:'पुन्हा सुरू करा',sessions:'सराव झाले',progress:'तुमचा सराव',privacy:'आवाजाची माहिती',notice:'काल्पनिक नाव वापरा. आवाज Sarvam कडे आणि उत्तर Azure द्वारे. Talkora आवाज किंवा मजकूर साठवत नाही; फक्त सरावाची नोंद ठेवतो.',logout:'बाहेर पडा',idle:'बोलण्यासाठी दाबा',loading:'तयारी सुरू आहे…',speaking:'मिस ज्युली बोलत आहेत',listening:'आता तुमची पाळी — बोला!',thinking:'उत्तर ऐकत आहोत…',feedback:'छान सराव!',retry:'पुन्हा प्रयत्न करा',error:'आवाज उपलब्ध नाही. माईक किंवा कनेक्शन तपासा.',unavailable:'सध्या आवाज उपलब्ध नाही.',stop:'थांबा',example:'उदाहरण',pictures:'चित्रे पाहा',noModel:'हा प्रयत्न स्वतः करा.',done:'छान बोलण्याचा सराव!',saved:'सराव जतन होतो; हे अंतिम मूल्यांकन नाही.',completed:'सराव झाला',notCompleted:'सराव बाकी'},
 hi:{title:'नमस्ते और मैं',class:'कक्षा १ • स्तर १',listen:'सुनो',speak:'बोलो',act:'करके देखो',try:'कोशिश करो',journey:'मेरा सफर',rewards:'मेरा अभ्यास',settings:'सेटिंग्स',close:'बंद करें',previous:'पीछे',next:'आगे',finish:'पूरा करें',restart:'फिर शुरू करें',sessions:'अभ्यास हुए',progress:'तुम्हारा अभ्यास',privacy:'आवाज़ की जानकारी',notice:'काल्पनिक नाम बोलो। आवाज़ Sarvam को और उत्तर Azure से। Talkora ऑडियो या कथन सहेजता नहीं; केवल अभ्यास की स्थिति सहेजता है।',logout:'लॉग आउट',idle:'बोलने के लिए दबाओ',loading:'तैयारी हो रही है…',speaking:'मिस जूली बोल रही हैं',listening:'अब तुम्हारी बारी — बोलो!',thinking:'उत्तर सुन रहे हैं…',feedback:'बहुत अच्छा अभ्यास!',retry:'फिर कोशिश करो',error:'आवाज़ उपलब्ध नहीं। माइक या कनेक्शन जाँचें।',unavailable:'अभी आवाज़ उपलब्ध नहीं है।',stop:'रोकें',example:'उदाहरण',pictures:'चित्रों को देखो',noModel:'यह कोशिश खुद करो।',done:'बहुत अच्छा बोलने का अभ्यास!',saved:'अभ्यास सहेजा जाता है; यह अंतिम मूल्यांकन नहीं है।',completed:'अभ्यास हुआ',notCompleted:'अभ्यास बाकी'}
} as const

const backdrop='/spoken-v2/hello-and-me/garden-stage.webp'
function Mic(){return <svg viewBox="0 0 40 40" width="40" height="40" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" aria-hidden="true"><rect x="15" y="4" width="10" height="21" rx="5"/><path d="M10 19a10 10 0 0 0 20 0M20 29v6M15 35h10"/></svg>}
export function StudentHelloCinematic({initialPractice}:{initialPractice?:HelloPractice}){
 const {locale}=useLanguage()
 const {logout}=useAuth()
 const t=copy[locale]
 const [practice,setPractice]=useState(initialPractice)
 const [state,send]=useReducer((old:typeof initialStoryState,event:Parameters<typeof storyTransition>[1])=>storyTransition(old,event,plan.sessions),{...initialStoryState,index:Math.max(0,plan.sessions.findIndex(step=>step.id===initialPractice?.nextSessionId))})
 const [panel,setPanel]=useState<'journey'|'practice'|'settings'|'act'|null>(null)
 const [artFailed,setArtFailed]=useState(false)
 const step=plan.sessions[state.index]
 // The app locale controls visual accessibility only. Student speech is auto-detected on the server.
 const voice=useStoryVoice(step.id,'en','student',setPractice)
 const busy=['loading','speaking','listening','thinking'].includes(voice.phase)
 const practised=new Set(practice?.practisedSessionIds??[])
 const count=plan.sessions.filter(item=>practised.has(item.id)).length
 const visual=step.module==='visual_vocabulary'||step.module==='assessment'
 const selected=plan.vocabulary.find(word=>word.en===state.selected)
 const go=(event:Parameters<typeof storyTransition>[1])=>{if(busy)return;voice.stop();setPanel(null);send(event)}
 const start=(mode:'practice'|'listen')=>{if(busy||!voice.available||state.finished)return;setPanel(null);void voice.start(mode)}
 const open=(next:typeof panel)=>setPanel(old=>old===next?null:next)
 const dialogue=voice.message||step.instruction.en
 const showSupport=locale!=='en'&&voice.messageKind!=='feedback'
 return <main className={s.world} lang={locale}>
  <section className={s.stage} data-art={artFailed?'fallback':'garden'} data-session-id={step.id} data-phase={voice.phase} aria-label={t.title}>
   <Image className={s.backdrop} src={artFailed?talkoraAssets.environments.landing:backdrop} alt="" fill sizes="100vw" unoptimized onError={()=>setArtFailed(true)} priority/>
   <div className={s.magic} aria-hidden="true">{[0,1,2,3,4,5,6,7].map(i=><i key={i} style={{left:(24+(i*11)%48)+'%',top:(18+(i*17)%57)+'%',animationDelay:(i*.42)+'s'}}>✦</i>)}</div>
   <header className={s.hud}>
    <strong className={s.brand}><span aria-hidden="true">✦</span> Talkora</strong>
    <span className={s.pill}>{count} / {plan.sessions.length} {t.sessions}</span>
    <span className={s.pill}>{t.class}</span>
    <button type="button" className={s.settings} aria-label={t.settings} aria-expanded={panel==='settings'} onClick={()=>open('settings')}><span aria-hidden="true">⚙</span></button>
   </header>
   <div className={s.chalk}><h1>{t.title}</h1><p>{step.titleText[locale]}</p></div>
   <div className={s.teacher}><span className={s.teacherAura} aria-hidden="true"/><JulieActor phase={voice.phase}/></div>
   <div className={s.bubble} data-phase={voice.phase}>
    <div className={s.bubbleName}><span lang="en">Miss Julie</span><span className={s.waves} aria-hidden="true">{[0,1,2,3,4].map(i=><i key={i} style={{animationDelay:i*90+'ms'}}/>)}</span></div>
    <div className={s.dialogue} role="status" aria-live="polite" aria-atomic="true"><p lang={state.finished?locale:voice.message?voice.messageLocale:'en'}>{state.finished?t.done:dialogue}</p>{!state.finished&&showSupport&&<small lang={locale}>{step.instruction[locale]}</small>}{!state.finished&&voice.englishReturn&&<span className={s.englishReturn} lang="en">{voice.englishReturn}</span>}{state.finished&&<small>{t.saved}</small>}</div>
   </div>
   <div className={s.board} data-phase={voice.phase}>
    <button type="button" className={s.listen} disabled={busy||!voice.available||state.finished} onClick={()=>start('listen')}><Image src={talkoraAssets.julie.teaching} alt="" width={110} height={90}/><b>{t.listen}</b></button>
    <button type="button" className={s.speak} disabled={busy||!voice.available||state.finished} onClick={()=>start('practice')}><Image src={talkoraAssets.students.BOY} alt="" width={110} height={90}/><b>{t.speak}</b></button>
    <button type="button" className={s.act} disabled={busy||state.finished} aria-expanded={panel==='act'} onClick={()=>open('act')}><Image src={talkoraAssets.students.GIRL} alt="" width={110} height={90}/><b>{t.act}</b></button>
    <button type="button" className={s.try} disabled={busy||!voice.available||state.finished} onClick={()=>start('practice')}><span className={s.tileIcon} aria-hidden="true"><svg viewBox="0 0 70 70" fill="none"><rect x="16" y="10" width="40" height="52" rx="7" fill="#fff9df" stroke="#80592d" strokeWidth="3"/><rect x="26" y="6" width="20" height="10" rx="4" fill="#b9c3dc"/><path d="m23 28 5 5 9-10m-14 22 5 5 9-10" stroke="#4a9e39" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round"/><path d="M41 31h9m-9 17h9" stroke="#a4b6ba" strokeWidth="3" strokeLinecap="round"/></svg></span><b>{t.try}</b></button>
   </div>
   <div className={s.controls}>
    <button type="button" className={s.side} aria-expanded={panel==='journey'} disabled={busy} onClick={()=>open('journey')}><span aria-hidden="true">🗺️</span>{t.journey}</button>
    <div className={s.voiceArea}>
     {state.finished?<button type="button" className={s.voice} onClick={()=>go({type:'RESET'})}>{t.restart}</button>:<button type="button" className={s.voice} data-phase={voice.phase} disabled={!busy&&!voice.available} onClick={()=>busy?voice.stop():start('practice')}><span className={s.mic}><Mic/></span><span className={s.dockWave} aria-hidden="true">{[0,1,2,3,4,5,6].map(i=><i key={i} style={{animationDelay:(i*85)+'ms'}}/>)}</span><span className={s.voiceText} aria-live="polite"><strong>{!voice.available&&!busy?t.unavailable:t[voice.phase]}</strong><small>{busy?t.stop:t.speak}</small></span></button>}
     <div className={s.navigation}><button type="button" disabled={busy||(state.index===0&&!state.finished)} onClick={()=>go({type:'BACK'})}>‹ {t.previous}</button><span>{state.index+1} / {plan.sessions.length}</span>{!state.finished&&<button type="button" disabled={busy} onClick={()=>go({type:'NEXT'})}>{state.index===plan.sessions.length-1?t.finish:t.next} ›</button>}</div>
    </div>
    <button type="button" className={s.side} aria-expanded={panel==='practice'} disabled={busy} onClick={()=>open('practice')}><span aria-hidden="true">⭐</span>{t.rewards}</button>
   </div>
   {panel&&<aside className={s.panel} aria-label={panel==='journey'?t.journey:panel==='practice'?t.progress:panel==='settings'?t.settings:t.act}>
    <div className={s.panelTop}><h2>{panel==='journey'?t.journey:panel==='practice'?t.progress:panel==='settings'?t.settings:t.act}</h2><button type="button" aria-label={t.close} onClick={()=>setPanel(null)}>×</button></div>
    {panel==='journey'&&<ol className={s.sessionList}>{plan.sessions.map((item,i)=><li key={item.id}><button type="button" disabled={busy} aria-current={i===state.index?'step':undefined} onClick={()=>go({type:'JUMP',index:i})}><span>{i+1}. {item.titleText[locale]}</span><small>{practised.has(item.id)?t.completed:t.notCompleted}</small></button></li>)}</ol>}
    {panel==='practice'&&<><strong>{count} / {plan.sessions.length} {t.sessions}</strong><progress value={count} max={plan.sessions.length} aria-label={t.progress}/><p>{t.saved}</p></>}
    {panel==='settings'&&<><details><summary>{t.privacy}</summary><p>{t.notice}</p></details><button type="button" disabled={busy} onClick={()=>void logout()}>{t.logout}</button></>}
    {panel==='act'&&<><p>{step.instruction[locale]}</p>{visual&&<div className={s.objects}>{step.words.map(word=><button type="button" key={word} aria-label={word} aria-pressed={state.selected===word} onClick={()=>send({type:'SELECT',word})}><StoryProp word={word}/>{!step.recall&&!step.independent&&<b lang="en">{word}</b>}</button>)}</div>}{selected&&!step.recall&&!step.independent&&<p><strong lang="en">{selected.en}</strong>{locale!=='en'&&' · '+selected[locale]}</p>}{canShowModel(step)?<><button type="button" aria-expanded={state.support} onClick={()=>send({type:'SUPPORT'})}>{t.example}</button>{state.support&&<p lang="en">{step.model}</p>}</>:<p>{t.noModel}</p>}</>}
   </aside>}
  </section>
  <details className={s.privacy} open><summary>{t.privacy}</summary><p>{t.notice}</p></details>
 </main>
}
