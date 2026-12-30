import {semanticMode} from './semantic-answer-evaluator'
import {intelligenceEnabled} from './semantic-intelligence'
import type {UniversalVerdict} from './universal-semantic-answer'

type Locale='en'|'hi'|'mr'
type Strategy='COMPLETE_SENTENCE'|'COMPLETE_ANSWER'|'ADD_REASON'|'COMPLETE_OPINION'|'REFOCUS'|'REPEAT_CLEARLY'
const messages:Record<Strategy,Record<Locale,string>>={
 COMPLETE_SENTENCE:{en:'Good try! Make a full English sentence. Start with It is, then say the colour.',hi:'अच्छी कोशिश! पूरा अंग्रेज़ी वाक्य बोलो। It is से शुरू करो, फिर रंग बताओ।',mr:'छान प्रयत्न! पूर्ण इंग्रजी वाक्य बोल. It is ने सुरुवात कर, मग रंग सांग.'},
 ADD_REASON:{en:'Good start! Finish your opinion with because and a reason.',hi:'अच्छी शुरुआत! अपनी राय के साथ because लगाकर कारण बताओ।',mr:'छान सुरुवात! तुझ्या मतासोबत because वापरून कारण सांग.'},
 COMPLETE_OPINION:{en:'Good start! Say your complete opinion in English.',hi:'अच्छी शुरुआत! अपनी पूरी राय अंग्रेज़ी में बोलो।',mr:'छान सुरुवात! तुझे पूर्ण मत इंग्रजीत सांग.'},
 COMPLETE_ANSWER:{en:'Good start! Try a complete answer to the question.',hi:'अच्छी शुरुआत! सवाल का पूरा जवाब देने की कोशिश करो।',mr:'छान सुरुवात! प्रश्नाचे पूर्ण उत्तर देण्याचा प्रयत्न कर.'},
 REFOCUS:{en:'Good try! Look at the picture and listen to the question again.',hi:'अच्छी कोशिश! चित्र देखो और सवाल फिर से सुनो।',mr:'छान प्रयत्न! चित्राकडे बघ आणि प्रश्न पुन्हा ऐक.'},
 REPEAT_CLEARLY:{en:'Let us try that once more, slowly and clearly.',hi:'चलो एक बार फिर धीरे और साफ़ बोलकर कोशिश करें।',mr:'चला, पुन्हा एकदा हळू आणि स्पष्ट बोलून प्रयत्न करू.'},
}
/** Categorical, authored feedback only. No transcript, student identity, attempt
 * tracking, answer disclosure, or permission to issue progress evidence. */
export function adaptiveSemanticRetry(rubric:{kind:string;grammar:string}|undefined,verdict:UniversalVerdict|undefined,locale:Locale,accepted:boolean,independent:boolean){
 if(process.env.TALKORA_ADAPTIVE_RETRY_ENABLED!=='true'||semanticMode()!=='approve'||!rubric||!verdict||accepted||independent||verdict==='match')return null
 const strategy:Strategy=verdict==='partial'?(rubric.grammar==='complete-colour-sentence'?'COMPLETE_SENTENCE':intelligenceEnabled()&&rubric.grammar==='opinion-with-because'?'ADD_REASON':intelligenceEnabled()&&rubric.grammar==='complete-opinion'?'COMPLETE_OPINION':'COMPLETE_ANSWER'):verdict==='retry'?'REFOCUS':'REPEAT_CLEARLY'
 return {strategy,message:messages[strategy][locale]}
}

const repeatRequests=new Set([
 'repeat','repeat please','please repeat','say it again','say that again','say it slowly',
 'repeat the question','please repeat the question','what was the question',
 'phir se batao','phir se bolo','dobara bolo','फिर से बताओ','फिर से बोलो','सवाल फिर से बोलो',
 'पुन्हा सांगा','पुन्हा बोला','प्रश्न पुन्हा सांगा',
])
const repeatIntroductions:Record<Locale,string>={en:'Of course. Listen to the question again.',hi:'ज़रूर। सवाल फिर से सुनो।',mr:'नक्की. प्रश्न पुन्हा ऐक.'}
export function explicitSemanticRepeat(transcript:string|null){
 if(!transcript||transcript.length>100)return false
 return repeatRequests.has(transcript.normalize('NFKC').toLowerCase().trim().replace(/[.!?।]+$/u,'').trim())
}
/** For independent recall never translate, paraphrase or disclose the answer.
 * Reuse the exact presented English prompt, with a separate native voice if needed. */
export function semanticQuestionRepeat(locale:Locale,englishQuestion:string,localizedQuestion:string,independent:boolean){
 const prompt=independent?englishQuestion:localizedQuestion
 return independent&&locale!=='en'
  ?{message:repeatIntroductions[locale],englishReturn:prompt}
  :{message:repeatIntroductions[locale]+' '+prompt,englishReturn:''}
}

// Explicit requests are classified locally, not treated as wrong answers.
// Only fixed curriculum content is returned; no user utterance goes upstream.
const explainRequests=new Set([
 'explain','explain please','please explain','explain the question','what do i have to do',
 'what should i say','i do not understand','i don\'t understand','help me please','please help me',
 'can you explain that','can you explain the question','how do i answer this','what is this asking',
 'what should i say here','what do you want me to say',
 'samjhao','mujhe samajh nahi aaya','मुझे क्या बोलना है','इसका क्या जवाब दूँ','ये सवाल क्या पूछ रहा है',
 'समझाओ','मुझे समझ नहीं आया','कृपया समझाओ',
 'samjavun sanga','mala samajla nahi','मला काय सांगायचं आहे','या प्रश्नाचे उत्तर काय द्यायचे',
 'समजावून सांगा','मला समजलं नाही','कृपया समजावून सांगा',
])
export function semanticHelpIntent(transcript:string|null):'REPEAT_QUESTION'|'EXPLAIN_TASK'|null{
 if(explicitSemanticRepeat(transcript))return 'REPEAT_QUESTION'
 if(!intelligenceEnabled()||!transcript||transcript.length>100)return null
 const normalized=transcript.normalize('NFKC').toLowerCase().trim().replace(/[.!?।]+$/u,'').trim()
 return explainRequests.has(normalized)?'EXPLAIN_TASK':null
}
const taskExplanation={
 en:{reason:'Say your opinion, then use because to give a reason.',sentence:'Use a complete English sentence.',word:'Say the English word or expression that answers the question.'},
 hi:{reason:'अपनी राय बताओ, फिर because के साथ कारण बताओ।',sentence:'पूरा अंग्रेज़ी वाक्य बोलो।',word:'सवाल का जवाब देने वाला अंग्रेज़ी शब्द या वाक्य बोलो।'},
 mr:{reason:'तुझे मत सांग, मग because वापरून कारण सांग.',sentence:'पूर्ण इंग्रजी वाक्य बोल.',word:'प्रश्नाचे उत्तर देणारा इंग्रजी शब्द किंवा वाक्य बोल.'},
}
export function semanticTaskHelp(intent:'REPEAT_QUESTION'|'EXPLAIN_TASK',locale:Locale,englishQuestion:string,localizedQuestion:string,independent:boolean,grammar:string){
 if(intent==='REPEAT_QUESTION'||independent)return semanticQuestionRepeat(locale,englishQuestion,localizedQuestion,independent)
 const category=grammar==='opinion-with-because'?'reason':grammar==='not-required'?'word':'sentence'
 return {message:taskExplanation[locale][category]+' '+localizedQuestion,englishReturn:''}
}
