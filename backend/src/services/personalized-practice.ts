import {issueTeacherContext,readTeacherContext,type TeacherContextScope} from './teacher-turn-context'
import {semanticMode} from './semantic-answer-evaluator'
import {explicitSemanticRepeat} from './semantic-adaptive-retry'
import {universalSemanticEnabled,type UniversalVerdict} from './universal-semantic-answer'
import {requestTeacherBrain} from './teacher-brain-client'
import {validateConversationReply} from './guided-classroom-conversation'
import type {PreviewLocale} from '../curriculum/spoken-v2/teaching-feedback'

type Rubric={lessonId:string;revision:string;stepId:string;target:string;grammar:string;kind:string;question:string}
type Intent='repeat'|'meaning'|'example'|'language'
type Stage='HELP'|'NUDGE'|'SCAFFOLD'|'MODEL'
type Practice={rubric:Rubric;scope:TeacherContextScope;attempts:number}
type Support={message:string;englishReturn:string;locale:PreviewLocale;stage:Stage;teacherContext:string|undefined}
const TOPIC='guided-practice-v1'
const topics=[TOPIC] as const
const dictionary:Record<string,{en:string;hi:string;mr:string;example:string}>={
 bag:{en:'A bag holds things, such as books.',hi:'बैग यानी बस्ता। उसमें किताबें रख सकते हैं।',mr:'बॅग म्हणजे दप्तर. त्यात पुस्तके ठेवता येतात.',example:'This is my bag.'},
 book:{en:'A book has pages that we read.',hi:'बुक यानी किताब। हम उसके पन्ने पढ़ते हैं।',mr:'बुक म्हणजे पुस्तक. आपण त्यातील पाने वाचतो.',example:'This is a book.'},
 school:{en:'A school is a place where we learn.',hi:'स्कूल यानी विद्यालय, जहाँ हम सीखते हैं।',mr:'स्कूल म्हणजे शाळा, जिथे आपण शिकतो.',example:'This is a school.'},
 teacher:{en:'A teacher helps us learn.',hi:'टीचर यानी शिक्षक, जो हमें सीखने में मदद करते हैं।',mr:'टीचर म्हणजे शिक्षक, जे आपल्याला शिकायला मदत करतात.',example:'She is my teacher.'},
 red:{en:'Red is a colour, like a ripe tomato.',hi:'Red का मतलब लाल रंग है।',mr:'Red म्हणजे लाल रंग.',example:'It is red.'},
 blue:{en:'Blue is a colour, like a clear sky.',hi:'Blue का मतलब नीला रंग है।',mr:'Blue म्हणजे निळा रंग.',example:'It is blue.'},
 green:{en:'Green is a colour, like many leaves.',hi:'Green का मतलब हरा रंग है।',mr:'Green म्हणजे हिरवा रंग.',example:'It is green.'},
 yellow:{en:'Yellow is a colour, like a ripe banana.',hi:'Yellow का मतलब पीला रंग है।',mr:'Yellow म्हणजे पिवळा रंग.',example:'It is yellow.'},
 white:{en:'White is a colour, like a sheet of plain white paper.',hi:'White का मतलब सफेद रंग है।',mr:'White म्हणजे पांढरा रंग.',example:'It is white.'},
 black:{en:'Black is a colour, like black ink.',hi:'Black का मतलब काला रंग है।',mr:'Black म्हणजे काळा रंग.',example:'It is black.'},
 pink:{en:'Pink is a colour, like some roses.',hi:'Pink का मतलब गुलाबी रंग है।',mr:'Pink म्हणजे गुलाबी रंग.',example:'It is pink.'},
 orange:{en:'Orange is a colour, like the peel of an orange.',hi:'Orange का मतलब नारंगी रंग है।',mr:'Orange म्हणजे नारिंगी रंग.',example:'It is orange.'},
 brown:{en:'Brown is a colour, like many tree trunks.',hi:'Brown का मतलब भूरा रंग है।',mr:'Brown म्हणजे तपकिरी रंग.',example:'It is brown.'},
 purple:{en:'Purple is a colour, like some grapes.',hi:'Purple का मतलब बैंगनी रंग है।',mr:'Purple म्हणजे जांभळा रंग.',example:'It is purple.'},
}
const copy={
 en:{repeat:'Of course. Listen to the question again.',example:'Listen to this example.',nudge:'Take your time. Try the question again.',scaffold:'Let us break it down. Look at the picture and say what you see.',sentence:'Start with It is, then say the colour.',model:'Listen to the example, then try the question yourself.',return:'Now try in English.'},
 hi:{repeat:'ज़रूर। सवाल फिर से सुनो।',example:'यह उदाहरण सुनो।',nudge:'आराम से सवाल फिर से आज़माओ।',scaffold:'चलो आसान तरीके से कोशिश करें। चित्र देखो और बताओ।',sentence:'It is से शुरू करो, फिर रंग बताओ।',model:'उदाहरण सुनो, फिर खुद कोशिश करो।',return:'अब अंग्रेज़ी में कोशिश करो।'},
 mr:{repeat:'नक्की. प्रश्न पुन्हा ऐक.',example:'हे उदाहरण ऐक.',nudge:'निवांतपणे प्रश्न पुन्हा सोडव.',scaffold:'चला, सोप्या पद्धतीने प्रयत्न करू. चित्र बघ आणि सांग.',sentence:'It is ने सुरुवात कर, मग रंग सांग.',model:'उदाहरण ऐक, मग स्वतः प्रयत्न कर.',return:'आता इंग्रजीत प्रयत्न कर.'}
}
export function personalizedPractice(rubric:Rubric|undefined,scope:TeacherContextScope,token:unknown,eligible:boolean,independent:boolean):Practice|null{
 if(process.env.TALKORA_PERSONALIZED_TEACHER_ENABLED!=='true'||!universalSemanticEnabled()||semanticMode()!=='approve'||!eligible||independent||!rubric||!Object.prototype.hasOwnProperty.call(dictionary,rubric.target))return null
 const context=readTeacherContext(scope,token,topics)
 return {rubric,scope,attempts:context?.kind==='practice'?context.attempts:0}
}
export function explicitPracticeHelp(practice:Practice|null,transcript:string|null,observed:PreviewLocale):{intent:Intent;locale:PreviewLocale}|null{
 if(!practice||!transcript||transcript.length>100)return null
 const text=transcript.normalize('NFKC').toLowerCase().trim().replace(/[.!?।]+$/u,'').trim()
 const target=practice.rubric.target
 if(['in hindi','hindi please','हिंदी में','हिन्दी में','hindi mein','hindi me'].includes(text))return {intent:'language',locale:'hi'}
 if(['in marathi','marathi please','मराठीत','marathi madhe','marathit'].includes(text))return {intent:'language',locale:'mr'}
 if(['in english','english please','अंग्रेज़ी में','इंग्रजीत','english mein'].includes(text))return {intent:'language',locale:'en'}
 if(explicitSemanticRepeat(text))return {intent:'repeat',locale:observed}
 if(['repeat','repeat please','please repeat','say it again','say it slowly','i do not understand',"i don't understand",'phir se batao','फिर से बताओ','मुझे समझ नहीं आया','पुन्हा सांगा','मला समजलं नाही'].includes(text))return {intent:'repeat',locale:observed}
 if(['give me an example','show me an example','example please','उदाहरण दो','उदाहरण सांगा'].includes(text))return {intent:'example',locale:observed}
 if([target+' ka matlab',target+' का मतलब'].includes(text))return {intent:'meaning',locale:'hi'}
 if(text===target+' म्हणजे काय')return {intent:'meaning',locale:'mr'}
 if(['what does '+target+' mean','what is the meaning of '+target,'what is '+target,target+' meaning','what does that mean','what does it mean'].includes(text))return {intent:'meaning',locale:observed}
 return null
}
function support(p:Practice,locale:PreviewLocale,stage:Stage,text:string,english:string,attempts:number,prompt:string):Support{
 const message=locale==='en'?[text,english,prompt].filter(Boolean).join(' '):[text,prompt,english?copy[locale].return:''].filter(Boolean).join(' ')
 return {message,englishReturn:locale==='en'?'':english,locale,stage,teacherContext:issueTeacherContext(p.scope,{topic:TOPIC,kind:'practice',attempts},topics)}
}
function modelExample(r:Rubric){return r.kind==='contextual'&&r.target==='bag'?'We carry books in a bag.':r.kind==='contextual'&&r.target==='teacher'?'A teacher helps us learn.':dictionary[r.target].example}
export function practiceHelp(p:Practice,intent:Intent,locale:PreviewLocale,prompt:string):Support{
 const word=dictionary[p.rubric.target],t=copy[locale]
 return support(p,locale,'HELP',intent==='meaning'?word[locale]:intent==='example'?t.example:t.repeat,intent==='meaning'||intent==='example'?modelExample(p.rubric):'',p.attempts,prompt)
}
export function practiceRetry(p:Practice|null,verdict:UniversalVerdict|undefined,locale:PreviewLocale,prompt:string):Support|null{
 if(!p||!verdict||verdict==='match')return null
 // An uncertain recognition should not escalate instruction or imply failure.
 const attempts=verdict==='uncertain'?p.attempts:Math.min(12,p.attempts+1),t=copy[locale]
 if(verdict==='uncertain'||attempts<=1)return support(p,locale,'NUDGE',t.nudge,'',attempts,prompt)
 if(attempts===2)return support(p,locale,'SCAFFOLD',p.rubric.grammar==='complete-colour-sentence'?t.sentence:t.scaffold,'',attempts,prompt)
 return support(p,locale,'MODEL',t.model,modelExample(p.rubric),attempts,prompt)
}
const acknowledgements:Record<PreviewLocale,readonly string[]>={en:['Keep trying!','Take your time.','Good try!'],hi:['कोशिश करते रहो।','आराम से कोशिश करो।'],mr:['प्रयत्न करत राहा.','निवांतपणे प्रयत्न करा.']}
/** Optional Qwen acknowledgement: only a categorical observation, never the child utterance
 * or the signed practice context. The model cannot choose a grade, reveal an answer or write progress. */
export async function practiceAcknowledgement(p:Practice,locale:PreviewLocale,signal:AbortSignal){
 if(process.env.TALKORA_TEACHER_CONTRACT_V2!=='true'||process.env.TALKORA_GUIDED_CONVERSATION_ENABLED!=='true'||signal.aborted)return null
 const r=p.rubric
 const body=await requestTeacherBrain({lessonId:r.lessonId,revision:r.revision,stepId:r.stepId,prompt:'Give only brief encouragement without answers.',utterance:'The learner made a speaking attempt.',locale,mode:'encouragement'},signal)
 const reply=validateConversationReply(body,locale)
 return reply&&acknowledgements[locale].includes(reply)?reply:null
}
