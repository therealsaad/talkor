'use client'
import { useStoryVoice } from '../runtime/use-story-voice'
import type { AppLocale } from '@/components/i18n/language-provider'
import styles from './hello-and-me.module.css'
const copy={
 en:{start:'Start speaking test',stop:'Stop',notice:'Educator test only. Use a pretend name. Audio goes to Sarvam; live speech uses Azure. No student recording or grading.',off:'Live voice test is not enabled.',idle:'Listen • Speak • Try',loading:'Getting ready…',speaking:'Miss Julie is speaking',listening:'Your turn — speak now!',thinking:'Listening to your answer…',feedback:'Practice complete',retry:'Let’s try again',error:'Voice unavailable. Check mic or connection and retry.'},
 mr:{start:'बोलण्याची चाचणी सुरू करा',stop:'थांबा',notice:'फक्त शिक्षकांची चाचणी. काल्पनिक नाव वापरा. आवाज Sarvam कडे व थेट उत्तर Azure द्वारे. विद्यार्थ्यांची नोंद किंवा गुण नाहीत.',off:'आवाजाची चाचणी सुरू नाही.',idle:'ऐका • बोला • प्रयत्न करा',loading:'तयारी सुरू आहे…',speaking:'मिस ज्युली बोलत आहेत',listening:'आता तुमची पाळी — बोला!',thinking:'उत्तर तपासत आहोत…',feedback:'सराव पूर्ण',retry:'पुन्हा प्रयत्न करूया',error:'आवाज उपलब्ध नाही. माईक किंवा कनेक्शन तपासा.'},
 hi:{start:'बोलने की जाँच शुरू करें',stop:'रोकें',notice:'केवल शिक्षक परीक्षण। काल्पनिक नाम लें। ऑडियो Sarvam को और लाइव आवाज़ Azure से। विद्यार्थी की रिकॉर्डिंग या अंक नहीं।',off:'आवाज़ की जाँच चालू नहीं है।',idle:'सुनो • बोलो • कोशिश करो',loading:'तैयारी हो रही है…',speaking:'मिस जूली बोल रही हैं',listening:'अब तुम्हारी बारी — बोलो!',thinking:'उत्तर सुन रहे हैं…',feedback:'अभ्यास पूरा',retry:'फिर कोशिश करें',error:'आवाज़ उपलब्ध नहीं। माइक या कनेक्शन जाँचें।'}
} as const
export function VoicePractice({sessionId,locale}:{sessionId:string;locale:AppLocale}){
 const v=useStoryVoice(sessionId,locale)
 const t=copy[locale]
 const busy=['loading','speaking','listening','thinking'].includes(v.phase)
 const animation=v.phase==='speaking'?'speaking':v.phase==='listening'?'listening':v.phase==='thinking'||v.phase==='loading'?'thinking':v.phase==='feedback'?'encouraging':'idle'
 return <section className={styles.voicePractice}>
  <div className={styles.voiceAvatar}><video key={animation} src={'/miss-julie-animations/'+animation+'.webm'} muted autoPlay loop playsInline aria-hidden="true"/><span className={styles.voicePulse} data-listening={v.phase==='listening'} aria-hidden="true">●</span></div>
  <div className={styles.voiceContent}><strong role="status">{t[v.phase]}</strong>{v.message&&<p>{v.message}</p>}<small>{v.available?t.notice:t.off}</small><div>{v.available&&!busy&&<button type="button" onClick={()=>void v.start()}>{t.start}</button>}{busy&&<button type="button" onClick={v.stop}>{t.stop}</button>}</div></div>
 </section>
}
