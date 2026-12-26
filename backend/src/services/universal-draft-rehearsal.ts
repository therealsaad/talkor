import {requestTeacherBrain} from './teacher-brain-client'
import type {DraftPracticeRow} from '../curriculum/spoken-v2/universal-draft-practice'
import type {SemanticDecision} from './universal-semantic-answer'

type Locale='en'|'hi'|'mr'
const hints:Record<string,Record<Locale,string>>={
 context:{en:'Think about the object or idea in the question.',hi:'सवाल में बताई गई चीज़ या बात पर ध्यान दो।',mr:'प्रश्नातील वस्तू किंवा कल्पनेचा विचार कर.'},
 dialogue:{en:'Choose a friendly reply that fits the situation.',hi:'स्थिति के अनुसार विनम्र जवाब दो।',mr:'परिस्थितीला योग्य असा नम्र प्रतिसाद दे.'},
 grammar:{en:'Keep the meaning and use the right English sentence form.',hi:'अर्थ वही रखो और अंग्रेज़ी का सही वाक्य बनाओ।',mr:'अर्थ तोच ठेव आणि योग्य इंग्रजी वाक्य तयार कर.'},
 request:{en:'Make a polite request for the thing or help mentioned.',hi:'बताई गई चीज़ या मदद के लिए विनम्रता से पूछो।',mr:'सांगितलेल्या वस्तूसाठी किंवा मदतीसाठी नम्रपणे विचार.'},
 description:{en:'Describe the quality mentioned in the question.',hi:'सवाल में बताए गए गुण का वर्णन करो।',mr:'प्रश्नात सांगितलेल्या गुणाचे वर्णन कर.'},
 sequence:{en:'Remember the correct order of the actions.',hi:'घटनाओं का सही क्रम याद करो।',mr:'कृतींचा योग्य क्रम आठव.'},
 listening:{en:'Listen to the detail again and answer that detail.',hi:'जानकारी फिर से सुनो और उसी का जवाब दो।',mr:'माहिती पुन्हा ऐक आणि त्याच तपशिलाचे उत्तर दे.'},
 question:{en:'Ask a question about the specific information needed.',hi:'जिस जानकारी की जरूरत है, उसी के बारे में सवाल पूछो।',mr:'हवी असलेली माहिती मिळवण्यासाठी नेमका प्रश्न विचार.'},
 reason:{en:'Connect the idea to the stated reason.',hi:'विचार को बताए गए कारण से जोड़ो।',mr:'कल्पनेचा सांगितलेल्या कारणाशी संबंध जोड.'},
 summary:{en:'Keep the main idea and leave out other details.',hi:'मुख्य विचार बताओ, बाकी बातें छोड़ दो।',mr:'मुख्य कल्पना सांग, इतर तपशील सोड.'},
 presentation:{en:'Use a clear sentence for this part of the talk.',hi:'बातचीत के इस भाग के लिए एक स्पष्ट वाक्य बोलो।',mr:'भाषणाच्या या भागासाठी स्पष्ट वाक्य बोल.'},
 comparison:{en:'Mention both sides and the contrast.',hi:'दोनों बातों और उनके अंतर को बताओ।',mr:'दोन्ही बाजू आणि त्यांच्यातील फरक सांग.'},
 reflection:{en:'Explain the learning or future goal in the scenario.',hi:'उदाहरण में बताई गई सीख या लक्ष्य समझाओ।',mr:'उदाहरणातील शिकलेली गोष्ट किंवा ध्येय स्पष्ट कर.'},
 narrative:{en:'Retell the event from the fictional story.',hi:'काल्पनिक कहानी की घटना अपने शब्दों में बताओ।',mr:'काल्पनिक गोष्टीतील घटना आपल्या शब्दांत सांग.'},
 inference:{en:'Use the clues to explain what probably happened.',hi:'संकेतों से समझाओ कि शायद क्या हुआ।',mr:'सूचनांच्या आधारे काय घडले असावे ते सांग.'},
 evidence:{en:'Link your answer to the evidence in the question.',hi:'अपने जवाब को सवाल में दिए गए प्रमाण से जोड़ो।',mr:'आपले उत्तर प्रश्नातील पुराव्याशी जोड.'},
}
export function draftPracticeHint(row:DraftPracticeRow,locale:Locale){return (hints[row.skill]??hints.context)[locale]}
const lines={
 en:{accepted:'Well done. That answers the question.',unavailable:'The AI check is unavailable. This step has not been completed.',partial:'Finish the thought in English.',silent:'I did not hear an answer. Listen again.',model:'Listen to this example, then try in English.'},
 hi:{accepted:'बहुत अच्छे। यह सही जवाब है।',unavailable:'अभी एआई जाँच उपलब्ध नहीं है। यह अभ्यास पूरा नहीं हुआ है।',partial:'अपनी बात अंग्रेज़ी में पूरी करो।',silent:'मुझे जवाब सुनाई नहीं दिया। फिर सुनो।',model:'यह उदाहरण सुनो, फिर अंग्रेज़ी में बोलो।'},
 mr:{accepted:'खूप छान. हे योग्य उत्तर आहे.',unavailable:'सध्या एआय तपासणी उपलब्ध नाही. हा सराव पूर्ण झालेला नाही.',partial:'तुझे उत्तर इंग्रजीत पूर्ण कर.',silent:'मला उत्तर ऐकू आले नाही. पुन्हा ऐक.',model:'हे उदाहरण ऐक आणि पुन्हा इंग्रजीत बोल.'},
}
export function draftRehearsalFeedback(row:DraftPracticeRow,locale:Locale,heard:boolean,decision:SemanticDecision|null,attempts:number){
 const l=lines[locale],advance=heard&&decision?.source==='QWEN_SEMANTIC'&&decision.verdict==='match'
 const unavailable=heard&&(!decision||decision.source==='RULE'&&['match','uncertain'].includes(decision.verdict))
 const hint=draftPracticeHint(row,locale)
 const message=advance?l.accepted:unavailable?l.unavailable:!heard?l.silent:decision?.verdict==='partial'?l.partial+' '+hint:hint
 const modeled=!advance&&!unavailable&&heard&&attempts>=2
 return {heard,advance,retry:!advance,message:modeled?message+' '+l.model:message,
  englishReturn:advance||unavailable?'':modeled?row.draftModel:row.question,
  teachingSource:'AUTHORED' as const,evaluationSource:decision?.source??'NONE',semanticVerdict:decision?.verdict??null,
  studentReleaseCertified:false as const}
}

