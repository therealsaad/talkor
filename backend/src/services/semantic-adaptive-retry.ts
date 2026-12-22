import {semanticMode} from './semantic-answer-evaluator'
import type {UniversalVerdict} from './universal-semantic-answer'

type Locale='en'|'hi'|'mr'
type Strategy='COMPLETE_SENTENCE'|'COMPLETE_ANSWER'|'REFOCUS'|'REPEAT_CLEARLY'
const messages:Record<Strategy,Record<Locale,string>>={
 COMPLETE_SENTENCE:{en:'Good try! Make a full English sentence. Start with It is, then say the colour.',hi:'अच्छी कोशिश! पूरा अंग्रेज़ी वाक्य बोलो। It is से शुरू करो, फिर रंग बताओ।',mr:'छान प्रयत्न! पूर्ण इंग्रजी वाक्य बोल. It is ने सुरुवात कर, मग रंग सांग.'},
 COMPLETE_ANSWER:{en:'Good start! Try a complete answer to the question.',hi:'अच्छी शुरुआत! सवाल का पूरा जवाब देने की कोशिश करो।',mr:'छान सुरुवात! प्रश्नाचे पूर्ण उत्तर देण्याचा प्रयत्न कर.'},
 REFOCUS:{en:'Good try! Look at the picture and listen to the question again.',hi:'अच्छी कोशिश! चित्र देखो और सवाल फिर से सुनो।',mr:'छान प्रयत्न! चित्राकडे बघ आणि प्रश्न पुन्हा ऐक.'},
 REPEAT_CLEARLY:{en:'Let us try that once more, slowly and clearly.',hi:'चलो एक बार फिर धीरे और साफ़ बोलकर कोशिश करें।',mr:'चला, पुन्हा एकदा हळू आणि स्पष्ट बोलून प्रयत्न करू.'},
}
/** Categorical, authored feedback only. No transcript, student identity, attempt
 * tracking, answer disclosure, or permission to issue progress evidence. */
export function adaptiveSemanticRetry(rubric:{kind:string;grammar:string}|undefined,verdict:UniversalVerdict|undefined,locale:Locale,accepted:boolean,independent:boolean){
 if(process.env.TALKORA_ADAPTIVE_RETRY_ENABLED!=='true'||semanticMode()!=='approve'||!rubric||!verdict||accepted||independent||verdict==='match')return null
 const strategy:Strategy=verdict==='partial'?(rubric.grammar==='complete-colour-sentence'?'COMPLETE_SENTENCE':'COMPLETE_ANSWER'):verdict==='retry'?'REFOCUS':'REPEAT_CLEARLY'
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
