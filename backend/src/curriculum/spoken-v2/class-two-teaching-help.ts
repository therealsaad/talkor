import type {PreviewLocale} from './teaching-feedback'

// A bounded set of explicit requests. Do not reinterpret an attempted answer
// (including a tentative one ending in '?') as a teaching interruption.
const repeat=/^(?:repeat(?: the question| it)?(?: please)?|please repeat(?: the question)?|say (?:it|that) (?:again|slowly)|what was the question|phir se (?:bolo|batao)|dobara bolo|फिर से (?:बोलो|बताओ)|सवाल फिर से बोलो|पुन्हा (?:सांगा|बोला)|प्रश्न पुन्हा सांगा)$/iu
const explain=/^(?:i (?:do not|don't|did not|didn't) understand|(?:please )?explain(?: it| the question)?(?: again| please)?|(?:what does|what is) .{1,60} mean|what does .{1,60} mean|.{1,60} (?:ka matlab(?: kya hai)?|meaning kya hai|mhanje kay|चा अर्थ काय|का मतलब क्या है|म्हणजे काय)|mujhe samajh nahi aaya|मुझे समझ नहीं आया|समझाओ|मला समजलं नाही|समजावून सांगा)$/iu
const intro={en:'Of course. Let us listen again.',hi:'ज़रूर। फिर से सुनो और समझो।',mr:'नक्की. पुन्हा ऐक आणि समजून घे.'}
const assess={en:'Try the question on your own first.',hi:'पहले खुद जवाब देने की कोशिश करो।',mr:'आधी स्वतः उत्तर देण्याचा प्रयत्न कर.'}
export function classTwoTeachingHelp(text:string|null,locale:PreviewLocale,prompt:{question:string;localizedQuestion:string;model:string|null;independent:boolean}){
 const normalized=text?.normalize('NFKC').trim().replace(/[.!?।]+$/u,'').trim()||''
 if(!normalized||normalized.length>100||(!repeat.test(normalized)&&!explain.test(normalized)))return null
 const independent=prompt.independent||!prompt.model
 const english=independent?prompt.question:[prompt.question,prompt.model].join(' ')
 const message=independent?assess[locale]:intro[locale]+(locale==='en'?'':' '+prompt.localizedQuestion)
 return {heard:true,retry:true,advance:false,message:locale==='en'?message+' '+english:message,englishReturn:locale==='en'?'':english,teachingSource:'AUTHORED_CLASSROOM_HELP'}
}