export async function draftQwenEncouragement(row:DraftPracticeRow,locale:Locale,accepted:boolean,signal:AbortSignal){
 if(signal.aborted||process.env.TALKORA_TEACHER_CONTRACT_V2!=='true'||process.env.TALKORA_GUIDED_CONVERSATION_ENABLED!=='true'||process.env.TALKORA_GUIDED_FAST_SEMANTIC_FEEDBACK==='true')return null
 const result=await requestTeacherBrain({lessonId:row.lessonId,revision:row.revision,stepId:row.stepId,
  prompt:'Give only brief encouragement without answers.',utterance:accepted?'The learner completed the speaking task.':'The learner made a speaking attempt.',locale,mode:'encouragement'},signal)
 const allowed={
 en:accepted?['Well done!','Great job!','Very good!']:['Take your time.','Good try!','Keep trying!'],
 hi:accepted?['शाबाश!','बहुत अच्छा!']:['कोशिश करते रहो।','आराम से कोशिश करो।'],
 mr:accepted?['शाब्बास!','खूप छान!']:['प्रयत्न करत राहा.','निवांतपणे प्रयत्न करा.']
 }[locale]
 const reply=result&&typeof result==='object'&&'reply' in result?result.reply:null
 return typeof reply==='string'&&allowed.includes(reply)?reply:null
}
