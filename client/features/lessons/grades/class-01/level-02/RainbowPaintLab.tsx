'use client'
import {useState} from 'react'
import {useLanguage} from '@/components/i18n/language-provider'
import styles from './rainbow-workshop.module.css'
import plan from './colours-draft.json'

const paints:Record<string,string>={red:'#d83b48',blue:'#326bd4',green:'#24834b',yellow:'#f6cf3d',black:'#242531',white:'#ffffff',pink:'#e67cad',orange:'#ee862d',brown:'#865639',purple:'#8852c8'}
const copy={
 en:{title:'Paint and say',intro:'Pick a paint, fill the picture, then say its colour in English.',canvas:'Paint the balloon',prompt:'Try saying:',reset:'Start again',notice:'Staff activity preview. Taps are not spoken answers or saved progress.'},
 hi:{title:'रंग भरो और बोलो',intro:'रंग चुनो, चित्र में भरो, फिर अंग्रेज़ी में उसका नाम बोलो।',canvas:'गुब्बारे में रंग भरो',prompt:'बोलकर देखो:',reset:'फिर शुरू करो',notice:'शिक्षक पूर्वावलोकन। टैप से बोलने का उत्तर या प्रगति दर्ज नहीं होती।'},
 mr:{title:'रंग भरा आणि बोला',intro:'रंग निवडा, चित्रात भरा, मग त्याचे इंग्रजी नाव बोला.',canvas:'फुग्यात रंग भरा',prompt:'म्हणून पाहा:',reset:'पुन्हा सुरू करा',notice:'शिक्षक नमुना. टॅप केल्याने बोलण्याचे उत्तर किंवा प्रगती नोंदली जात नाही.'}
} as const
export function RainbowPaintLab(){
 const {locale}=useLanguage()
 const t=copy[locale]
 const [selected,setSelected]=useState('red')
 const [painted,setPainted]=useState<string|null>(null)
 return <section className={styles.lab} aria-labelledby="rainbow-lab-title" lang={locale}>
  <div><h2 id="rainbow-lab-title">{t.title}</h2><p>{t.intro}</p></div>
  <div className={styles.play}>
   <div className={styles.palette}>{plan.vocabulary.map(word=><button type="button" key={word.en} className={styles.swatch} aria-pressed={selected===word.en} onClick={()=>setSelected(word.en)}><span style={{background:paints[word.en]}} aria-hidden="true"/><strong lang="en">{word.en}</strong>{locale!=='en'&&<small>{word[locale]}</small>}</button>)}</div>
   <button type="button" className={styles.canvas} aria-label={t.canvas} onClick={()=>setPainted(selected)}>
    <svg viewBox="0 0 240 220" aria-hidden="true"><path d="M120 168q-30 24 4 43" fill="none" stroke="#5c4676" strokeWidth="4"/><path d="M120 166l-10 12h20z" fill={painted?paints[painted]:'#eee9f5'} stroke="#5c4676" strokeWidth="3"/><ellipse cx="120" cy="92" rx="67" ry="76" fill={painted?paints[painted]:'#eee9f5'} stroke="#5c4676" strokeWidth="4"/><path d="M78 50q17-23 36-22" fill="none" stroke="#fff" strokeWidth="10" strokeLinecap="round" opacity=".8"/></svg>
    <strong>{t.canvas}</strong>
   </button>
  </div>
  <div className={styles.result}><p aria-live="polite">{painted&&<>{t.prompt} <strong lang="en">It is {painted}.</strong></>}</p><button type="button" onClick={()=>{setPainted(null);setSelected('red')}}>{t.reset}</button></div>
  <small>{t.notice}</small>
 </section>
}
