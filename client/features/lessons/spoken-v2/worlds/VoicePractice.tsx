'use client'
import { useEffect } from 'react'
import { useStoryVoice, type StoryVoicePhase, type StoryVoiceAudience, type HelloPractice } from '../runtime/use-story-voice'
import type { AppLocale } from '@/components/i18n/language-provider'
import styles from './hello-and-me.module.css'
const copy={
 en:{start:'Start speaking test',stop:'Stop',notice:'Educator test only. Use a pretend name. Audio goes to Sarvam; live speech uses Azure. Talkora does not save this test recording or grade it.',off:'Live voice test is not enabled.',idle:'Listen • Speak • Try',loading:'Getting ready…',speaking:'Miss Julie is speaking',listening:'Your turn — speak now!',thinking:'Listening to your answer…',feedback:'Practice complete',retry:'Let’s try again',error:'Voice unavailable. Check mic or connection and retry.'},
 mr:{start:'बोलण्याची चाचणी सुरू करा',stop:'थांबा',notice:'फक्त शिक्षकांची चाचणी. काल्पनिक नाव वापरा. आवाज Sarvam कडे व थेट उत्तर Azure द्वारे. Talkora हा चाचणीचा आवाज साठवत नाही किंवा गुण देत नाही.',off:'आवाजाची चाचणी सुरू नाही.',idle:'ऐका • बोला • प्रयत्न करा',loading:'तयारी सुरू आहे…',speaking:'मिस ज्युली बोलत आहेत',listening:'आता तुमची पाळी — बोला!',thinking:'उत्तर तपासत आहोत…',feedback:'सराव पूर्ण',retry:'पुन्हा प्रयत्न करूया',error:'आवाज उपलब्ध नाही. माईक किंवा कनेक्शन तपासा.'},
 hi:{start:'बोलने की जाँच शुरू करें',stop:'रोकें',notice:'केवल शिक्षक परीक्षण। काल्पनिक नाम लें। ऑडियो Sarvam को और लाइव आवाज़ Azure से। Talkora यह परीक्षण रिकॉर्डिंग नहीं सहेजता या अंक नहीं देता।',off:'आवाज़ की जाँच चालू नहीं है।',idle:'सुनो • बोलो • कोशिश करो',loading:'तैयारी हो रही है…',speaking:'मिस जूली बोल रही हैं',listening:'अब तुम्हारी बारी — बोलो!',thinking:'उत्तर सुन रहे हैं…',feedback:'अभ्यास पूरा',retry:'फिर कोशिश करें',error:'आवाज़ उपलब्ध नहीं। माइक या कनेक्शन जाँचें।'}
} as const
export function VoicePractice({sessionId,locale,onPhase,audience='staff',onPractice}:{sessionId:string;locale:AppLocale;onPhase:(phase:StoryVoicePhase)=>void;audience?:StoryVoiceAudience;onPractice?:(practice:HelloPractice)=>void}){
 const v=useStoryVoice(sessionId,locale,audience,onPractice)
 const t=copy[locale]
 const busy=['loading','speaking','listening','thinking'].includes(v.phase)
 useEffect(()=>{onPhase(v.phase)},[v.phase,onPhase])
 useEffect(()=>()=>onPhase('idle'),[onPhase])
 return <section className={styles.voicePractice} data-phase={v.phase}>
  <div className={styles.voiceAvatar} aria-hidden="true"><svg className={styles.voiceGlyph} width="36" height="36" viewBox="0 0 40 40" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round"><rect x="15" y="4" width="10" height="21" rx="5"/><path d="M10 19a10 10 0 0 0 20 0M20 29v6M15 35h10"/></svg><span className={styles.voicePulse} data-listening={v.phase==='listening'}>●</span></div>
  <div className={styles.voiceContent}><div className={styles.voiceStatus}><strong role="status">{t[v.phase]}</strong><span className={styles.soundBars} aria-hidden="true">{[0,1,2,3,4].map(i=><i key={i} style={{animationDelay:(i*80)+'ms'}}/>)}</span></div>{v.message&&<p>{v.message}</p>}{!v.available&&<small>{t.off}</small>}<div>{v.available&&!busy&&<button type="button" onClick={()=>void v.start()}>{audience==='student'?(locale==='mr'?'बोलायला सुरुवात करा':locale==='hi'?'बोलना शुरू करो':'Start speaking'):t.start}</button>}{busy&&<button type="button" onClick={v.stop}>{t.stop}</button>}</div><details className={styles.voiceDisclosure} open={v.phase==='idle'}><summary>{locale==='mr'?'आवाजाची माहिती':locale==='hi'?'आवाज़ की जानकारी':'Voice test privacy'}</summary><small>{audience==='student'?(locale==='mr'?'काल्पनिक नाव वापरा. आवाज Sarvam कडे आणि उत्तर Azure द्वारे. Talkora आवाज किंवा मजकूर साठवत नाही; फक्त सरावाची नोंद ठेवतो.':locale==='hi'?'काल्पनिक नाम बोलो। आवाज़ Sarvam को और उत्तर Azure से। Talkora ऑडियो या कथन सहेजता नहीं; केवल अभ्यास की स्थिति सहेजता है।':'Use a pretend name. Speech is processed by Sarvam and replies use Azure. Talkora saves practice status, not your recording or transcript.'):t.notice}</small></details></div>
 </section>
}
