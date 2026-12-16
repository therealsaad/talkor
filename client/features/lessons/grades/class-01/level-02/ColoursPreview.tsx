'use client'
import {useAuth} from '@/components/auth/auth-provider'
import {Class1AdventurePlayer,type Class1AdventurePresentation} from '../../../Class1AdventurePlayer'
import plan from './colours-draft.json'
import draft from './colours-guided-microturns-draft.json'
import {ColourObject} from './ColourObject'
import styles from './colours-studio.module.css'
const presentation:Class1AdventurePresentation={
 title:{en:'Colours',mr:'रंग',hi:'रंग'},
 gradeLevel:{en:'Class 1 • Level 2',mr:'इयत्ता १ • स्तर २',hi:'कक्षा १ • स्तर २'},
 backdrop:'/lessons/class-01/level-02/rainbow-studio.svg',
 artId:'rainbow-art-studio-v1',showWordCards:true,sceneClassName:styles.studio,
 reviewTurns:draft.sessions,
 renderWord:word=><ColourObject word={word}/>
}
export function ColoursPreview(){
 const {status,role}=useAuth()
 if(status!=='authenticated'||(role!=='TEACHER'&&role!=='SCHOOL_ADMIN'))return null
 return <Class1AdventurePlayer key={plan.levelId} plan={plan} presentation={presentation} visualPreview/>
}
