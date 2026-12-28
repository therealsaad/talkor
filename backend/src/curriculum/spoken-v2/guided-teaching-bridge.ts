import type {GuidedStep} from './guided-classroom'
import type {PreviewLocale} from './teaching-feedback'

type NativeLocale=Exclude<PreviewLocale,'en'>
// Editorial pilot vocabulary, scoped to current approved English target only.
// Shared words retain the detected locale; independent recall never gives hints.
const words:Record<string,Record<NativeLocale,readonly string[]>>={
 hello:{hi:['नमस्ते','नमस्कार','namaste','namaskar'],mr:['नमस्कार','नमस्ते','namaskar','namaste']},
 goodbye:{hi:['अलविदा','विदा','alvida'],mr:['निरोप','nirop']},
 boy:{hi:['लड़का','लड़का','ladka'],mr:['मुलगा','mulga']},
 girl:{hi:['लड़की','लड़की','ladki'],mr:['मुलगी','mulgi']},
 teacher:{hi:['शिक्षक','अध्यापक','shikshak','adhyapak'],mr:['शिक्षक','गुरुजी','shikshak','guruji']},
 friend:{hi:['दोस्त','मित्र','dost','mitra'],mr:['मित्र','मैत्रीण','mitra','maitrin']},
 school:{hi:['विद्यालय','vidyalaya'],mr:['शाळा','shala']},
 book:{hi:['किताब','पुस्तक','kitab','kitaab','pustak'],mr:['पुस्तक','pustak']},
 bag:{hi:['बस्ता','basta'],mr:['दप्तर','daptar']},
}
export function guidedTranslation(step:GuidedStep,transcript:string|null,preferred:PreviewLocale){
 if(!step.listenAfter||step.independent||!transcript)return null
 const term=transcript.normalize('NFKC').toLowerCase().trim().replace(/[.!।]+$/u,'').trim()
 const matches=step.targets.flatMap(target=>words[target]?(['hi','mr'] as const).filter(locale=>words[target][locale].some(v=>v.normalize('NFKC')===term)).map(locale=>({target,locale})):[])
 if(!matches.length)return null
 const selected=matches.find(m=>m.locale===preferred)??(matches.length===1?matches[0]:null)
 if(!selected)return null
 const {target,locale}=selected
 return {target,locale,message:locale==='hi'?'हाँ, तुमने सही चीज़ पहचानी। अब इसका अंग्रेज़ी शब्द बोलो।':'हो, तू योग्य गोष्ट ओळखलीस. आता तिचा इंग्रजी शब्द बोल.',englishReturn:'Say '+target+'.'}
}
/** A generated teacher must never announce correctness for a rejected answer. */
export function hasFalsePraise(reply:string){
 return /\b(?:correct answer|you are correct|you got it|exactly right|that s right|that's right|you said it correctly|perfect answer|well done|great job|very good)\b|सही जवाब|बिल्कुल सही|तुमने सही कहा|शाबाश|बरोबर उत्तर|अगदी बरोबर|शाब्बास/iu.test(reply)
}
