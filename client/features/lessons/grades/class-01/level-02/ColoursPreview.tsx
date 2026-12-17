'use client'
import {useAuth} from '@/components/auth/auth-provider'
import {Class1AdventurePlayer,type Class1AdventurePresentation} from '../../../Class1AdventurePlayer'
import {ColoursVoiceRehearsal} from './ColoursVoiceRehearsal'
import {RainbowPaintLab} from './RainbowPaintLab'
import plan from './colours-draft.json'
import styles from './rainbow-workshop.module.css'

const colours:Record<string,string>={red:'#e43e42',blue:'#287ae6',green:'#24934f',yellow:'#f8d329',black:'#202026',white:'#fff',pink:'#ec73af',orange:'#f58b24',brown:'#87502f',purple:'#8244c9'}
export const coloursPresentation:Class1AdventurePresentation={
 title:{en:'Colours • Rainbow Workshop',mr:'रंगांची कार्यशाळा',hi:'रंगों की कार्यशाला'},
 gradeLevel:{en:'Class 1 • Level 2',mr:'इयत्ता १ • स्तर २',hi:'कक्षा १ • स्तर २'},
 backdrop:'/lessons/class-01/level-02/rainbow-workshop.svg',artId:'rainbow-workshop-v1',showWordCards:true,
 renderWord:word=><svg viewBox="0 0 100 100" aria-hidden="true" focusable="false"><defs/><path d="M20 34h60l-5 49q-25 15-50 0z" fill={colours[word]??'#ddd'} stroke="#463d67" strokeWidth="2.7"/><ellipse cx="50" cy="34" rx="30" ry="12" fill={colours[word]??'#ddd'} stroke="#463d67" strokeWidth="2.7"/><path d="M29 43l3 30M33 32q15-8 29-3" fill="none" stroke="#fff" strokeOpacity=".65" strokeWidth="5" strokeLinecap="round"/><path d="M71 36q16-33 27-9" fill="none" stroke="#463d67" strokeWidth="3" strokeLinecap="round"/></svg>
}
export function ColoursPreview(){
 const {status,role}=useAuth()
 if(status!=='authenticated'||(role!=='TEACHER'&&role!=='SCHOOL_ADMIN'))return null
 return <div className={styles.workshop}><Class1AdventurePlayer key={plan.levelId} plan={plan} presentation={coloursPresentation} visualPreview/><RainbowPaintLab/><ColoursVoiceRehearsal/></div>
}
