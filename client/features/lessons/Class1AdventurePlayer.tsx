'use client'
import { useEffect, useReducer, useRef, useState, type ReactNode } from 'react'
import { useRouter } from 'next/navigation'
import type { StoryStep } from './story-state'
import Image from 'next/image'
import { useAuth } from '@/components/auth/auth-provider'
import { useLanguage } from '@/components/i18n/language-provider'
import { canShowModel, initialStoryState, storyTransition } from './story-state'
import { useStoryVoice, type HelloPractice, type GuidedClassroomState } from './use-story-voice'
import { LatencyReportButton } from '@/components/latency-report-button'
import { useClassroomDisplay } from './use-classroom-display'
import { JulieGardenActor } from './JulieGardenActor'
import s from './hello-cinematic.module.css'

const copy={
 en:{title:'Hello and Me',class:'Class 1 • Level 1',listen:'Listen',speak:'Speak',act:'Act',try:'Try',journey:'My Journey',rewards:'My Practice',settings:'Settings',close:'Close',previous:'Previous',next:'Next',finish:'Finish',restart:'Start again',sessions:'sessions practised',progress:'Your practice',privacy:'Voice privacy',notice:'Use a pretend name. Speech is processed by Sarvam, contextual replies by local Qwen, and spoken replies by Azure. Talkora saves practice status, not your recording or transcript.',logout:'Sign out',idle:'Tap to speak',loading:'Getting ready…',speaking:'Miss Julie is speaking',listening:'Your turn — speak!',thinking:'Listening to your answer…',feedback:'Great practice!',retry:'Try again',error:'Voice unavailable. Check your mic or connection.',unavailable:'Voice is not available right now.',stop:'Stop',example:'Example',pictures:'Explore the pictures',noModel:'Try this one on your own.',done:'Great speaking practice!',saved:'Practice is saved; this is not a final assessment.',completed:'Practised',notCompleted:'Not yet practised'},
 mr:{title:'नमस्कार आणि मी',class:'इयत्ता १ • स्तर १',listen:'ऐका',speak:'बोला',act:'करून पाहा',try:'प्रयत्न करा',journey:'माझा प्रवास',rewards:'माझा सराव',settings:'सेटिंग्ज',close:'बंद करा',previous:'मागे',next:'पुढे',finish:'पूर्ण करा',restart:'पुन्हा सुरू करा',sessions:'सराव झाले',progress:'तुमचा सराव',privacy:'आवाजाची माहिती',notice:'काल्पनिक नाव वापरा. आवाज Sarvam कडे, उत्तर स्थानिक Qwen कडे आणि बोलणारे उत्तर Azure द्वारे. Talkora आवाज किंवा मजकूर साठवत नाही; फक्त सरावाची नोंद ठेवतो.',logout:'बाहेर पडा',idle:'बोलण्यासाठी दाबा',loading:'तयारी सुरू आहे…',speaking:'मिस ज्युली बोलत आहेत',listening:'आता तुमची पाळी — बोला!',thinking:'उत्तर ऐकत आहोत…',feedback:'छान सराव!',retry:'पुन्हा प्रयत्न करा',error:'आवाज उपलब्ध नाही. माईक किंवा कनेक्शन तपासा.',unavailable:'सध्या आवाज उपलब्ध नाही.',stop:'थांबा',example:'उदाहरण',pictures:'चित्रे पाहा',noModel:'हा प्रयत्न स्वतः करा.',done:'छान बोलण्याचा सराव!',saved:'सराव जतन होतो; हे अंतिम मूल्यांकन नाही.',completed:'सराव झाला',notCompleted:'सराव बाकी'},
 hi:{title:'नमस्ते और मैं',class:'कक्षा १ • स्तर १',listen:'सुनो',speak:'बोलो',act:'करके देखो',try:'कोशिश करो',journey:'मेरा सफर',rewards:'मेरा अभ्यास',settings:'सेटिंग्स',close:'बंद करें',previous:'पीछे',next:'आगे',finish:'पूरा करें',restart:'फिर शुरू करें',sessions:'अभ्यास हुए',progress:'तुम्हारा अभ्यास',privacy:'आवाज़ की जानकारी',notice:'काल्पनिक नाम बोलो। आवाज़ Sarvam को, संवाद स्थानीय Qwen से और बोला गया उत्तर Azure से। Talkora ऑडियो या कथन सहेजता नहीं; केवल अभ्यास की स्थिति सहेजता है।',logout:'लॉग आउट',idle:'बोलने के लिए दबाओ',loading:'तैयारी हो रही है…',speaking:'मिस जूली बोल रही हैं',listening:'अब तुम्हारी बारी — बोलो!',thinking:'उत्तर सुन रहे हैं…',feedback:'बहुत अच्छा अभ्यास!',retry:'फिर कोशिश करो',error:'आवाज़ उपलब्ध नहीं। माइक या कनेक्शन जाँचें।',unavailable:'अभी आवाज़ उपलब्ध नहीं है।',stop:'रोकें',example:'उदाहरण',pictures:'चित्रों को देखो',noModel:'यह कोशिश खुद करो।',done:'बहुत अच्छा बोलने का अभ्यास!',saved:'अभ्यास सहेजा जाता है; यह अंतिम मूल्यांकन नहीं है।',completed:'अभ्यास हुआ',notCompleted:'अभ्यास बाकी'}
} as const

