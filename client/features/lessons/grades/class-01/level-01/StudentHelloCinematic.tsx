'use client'
import { Class1AdventurePlayer, type Class1AdventurePresentation } from '../../../Class1AdventurePlayer'
import type { HelloPractice } from '../../../use-story-voice'
import { StoryProp } from './StoryProp'
import plan from './hello-and-me.json'

const helloPresentation:Class1AdventurePresentation={title:{en:'Hello and Me',hi:'नमस्ते और मैं',mr:'नमस्कार आणि मी'},gradeLevel:{en:'Class 1 • Level 1',hi:'कक्षा १ • स्तर १',mr:'इयत्ता १ • स्तर १'},backdrop:'/spoken-v2/hello-and-me/garden-stage-v4.webp',artId:'garden-v4',renderWord:word=><StoryProp word={word}/>}

export function StudentHelloCinematic({initialPractice}:{initialPractice?:HelloPractice}){
 return <Class1AdventurePlayer key={plan.levelId} plan={plan} presentation={helloPresentation} initialPractice={initialPractice}/>
}
