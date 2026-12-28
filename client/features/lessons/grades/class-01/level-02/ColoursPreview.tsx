'use client'
import {useAuth} from '@/components/auth/auth-provider'
import {Class1AdventurePlayer,type Class1AdventurePresentation} from '../../../Class1AdventurePlayer'
import {ColoursVoiceRehearsal} from './ColoursVoiceRehearsal'
import {RainbowPaintLab} from './RainbowPaintLab'
import {COLOUR_HEX,ColourObjectArt} from './ColourObjectArt'
import plan from './colours-draft.json'
import styles from './rainbow-workshop.module.css'

export const coloursPresentation:Class1AdventurePresentation={
 title:{en:'Colours • Rainbow Workshop',mr:'रंगांची कार्यशाळा',hi:'रंगों की कार्यशाला'},
 gradeLevel:{en:'Class 1 • Level 2',mr:'इयत्ता १ • स्तर २',hi:'कक्षा १ • स्तर २'},
 backdrop:'/lessons/class-01/level-02/rainbow-workshop.svg',artId:'rainbow-workshop-v1',showWordCards:true,
 renderWord:word=><ColourObjectArt colour={word}/>,
 wordAccent:word=>COLOUR_HEX[word]
}
export function ColoursPreview(){
 const {status,role}=useAuth()
 if(status!=='authenticated'||(role!=='TEACHER'&&role!=='SCHOOL_ADMIN'))return null
 return <div className={styles.workshop}><Class1AdventurePlayer key={plan.levelId} plan={plan} presentation={coloursPresentation} visualPreview/><RainbowPaintLab/><ColoursVoiceRehearsal/></div>
}
