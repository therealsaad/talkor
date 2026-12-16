'use client'
import {useAuth} from '@/components/auth/auth-provider'
import {Class1AdventurePlayer,type Class1AdventurePresentation} from '../../../Class1AdventurePlayer'
import plan from './colours-draft.json'

const colours:Record<string,string>={red:'#e43e42',blue:'#287ae6',green:'#24934f',yellow:'#f8d329',black:'#202026',white:'#fff',pink:'#ec73af',orange:'#f58b24',brown:'#87502f',purple:'#8244c9'}
const presentation:Class1AdventurePresentation={
 title:{en:'Colours',mr:'रंग',hi:'रंग'},
 gradeLevel:{en:'Class 1 • Level 2',mr:'इयत्ता १ • स्तर २',hi:'कक्षा १ • स्तर २'},
 backdrop:null,artId:'draft-rainbow-studio',showWordCards:true,
 renderWord:word=><svg viewBox="0 0 100 100" aria-hidden="true" focusable="false"><rect x="12" y="12" width="76" height="76" rx="22" fill={colours[word]??'#ddd'} stroke="#4b3e59" strokeWidth="2"/><path d="M25 32 Q40 20 57 25" fill="none" stroke="#fff" strokeOpacity=".45" strokeWidth="6" strokeLinecap="round"/></svg>
}
export function ColoursPreview(){
 const {status,role}=useAuth()
 if(status!=='authenticated'||(role!=='TEACHER'&&role!=='SCHOOL_ADMIN'))return null
 return <Class1AdventurePlayer key={plan.levelId} plan={plan} presentation={presentation} visualPreview/>
}