type Localized = Readonly<Record<'en'|'hi'|'mr',string>>
export type Class1AdventurePlan = Readonly<{levelId:string; sessions:readonly (StoryStep & {titleText:Localized;instruction:Localized})[];vocabulary:readonly (Localized & {en:string})[]}>
export type Class1AdventurePresentation = Readonly<{title:Localized;gradeLevel:Localized;backdrop:string|null;artId:string;showWordCards?:boolean;renderWord:(word:string)=>ReactNode;wordAccent?:(word:string)=>string|undefined}>
const navigationCopy={en:{sessions:'Lesson activities',allLevels:'My Journey',start:'Tap to listen and speak',listening:'Speak now',selectPicture:'Picture',home:'Back to the learning map'},hi:{sessions:'पाठ के अभ्यास',allLevels:'मेरा सफर',start:'सुनने और बोलने के लिए दबाओ',listening:'अब बोलो',selectPicture:'चित्र',home:'सीखने के नक्शे पर लौटें'},mr:{sessions:'पाठाचे उपक्रम',allLevels:'माझा प्रवास',start:'ऐकण्यासाठी आणि बोलण्यासाठी दाबा',listening:'आता बोला',selectPicture:'चित्र',home:'शिकण्याच्या नकाशावर परत जा'}} as const
const sceneCopy={en:{lesson:'Lesson',activities:'Today’s activities',understands:'Understands English · हिंदी · मराठी',helper:'Auto language help',start:'Start speaking',return:'Listen, practise, and speak English',art:'Lesson artwork is unavailable.',reply:'Julie is speaking'},hi:{lesson:'पाठ',activities:'आज की गतिविधियाँ',understands:'English · हिंदी · मराठी',helper:'स्वचालित भाषा सहायता',start:'बोलना शुरू करो',return:'सुनो, अभ्यास करो और अंग्रेज़ी बोलो',art:'पाठ का चित्र उपलब्ध नहीं है।',reply:'जूली बोल रही हैं'},mr:{lesson:'पाठ',activities:'आजचे उपक्रम',understands:'English · हिंदी · मराठी',helper:'स्वयंचलित भाषा मदत',start:'बोलायला सुरुवात करा',return:'ऐका, सराव करा आणि इंग्रजी बोला',art:'पाठाचे चित्र उपलब्ध नाही.',reply:'ज्युली बोलत आहेत'}} as const
const replyLanguages={en:'English',hi:'हिंदी',mr:'मराठी'} as const
function ActivityIcon({kind}:{kind:'listen'|'speak'|'act'|'try'}){return <svg className={s.activityIcon} viewBox="0 0 96 96" fill="none" aria-hidden="true" strokeLinecap="round" strokeLinejoin="round">{kind==='listen'?<><path d="M19 52V43a29 29 0 0 1 58 0v9" stroke="#5148c8" strokeWidth="11"/><path d="M19 44a29 29 0 0 1 58 0" stroke="#c7b9ff" strokeWidth="4"/><rect x="11" y="44" width="22" height="33" rx="11" fill="#6555e8" stroke="#4430a6" strokeWidth="3"/><rect x="63" y="44" width="22" height="33" rx="11" fill="#6555e8" stroke="#4430a6" strokeWidth="3"/><path d="M20 51v15m52-15v15" stroke="#e8ddff" strokeWidth="4"/></>:kind==='speak'?<><rect x="33" y="12" width="30" height="48" rx="15" transform="rotate(20 48 36)" fill="#8950d9" stroke="#5530a5" strokeWidth="4"/><path d="M32 44a22 22 0 0 0 40 14M47 71v13m-13 0h28" stroke="#5f3eb5" strokeWidth="7"/><path d="m42 22 13 5m-16 5 13 5" stroke="#e7caff" strokeWidth="3"/></>:kind==='act'?<><rect x="17" y="36" width="62" height="44" rx="8" fill="#41415e" stroke="#25263f" strokeWidth="4"/><path d="m17 36-3-15 60-12 4 15Z" fill="#41415e" stroke="#25263f" strokeWidth="3"/><path d="m25 20 10 13m10-17 10 13m10-17 9 11" stroke="#fff1bf" strokeWidth="7"/><path d="m42 48 18 11-18 11Z" fill="#ffcd48"/></>:<><circle cx="46" cy="49" r="34" fill="#fff4f9" stroke="#a74cc3" strokeWidth="6"/><circle cx="46" cy="49" r="23" fill="#ed70bd"/><circle cx="46" cy="49" r="11" fill="#fff4f9"/><path d="m47 49 34-34" stroke="#ffbc41" strokeWidth="8"/><path d="m81 4 2 10 10 3-8 6-10-1-1-10Z" fill="#ffdf6a" stroke="#c9871b" strokeWidth="2"/></>}</svg>}
function Mic(){return <svg viewBox="0 0 40 40" width="40" height="40" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" aria-hidden="true"><rect x="15" y="4" width="10" height="21" rx="5"/><path d="M10 19a10 10 0 0 0 20 0M20 29v6M15 35h10"/></svg>}
/** Shared presentation; the server must authorize each new lesson before it can use the student voice runtime. */
export function Class1AdventurePlayer({plan,presentation,initialPractice,initialGuidedState,visualPreview=false,autoStart=false,runMode='learning',onReplayStart}:{plan:Class1AdventurePlan;presentation:Class1AdventurePresentation;initialPractice?:HelloPractice;initialGuidedState?:GuidedClassroomState;visualPreview?:boolean;autoStart?:boolean;runMode?:'learning'|'replay';onReplayStart?:()=>void}){
 const router=useRouter()
 const display=useClassroomDisplay(!visualPreview)
 const {locale,setLocale}=useLanguage()
 const {logout}=useAuth()
 const t=copy[locale]
 const design=sceneCopy[locale]
 const nav=navigationCopy[locale]
 const previewNotice={en:'Staff draft preview · no audio or saved practice',hi:'शिक्षक पूर्वावलोकन · आवाज़ या प्रगति दर्ज नहीं',mr:'शिक्षक नमुना · आवाज किंवा सराव नोंद नाही'}[locale]
 const [practice,setPractice]=useState(initialPractice)
 const [state,send]=useReducer((old:typeof initialStoryState,event:Parameters<typeof storyTransition>[1])=>storyTransition(old,event,plan.sessions),{...initialStoryState,index:Math.max(0,plan.sessions.findIndex(step=>step.id===initialPractice?.nextSessionId)),finished:!visualPreview&&!!initialPractice&&initialPractice.nextSessionId===null&&plan.sessions.every(step=>initialPractice.practisedSessionIds.includes(step.id))})
 const [panel,setPanel]=useState<'journey'|'practice'|'settings'|'act'|null>(null)
 const [artFailed,setArtFailed]=useState(false)
 const [guidedState,setGuidedState]=useState<GuidedClassroomState|null>(initialGuidedState??null)
 const backdrop=presentation.backdrop
 const microStep=guidedState?.step
 const currentIndex=microStep?Math.max(0,plan.sessions.findIndex(s=>s.id===microStep.sessionId)):guidedState?plan.sessions.length-1:state.index
 const step=plan.sessions[currentIndex]
 const voiceId=microStep?.id??step.id
 const finished=guidedState?guidedState.step===null:state.finished
 const replayMode=!visualPreview&&runMode==='replay'
 const [replayBusy,setReplayBusy]=useState(false)
 // Starting spoken support follows the chosen language; detected speech can switch it automatically.
 const voice=useStoryVoice(voiceId,locale,'student',setPractice,!visualPreview&&(!guidedState||!!microStep),!visualPreview,!!microStep,setGuidedState,undefined,0,replayMode?'replay':'learning')
 const startReplay=async()=>{
  if(visualPreview||replayBusy)return
  pause();setReplayBusy(true)
  try{
   const state=await voice.restartReplay()
   if(state){
    startedFor.current=null;manualIntent.current=false;setGuidedState(state);onReplayStart?.()
    if(!replayMode){
     const url=new URL(window.location.href);url.searchParams.set('mode','replay')
     router.replace(url.pathname+url.search)
    }
   }
  }finally{setReplayBusy(false)}
 }
 const [running,setRunning]=useState(false)
 const startedFor=useRef<string|null>(null)
 const permissionChecked=useRef(false)
 const manualIntent=useRef(false)
 const [hasStarted,setHasStarted]=useState(false)
 const busy=['loading','speaking','listening','thinking'].includes(voice.phase)
 const practised=new Set(guidedState?.practisedSessionIds??practice?.practisedSessionIds??[])
 const pictureWords=microStep?(microStep.cue==='school-objects'?['book','bag']:microStep.cue?[microStep.cue]:[]):step.words
 const hidePictureLabels=microStep?microStep.independent:step.recall||step.independent
 const count=plan.sessions.filter(item=>practised.has(item.id)).length
 const visual=presentation.showWordCards===true||step.module==='visual_vocabulary'||step.module==='assessment'
 const point=microStep?microStep.gesture==='pointing'&&voice.messageKind!=='feedback':visual&&!busy&&!finished&&(visualPreview?panel==='act':!running)
 const activeColour=!hidePictureLabels&&pictureWords.length===1?presentation.wordAccent?.(pictureWords[0]):undefined
 const selected=plan.vocabulary.find(word=>word.en===state.selected)
 const go=(event:Parameters<typeof storyTransition>[1])=>{if(busy)return;voice.stop();setPanel(null);send(event)}
 const start=(mode:'practice'|'listen')=>{if(busy||!voice.available||finished)return;setPanel(null);void voice.start(mode)}
 const pause=()=>{manualIntent.current=true;setRunning(false);startedFor.current=null;voice.stop()}
 const resume=()=>{
  if(visualPreview||finished)return
  manualIntent.current=true;setHasStarted(true);setPanel(null);setRunning(true)
  if(!voice.available){startedFor.current=null;voice.recheck();return}
  startedFor.current=voiceId
  void voice.start('practice',!microStep||microStep.listenAfter)
  display.enterOnStart()
 }
 const open=(next:typeof panel)=>{if(!visualPreview&&next)pause();setPanel(old=>old===next?null:next)}
 // The school device can auto-start after PIN if microphone permission was
 // previously granted. A browser permission/autoplay restriction needs one
 // explicit adult/student start; subsequent turns never request a button tap.
 useEffect(()=>{
  if(visualPreview||permissionChecked.current||!voice.available||finished)return
  let active=true
  if(autoStart&&!navigator.permissions){
   permissionChecked.current=true
   if(!manualIntent.current&&!document.hidden){setHasStarted(true);setRunning(true)}
   return
  }
  if(navigator.permissions)void navigator.permissions.query({name:'microphone' as PermissionName}).then(result=>{
   if(!active)return
   permissionChecked.current=true
   if(!manualIntent.current&&(result.state==='granted'||autoStart)&&!document.hidden){setHasStarted(true);setRunning(true)}
  }).catch(()=>{if(active){permissionChecked.current=true;if(autoStart&&!manualIntent.current&&!document.hidden){setHasStarted(true);setRunning(true)}}})
  return ()=>{active=false}
 },[visualPreview,voice.available,autoStart,finished])
 useEffect(()=>{
  if(visualPreview||!running||finished||!voice.available||voice.phase!=='idle'||startedFor.current===voiceId||document.hidden)return
  startedFor.current=voiceId
  void voice.start('practice',false)
 },[visualPreview,running,finished,voiceId,voice.available,voice.phase])
 useEffect(()=>{
  if(guidedState||!running||visualPreview||voice.completedSession!==step.id||voice.phase!=='feedback'||finished)return
  const timer=window.setTimeout(()=>{
   if(document.hidden)return
   if(state.index===plan.sessions.length-1)setRunning(false)
   go({type:'NEXT'})
  },650)
  return ()=>window.clearTimeout(timer)
 },[guidedState,running,visualPreview,voice.completedSession,voice.phase,step.id,finished,state.index])
 useEffect(()=>{
  if(running&&(voice.phase==='retry'||voice.phase==='error'||voice.availabilityFailed)){setRunning(false);startedFor.current=null}
 },[running,voice.phase,voice.availabilityFailed])
 useEffect(()=>{
  const halt=()=>{manualIntent.current=true;setRunning(false);startedFor.current=null}
  const hidden=()=>{if(document.hidden)halt()}
  document.addEventListener('visibilitychange',hidden)
  window.addEventListener('talkora:auth-invalidated',halt)
  window.addEventListener('pagehide',halt)
  return ()=>{document.removeEventListener('visibilitychange',hidden);window.removeEventListener('talkora:auth-invalidated',halt);window.removeEventListener('pagehide',halt)}
 },[])
 useEffect(()=>{if(guidedState&&finished)setRunning(false)},[guidedState,finished])
 const handsFreeCopy={
  en:{begin:'Start lesson',resume:'Resume lesson',pause:'Pause lesson',ready:'Ready to learn?',listen:'Listen to Miss Julie',speak:'Your turn. Speak now!',think:'Miss Julie is thinking…',nice:'Great job!',retry:'Ask your teacher for help, or try again.',error:'Check sound and microphone, then resume.',paused:'Lesson paused',picture:'Look and say',map:'My Journey'},
  hi:{begin:'पाठ शुरू करो',resume:'पाठ फिर शुरू करो',pause:'पाठ रोकें',ready:'सीखने को तैयार?',listen:'मिस जूली को सुनो',speak:'अब तुम्हारी बारी है!',think:'मिस जूली सोच रही हैं…',nice:'बहुत अच्छा!',retry:'शिक्षक से मदद लो या फिर कोशिश करो।',error:'आवाज़ और माइक जाँचो।',paused:'पाठ रुका है',picture:'देखो और बोलो',map:'मेरा सफर'},
  mr:{begin:'पाठ सुरू करा',resume:'पाठ पुन्हा सुरू करा',pause:'पाठ थांबवा',ready:'शिकायला तयार?',listen:'मिस ज्युलींना ऐका',speak:'आता तुमची पाळी!',think:'मिस ज्युली विचार करत आहेत…',nice:'छान!',retry:'शिक्षकांची मदत घ्या किंवा पुन्हा प्रयत्न करा.',error:'आवाज आणि माईक तपासा.',paused:'पाठ थांबला',picture:'पाहा आणि बोला',map:'माझा प्रवास'}
 }[locale]
 const phaseLabel=voice.availabilityFailed?handsFreeCopy.error:voice.phase==='listening'?handsFreeCopy.speak:voice.phase==='speaking'?handsFreeCopy.listen:voice.phase==='loading'||voice.phase==='thinking'?handsFreeCopy.think:voice.phase==='feedback'?handsFreeCopy.nice:voice.phase==='retry'?handsFreeCopy.retry:voice.phase==='error'?handsFreeCopy.error:running?handsFreeCopy.ready:hasStarted?handsFreeCopy.paused:handsFreeCopy.ready
 const dialogue=voice.message||microStep?.text||step.instruction.en
 const showSupport=!microStep&&locale!=='en'&&!voice.messageKind
 return <main ref={display.root} className={s.world} data-immersive={!visualPreview} data-fullscreen={display.fullscreen} lang={locale}>
  <section className={s.stage} data-art={artFailed?'unavailable':presentation.artId} data-lesson-level={plan.levelId} data-run-mode={replayMode?'replay':'learning'} data-visual-preview={visualPreview} data-hands-free={!visualPreview} data-running={running} data-session-id={step.id} data-guided-step={microStep?.id} data-guided-kind={microStep?.kind} data-spoken-active={voice.activeSpokenLocale} data-classroom-mode={voice.classroomMode??'checking'} data-teaching-source={voice.teachingSource??'none'} data-phase={voice.phase} aria-label={presentation.title[locale]}>
   {!artFailed&&backdrop&&<Image className={s.backdrop} src={backdrop} alt="" fill sizes="100vw" unoptimized onError={()=>setArtFailed(true)} priority/>}
   {visualPreview&&<p className={s.previewNotice} role="status">{previewNotice}</p>}
   {artFailed&&<p className={s.artWarning} role="status">{design.art}</p>}
   <div className={s.magic} aria-hidden="true">{[0,1,2,3,4,5,6,7].map(i=><i key={i} style={{left:(24+(i*11)%48)+'%',top:(18+(i*17)%57)+'%',animationDelay:(i*.42)+'s'}}>✦</i>)}</div>
   <header className={s.hud}>
    <strong className={s.brand}><span aria-hidden="true">✦</span> Talkora</strong>
    <span className={s.pill}><span aria-hidden="true">✦</span> {presentation.gradeLevel[locale]}</span>
    <h1 className={s.lessonTitle}>{presentation.title[locale]}</h1>
    <span className={`${s.pill} ${s.progressPill}`}><span>{visualPreview?state.index+1:count} / {plan.sessions.length} {visualPreview?nav.sessions:t.sessions}</span><span className={s.progressDots} aria-hidden="true">{plan.sessions.map((item,i)=><i key={item.id} data-saved={practised.has(item.id)} data-current={i===currentIndex}/>)}</span><progress value={visualPreview?state.index+1:count} max={plan.sessions.length} aria-label={visualPreview?nav.sessions:t.progress}/></span>
    <span className={`${s.pill} ${s.languagePill}`}><span aria-hidden="true">◈</span> {visualPreview?previewNotice:replayMode?({en:'Practice Replay · Saved progress safe',hi:'अभ्यास रीप्ले · प्रगति सुरक्षित',mr:'सराव रीप्ले · प्रगती सुरक्षित'}[locale]):design.understands}</span>
    {!visualPreview&&<button type="button" className={s.settings} data-classroom-fullscreen aria-label={display.fullscreen?({en:'Exit fullscreen',hi:'पूर्ण स्क्रीन से बाहर निकलें',mr:'पूर्ण स्क्रीन बंद करा'}[locale]):({en:'Enter fullscreen',hi:'पूर्ण स्क्रीन',mr:'पूर्ण स्क्रीन'}[locale])} aria-pressed={display.fullscreen} onClick={()=>void display.toggle()}><svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">{display.fullscreen?<path d="M3 9h6V3m12 6h-6V3M3 15h6v6m12-6h-6v6"/>:<path d="M9 3H3v6m12-6h6v6M3 15v6h6m12-6v6h-6"/>}</svg></button>}
    <button type="button" className={s.settings} aria-label={t.settings} aria-expanded={panel==='settings'} onClick={()=>open('settings')}><span aria-hidden="true">⚙</span></button>
   </header>
   {!visualPreview&&<div className={s.rotateHint} data-rotate-hint role="status"><span aria-hidden="true">↻</span> {({en:'Turn your phone sideways for the big classroom.',hi:'बड़ी कक्षा के लिए फोन आड़ा करें।',mr:'मोठ्या वर्गासाठी फोन आडवा करा.'}[locale])}</div>}
   <div className={s.chalk}><small>{design.lesson}</small><p>{step.titleText[locale]}</p></div>
   <div className={s.teacher}><span className={s.teacherAura} aria-hidden="true"/><JulieGardenActor phase={voice.phase} pointing={point} teachingGesture={voice.messageKind==='prompt'?microStep?.gesture:undefined} coloursChoreography={plan.levelId==='spoken-v2-g01-l02'} activeColour={activeColour} faceRig={voice.guidedProgressive&&voice.messageKind==='feedback'&&process.env.NEXT_PUBLIC_TALKORA_JULIE_FACE_RIG_ENABLED==='true'}/></div>
   <div className={s.bubble} data-phase={voice.phase}>
    <div className={s.bubbleName}><span lang="en">✦ Miss Julie</span><span className={s.autoHelp}>{visualPreview?'':design.helper}</span><span className={s.waves} aria-hidden="true">{[0,1,2,3,4].map(i=><i key={i} style={{animationDelay:i*90+'ms'}}/>)}</span></div>
    <div className={s.dialogue} role="status" aria-live="polite" aria-atomic="true">{voice.messageKind&&<span className={s.replyLanguage} lang={voice.messageLocale}>{replyLanguages[voice.messageLocale]}</span>}<p lang={finished?locale:voice.message?voice.messageLocale:'en'}>{finished?(replayMode?({en:'Replay complete! Your saved progress is safe.',hi:'रीप्ले पूरा हुआ! तुम्हारी सहेजी गई प्रगति सुरक्षित है।',mr:'रीप्ले पूर्ण झाले! तुमची जतन केलेली प्रगती सुरक्षित आहे.'}[locale]):t.done):dialogue}</p>{!finished&&showSupport&&<small lang={locale}>{step.instruction[locale]}</small>}{!finished&&voice.englishReturn&&<span className={s.englishReturn} lang="en">{voice.englishReturn}</span>}{finished&&<small>{visualPreview?previewNotice:replayMode?({en:'No duplicate rewards were added.',hi:'कोई अतिरिक्त इनाम दोबारा नहीं जोड़ा गया।',mr:'कोणतेही दुप्पट बक्षीस जोडलेले नाही.'}[locale]):t.saved}</small>}{!visualPreview&&finished&&guidedState&&guidedState.cursor===guidedState.total&&['spoken-v2-g01-l01','spoken-v2-g01-l02'].includes(plan.levelId)&&<div style={{display:'flex',flexWrap:'wrap',gap:'0.5rem',marginTop:'0.5rem'}}><button type="button" className={s.flowControl} data-replay-level disabled={replayBusy} onClick={()=>void startReplay()}>{({en:'Replay from beginning',hi:'शुरू से फिर खेलो',mr:'सुरुवातीपासून पुन्हा खेळा'})[locale]}</button><button type="button" className={s.flowControl} data-next-approved-level onClick={()=>{pause();router.push('/student/continue')}}>{({en:'Continue to next lesson',hi:'अगले पाठ पर चलो',mr:'पुढील पाठाकडे चला'})[locale]}</button><button type="button" className={s.flowControl} data-back-to-map onClick={()=>{pause();router.push('/student/levels')}}>{nav.allLevels}</button></div>}</div>
   </div>
   <div className={s.boardHeading}>{visualPreview?design.activities:handsFreeCopy.picture}</div>
   {visualPreview?<div className={s.board} data-phase={voice.phase}>
    <button type="button" className={s.listen} disabled={busy||!voice.available||finished} onClick={()=>start('listen')}><ActivityIcon kind="listen"/><b>{t.listen}</b></button>
    <button type="button" className={s.speak} disabled={busy||!voice.available||finished} onClick={()=>start('practice')}><ActivityIcon kind="speak"/><b>{t.speak}</b></button>
    <button type="button" className={s.act} data-activity="act" disabled={busy||finished} aria-expanded={panel==='act'} onClick={()=>open('act')}><ActivityIcon kind="act"/><b>{t.act}</b></button>
    <button type="button" className={s.try} disabled={busy||!voice.available||finished} onClick={()=>start('practice')}><ActivityIcon kind="try"/><b>{t.try}</b></button>
   </div>:<div className={s.autoPictures} data-automatic-pictures data-phase={voice.phase}>{pictureWords.map((word,i)=><div key={word} className={s.autoPicture} aria-label={hidePictureLabels?`${nav.selectPicture} ${i+1}`:word}>{presentation.renderWord(word)}{!hidePictureLabels&&<b lang="en">{word}</b>}</div>)}</div>}
   <div className={s.controls}>
    <button type="button" className={s.side} data-journey-map onClick={()=>{pause();router.push(visualPreview?'/school/curriculum-map?curriculum=spoken-v2':'/student/levels')}}><span aria-hidden="true">🗺️</span>{nav.allLevels}</button>
    <div className={s.voiceArea}>
     {!visualPreview?<><div className={s.voice} data-phase={voice.phase} role="status" aria-live="polite"><span className={s.mic}><Mic/></span><span className={s.voiceText}><strong>{finished?t.done:phaseLabel}</strong>{voice.acousticListening&&<small data-acoustic-monitor>{({en:'Voice interruption microphone on',hi:'बीच में बोलने का माइक्रोफ़ोन चालू है',mr:'मध्ये बोलण्याचा मायक्रोफोन चालू आहे'})[locale]}</small>}<small data-active-spoken-language>{({en:'Auto · English',hi:'Auto · हिन्दी',mr:'Auto · मराठी'}[voice.activeSpokenLocale])}</small></span></div>{!finished&&(running?<button className={s.flowControl} type="button" data-pause-lesson aria-label={handsFreeCopy.pause} onClick={pause}>Ⅱ</button>:<button className={s.flowControl} type="button" data-start-lesson disabled={(!voice.available&&!voice.availabilityFailed)||!!panel} onClick={resume}>▶ {hasStarted?handsFreeCopy.resume:handsFreeCopy.begin}</button>)}{running&&voice.canInterrupt&&<button className={s.flowControl} type="button" data-interrupt-feedback onClick={voice.interrupt}>{({en:'My turn',hi:'मेरी बारी',mr:'माझी पाळी'})[locale]}</button>}<span className={s.flowProgress}>{guidedState?Math.min(guidedState.cursor+1,guidedState.total):state.index+1} / {guidedState?.total??plan.sessions.length}</span></>:<>{finished?<button type="button" className={s.voice} onClick={()=>go({type:'RESET'})}>{t.restart}</button>:<button type="button" className={s.voice} data-phase={voice.phase} disabled={!busy&&!voice.available} onClick={()=>busy?voice.stop():start('practice')}><span className={s.mic}><Mic/></span><span className={s.dockWave} aria-hidden="true">{[0,1,2,3,4,5,6].map(i=><i key={i} style={{animationDelay:(i*85)+'ms'}}/>)}</span><span className={s.voiceText} aria-live="polite"><strong>{visualPreview?previewNotice:!voice.available&&!busy?t.unavailable:voice.phase==='idle'?nav.start:voice.phase==='listening'?nav.listening:t[voice.phase]}</strong>{!visualPreview&&<small>{busy?t.stop:voice.phase==='idle'?t.speak:design.start}</small>}</span></button>}
     <p className={s.voiceGuide}>{visualPreview?previewNotice:design.return}</p>
     <div className={s.navigation}><button type="button" disabled={busy||(state.index===0&&!finished)} onClick={()=>go({type:'BACK'})}>‹ {t.previous}</button><span>{state.index+1} / {plan.sessions.length}</span>{!finished&&<button type="button" disabled={busy} onClick={()=>go({type:'NEXT'})}>{state.index===plan.sessions.length-1?t.finish:t.next} ›</button>}</div></>}
    </div>
    <div className={s.sideActions} hidden={!visualPreview}><button type="button" className={s.side} data-lesson-activities aria-expanded={panel==='journey'} disabled={busy} onClick={()=>open('journey')}><span aria-hidden="true">📚</span>{nav.sessions}</button><button type="button" className={s.side} aria-expanded={panel==='practice'} disabled={busy} onClick={()=>open('practice')}><span aria-hidden="true">⭐</span>{t.rewards}</button></div>
   </div>
   {panel&&<aside className={s.panel} aria-label={panel==='journey'?nav.sessions:panel==='practice'?t.progress:panel==='settings'?t.settings:t.act}>
    <div className={s.panelTop}><h2>{panel==='journey'?nav.sessions:panel==='practice'?t.progress:panel==='settings'?t.settings:t.act}</h2><button type="button" aria-label={t.close} onClick={()=>setPanel(null)}>×</button></div>
    {panel==='journey'&&<ol className={s.sessionList}>{plan.sessions.map((item,i)=><li key={item.id}><button type="button" disabled={busy||!!guidedState} data-session-target={item.id} aria-current={i===currentIndex?'step':undefined} onClick={()=>go({type:'JUMP',index:i})}><span className={s.sessionNumber} aria-hidden="true">{practised.has(item.id)?'✓':i+1}</span><span>{item.titleText[locale]}</span><small>{visualPreview?'':practised.has(item.id)?t.completed:t.notCompleted}</small></button></li>)}</ol>}
    {panel==='practice'&&(visualPreview?<p>{previewNotice}</p>:<><strong>{count} / {plan.sessions.length} {t.sessions}</strong><progress value={count} max={plan.sessions.length} aria-label={t.progress}/><p>{t.saved}</p></>)}
    {panel==='settings'&&<>{!visualPreview&&<><p>{handsFreeCopy.paused}</p>{voice.guidedProgressive&&process.env.NEXT_PUBLIC_TALKORA_ACOUSTIC_BARGE_IN_ENABLED==='true'&&<label><input type="checkbox" checked={voice.acousticEnabled} onChange={voice.toggleAcoustic}/>{({en:'Allow voice interruptions (supervised test). Microphone listens locally during optional teacher replies.',hi:'शिक्षक की देखरेख में बीच में बोलने दें। वैकल्पिक उत्तर के दौरान माइक्रोफ़ोन केवल स्थानीय रूप से सुनता है।',mr:'शिक्षकांच्या देखरेखीखाली मध्ये बोलू द्या. ऐच्छिक उत्तरादरम्यान मायक्रोफोन स्थानिकरीत्या ऐकतो.'})[locale]}</label>}<p data-classroom-runtime>{voice.classroomMode==='guided'?(voice.conversationConfigured?'Guided AI classroom · Qwen configured':'Guided classroom · Qwen not configured'):voice.classroomMode==='legacy'?'Legacy classroom · guided Qwen is not enabled for this student':'Checking classroom connection…'}</p>{voice.teachingSource&&<p data-last-teaching-source>Last response: {voice.teachingSource}</p>}<label>{({en:'Starting teaching language (spoken audio)',hi:'शिक्षण की शुरुआती भाषा (आवाज़)',mr:'शिकवण्याची सुरुवातीची भाषा (आवाज)'}[locale])}<select data-spoken-language value={locale} onChange={e=>{const next=e.target.value;if(next==='en'||next==='hi'||next==='mr'){startedFor.current=null;setLocale(next)}}}><option value="en">English</option><option value="hi">हिन्दी</option><option value="mr">मराठी</option></select></label><p>{({en:'Automatic voice switching is always on. Speak English, Hindi or Marathi to change Julie’s spoken language. English examples stay in English.',hi:'आवाज़ की भाषा अपने आप बदलती है। अंग्रेज़ी, हिन्दी या मराठी बोलो। अंग्रेज़ी उदाहरण अंग्रेज़ी में ही रहेंगे।',mr:'आवाजाची भाषा आपोआप बदलते. इंग्रजी, हिंदी किंवा मराठी बोला. इंग्रजी उदाहरणे इंग्रजीतच राहतील.'}[locale])}</p>{display.failed&&<p role="status">{({en:'Fullscreen is unavailable in this browser. Rotate your phone or use the browser fullscreen option.',hi:'इस ब्राउज़र में पूर्ण स्क्रीन उपलब्ध नहीं है। फोन आड़ा करें।',mr:'या ब्राउझरमध्ये पूर्ण स्क्रीन उपलब्ध नाही. फोन आडवा करा.'}[locale])}</p>}</>}<details><summary>{t.privacy}</summary><p>{visualPreview?previewNotice:t.notice}</p></details><button type="button" disabled={busy} onClick={()=>void logout()}>{t.logout}</button></>}
    {panel==='act'&&<><p>{step.instruction[locale]}</p>{visual&&<div className={s.objects}>{step.words.map((word,i)=><button type="button" key={word} aria-label={step.recall||step.independent?`${nav.selectPicture} ${i+1}`:word} aria-pressed={state.selected===word} onClick={()=>send({type:'SELECT',word})}>{presentation.renderWord(word)}{!step.recall&&!step.independent&&<b lang="en">{word}</b>}</button>)}</div>}{selected&&!step.recall&&!step.independent&&<p><strong lang="en">{selected.en}</strong>{locale!=='en'&&' · '+selected[locale]}</p>}{canShowModel(step)?<><button type="button" aria-expanded={state.support} onClick={()=>send({type:'SUPPORT'})}>{t.example}</button>{state.support&&<p lang="en">{step.model}</p>}</>:<p>{t.noModel}</p>}</>}
   </aside>}
  {!visualPreview&&<LatencyReportButton/>}
  </section>
  <details className={s.privacy}><summary>{t.privacy}</summary><p>{visualPreview?previewNotice:t.notice}</p></details>
 </main>
}
