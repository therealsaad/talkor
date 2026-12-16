'use client'
import {useState} from 'react'
import type {AdventurePreviewActivity} from '../../../Class1AdventurePlayer'
import {ColourObject,colourHex} from './ColourObject'
import draft from './colours-guided-draft.json'
import styles from './colours-studio.module.css'
const copy={
 en:{discover:'Discover',gallery:'Colour gallery',shop:'Paint shop',detective:'Colour detective',look:'Look at the picture',yourTurn:'Your turn — say it in English',choose:'Tap a paint pot',previous:'Previous turn',next:'Next turn',review:'Independent practice · no answer shown',draft:'Silent teacher preview',listen:'Listen and look',paint:'Paint palette'},
 hi:{discover:'रंगों की खोज',gallery:'रंगों की गैलरी',shop:'रंगों की दुकान',detective:'रंग खोजी',look:'चित्र देखो',yourTurn:'तुम्हारी बारी — अंग्रेज़ी में बोलो',choose:'रंग की डिब्बी चुनो',previous:'पिछली बारी',next:'अगली बारी',review:'स्वतंत्र अभ्यास · उत्तर नहीं दिखाया गया',draft:'शिक्षक पूर्वावलोकन · आवाज़ बंद',listen:'सुनो और देखो',paint:'रंगों की पट्टी'},
 mr:{discover:'रंगांची सफर',gallery:'रंगांचे दालन',shop:'रंगांचे दुकान',detective:'रंग शोधक',look:'चित्र पाहा',yourTurn:'तुमची पाळी — इंग्रजीत बोला',choose:'रंगाची डबी निवडा',previous:'मागची पाळी',next:'पुढची पाळी',review:'स्वतंत्र सराव · उत्तर दाखवलेले नाही',draft:'शिक्षक नमुना · आवाज बंद',listen:'ऐका आणि पाहा',paint:'रंगांची पट्टी'}
} as const
export function ColourStudio({activity}:{activity:AdventurePreviewActivity}){
 const {sessionId,turn,locale,index,total,independent,previous,next}=activity
 const session=draft.sessions.find(s=>s.sessionId===sessionId)
 const [paint,setPaint]=useState<{turnId:string;word:string}|null>(null)
 const selected=paint?.turnId===turn.id?paint.word:null
 const c=copy[locale],word=turn.cue,info=draft.vocabulary.find(v=>v.en===word)
 const scene=session?.scene as keyof typeof copy.en|undefined
 const chosen=word||selected
 return <section className={styles.studio} data-colour-studio data-preview-turn={turn.id} data-independent={independent}>
  <header className={styles.studioHeader}><span className={styles.badge}>{scene?c[scene]:c.discover}</span><span>{index+1} / {total}</span></header>
  <div className={styles.canvas} data-cue={independent?undefined:word||undefined} data-selected={independent?undefined:selected||undefined}>
   {chosen?<div className={styles.object} key={turn.id+chosen}><ColourObject word={chosen}/></div>:<div className={styles.rainbow} aria-hidden="true"><i/><i/><i/><i/><i/><i/></div>}
   {!independent&&info&&<strong lang="en">{info.en}</strong>}
   <span>{independent?c.review:turn.listenAfter?c.yourTurn:word?c.look:c.listen}</span>
  </div>
  {!independent&&!word&&<div className={styles.palette} aria-label={c.paint}>{draft.vocabulary.map(v=><button type="button" key={v.en} aria-label={v[locale]} aria-pressed={selected===v.en} onClick={()=>setPaint({turnId:turn.id,word:v.en})} style={{background:colourHex[v.en]}}/>)}</div>}
  <div className={styles.turnControls}><button type="button" onClick={previous} disabled={index===0} aria-label={c.previous}>‹</button><small>{c.draft}</small><button type="button" onClick={next} disabled={index===total-1} aria-label={c.next}>›</button></div>
 </section>
}
