import raw from './hello-guided-spoken-support.json'
import {reviewedGuidedPicture,type PictureStep} from './reviewed-picture-context'
import {guidedSteps,type GuidedStep} from './guided-classroom'
import {teachingSpeechLocale,type PreviewLocale,type TeachingPrompt} from './teaching-feedback'
type NativeLocale=Exclude<PreviewLocale,'en'>
const support:Readonly<Record<string,Readonly<Record<NativeLocale,string>>>>=raw
if(Object.keys(support).length!==guidedSteps.length||guidedSteps.some(step=>!support[step.id]?.hi?.trim()||!support[step.id]?.mr?.trim()))throw Error('Incomplete spoken support')
export const spokenLanguage=(locale:PreviewLocale)=>locale==='mr'?'mr-IN':locale==='hi'?'hi-IN':'en-IN'
export const spokenPraise=(locale:PreviewLocale)=>({en:'Well done!',hi:'शाबाश! बहुत अच्छा!',mr:'शाब्बास! खूप छान!'})[locale]
export const spokenRetry=(locale:PreviewLocale)=>({en:'Take your time. Try saying it again.',hi:'कोई जल्दी नहीं। आराम से फिर कोशिश करो।',mr:'घाई नाही. निवांतपणे पुन्हा प्रयत्न करा.'})[locale]
export const spokenEncouragement=(locale:NativeLocale)=>locale==='hi'?'कोई बात नहीं।':'काही हरकत नाही.'
export const guidedSpokenSupport=(step:GuidedStep,locale:NativeLocale)=>support[step.id][locale]
export function legacySpokenSupport(prompt:TeachingPrompt,locale:NativeLocale){
 // Keep English example words in the reviewed Priya clip, not a home-language voice.
 return prompt.locale[locale].replace(/\bHello\b/gi,locale==='hi'?'अभिवादन':'अभिवादन').replace(/\bTeacher\b/gi,locale==='hi'?'शिक्षक':'शिक्षक')+(locale==='hi'?' अंग्रेज़ी में बोलो।':' इंग्रजीत बोला.')
}
/** Detected home language overrides the starting preference. A correctly spoken English
 * answer does not erase the child's preferred teaching language. Shared-script ambiguity
 * falls back to the preference without claiming a language was detected. */
export function spokenSupportLocale(transcript:string|null,detected:unknown,preferred:PreviewLocale){
 const observed=teachingSpeechLocale(transcript,detected)
 return observed==='en'?preferred:observed
}
export function localizedCheckpointFeedback(locale:NativeLocale,accepted:boolean,independent:boolean,supportText:string,englishExample:string){
 return {message:accepted?spokenPraise(locale):independent?spokenRetry(locale):spokenEncouragement(locale)+' '+supportText,language:spokenLanguage(locale),coachingLocale:locale,englishReturn:accepted?'':independent?'Try in English.':englishExample}
}

/** The guided classroom follows the most recent recognized utterance, in both
 * directions. Only silence or an ambiguous unidentified script retains the
 * previous language. Distinctive Hinglish/Marathi words override en-IN STT hints.
 */
export function automaticSpokenLocale(transcript:string|null,detected:unknown,previous:PreviewLocale):PreviewLocale{
 const text=transcript?.normalize('NFC').trim()||''
 if(!text)return previous
 const lexical=teachingSpeechLocale(text,undefined)
 if(lexical!=='en')return lexical
 const words=text.toLowerCase().replace(/[.!?,]/g,'').trim()
 // Sarvam can tag a short borrowed English classroom word as the home language.
 if(/^(?:hello|hi|good morning|good afternoon|good evening|goodbye|bye|thank you|thanks|yes|no|book|bag|pen|pencil|teacher|friend|school|look|tag|cat|bat|my name is [a-z]+|i am [a-z]+|i'm [a-z]+)$/.test(words))return 'en'
 if(detected==='hi-IN')return 'hi'
 if(detected==='mr-IN')return 'mr'
 if(detected==='en-IN')return 'en'
 return /[^\u0000-\u007f]/u.test(text)?previous:'en'
}


/** Repeat only the already presented, server-authored recall question.
 * A native-locale encouragement and English prompt use separate TTS voices. */
export function independentRecallRetry(step:PictureStep,locale:PreviewLocale,encouragement=spokenRetry(locale)){
 const picture=reviewedGuidedPicture(step)
 const introduction=picture?picture.pictureContext.retryHint[locale]:encouragement
 return {message:locale==='en'?introduction+' '+step.text:introduction,englishReturn:locale==='en'?'':step.text}
}
