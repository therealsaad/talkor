'use client'
import {useAuth} from '@/components/auth/auth-provider'
import {Class1AdventurePlayer,type Class1AdventurePresentation} from '../../../Class1AdventurePlayer'
import {ColourObject} from './ColourObject'
import {ColourStudio} from './ColourStudio'
import plan from './colours-draft.json'
import draft from './colours-guided-draft.json'
import styles from './colours-studio.module.css'

export const coloursPresentation:Class1AdventurePresentation={
 title:{en:'Colours',mr:'रंग',hi:'रंग'},
 gradeLevel:{en:'Class 1 • Level 2',mr:'इयत्ता १ • स्तर २',hi:'कक्षा १ • स्तर २'},
 backdrop:null,artId:'rainbow-discovery',showWordCards:true,
 renderWord:word=><ColourObject word={word}/>,
 previewTurns:sessionId=>draft.sessions.find(s=>s.sessionId===sessionId)?.turns??[],
 renderPreviewActivity:activity=><ColourStudio key={activity.sessionId} activity={activity}/>
}
export function ColoursPreview(){
 const {status,role}=useAuth()
 if(status!=='authenticated'||(role!=='TEACHER'&&role!=='SCHOOL_ADMIN'))return null
 return <div className={styles.world}><Class1AdventurePlayer key={plan.levelId} plan={plan} presentation={coloursPresentation} visualPreview/></div>
}
