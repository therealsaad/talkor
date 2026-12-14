import type {PreviewLocale} from './teaching-feedback'
export type GreetingKind='salaam'|'hello'|'morning'|'afternoon'|'evening'|'namaste'|'how-are-you'|'thanks'|'goodbye'
type Greeting={kind:GreetingKind;locale:PreviewLocale;canonical:string;fallback:string}
const phrases:Record<GreetingKind,Record<PreviewLocale,string>>={
 salaam:{en:'Wa Alaikum Assalam!',hi:'वालेकुम अस्सलाम!',mr:'वालेकुम अस्सलाम!'},
 hello:{en:'Hello! Nice to see you.',hi:'नमस्ते! तुमसे मिलकर अच्छा लगा।',mr:'नमस्कार! तुला भेटून आनंद झाला.'},
 morning:{en:'Good morning!',hi:'सुप्रभात!',mr:'शुभ सकाळ!'},
 afternoon:{en:'Good afternoon!',hi:'नमस्ते! शुभ दोपहर।',mr:'नमस्कार! शुभ दुपार.'},
 evening:{en:'Good evening!',hi:'शुभ संध्या!',mr:'शुभ संध्याकाळ!'},
 namaste:{en:'Namaste! Nice to see you.',hi:'नमस्ते! तुमसे मिलकर अच्छा लगा।',mr:'नमस्कार! तुला भेटून आनंद झाला.'},
 'how-are-you':{en:'I am doing well, thank you!',hi:'मैं ठीक हूँ, धन्यवाद!',mr:'मी ठीक आहे, धन्यवाद!'},
 thanks:{en:'You are welcome!',hi:'तुम्हारा स्वागत है!',mr:'काही हरकत नाही!'},
 goodbye:{en:'Goodbye! See you again.',hi:'फिर मिलेंगे!',mr:'पुन्हा भेटूया!'},
}
const patterns:readonly [GreetingKind,RegExp,string,PreviewLocale?][]=[
 ['salaam',/^(?:a?s+s[ae]l[ae]+m[ou]?\s*(?:a|aa)l[ae]i?k[ou]m|assalamu\s*alaykum|as salam alaykum|अस्सलामु?\s*(?:अलैकुम|अलयकुम|अलेकुम)|अस्सलाम\s*वालेकुम|السلام عليكم)$/iu,'Assalamualaikum'],
 ['morning',/^(?:good morning|गुड मॉर्निंग)$/iu,'Good morning','en'],
 ['afternoon',/^(?:good afternoon|गुड आफ्टरनून)$/iu,'Good afternoon','en'],
 ['evening',/^(?:good evening|गुड ईवनिंग)$/iu,'Good evening','en'],
 ['morning',/^(?:सुप्रभात|suprabhat)$/iu,'Good morning','hi'],
 ['morning',/^(?:शुभ सकाळ|shubh sakal)$/iu,'Good morning','mr'],
 ['hello',/^(?:hello|hi|hey|हेलो|हैलो|हाय)$/iu,'Hello','en'],
 ['namaste',/^(?:namaste|नमस्ते)$/iu,'Namaste','hi'],
 ['namaste',/^(?:namaskar|नमस्कार)$/iu,'Namaskar'],
 ['how-are-you',/^how are you$/iu,'How are you','en'],
 ['how-are-you',/^(?:aap kaise (?:ho|hain|hai)|kaise ho|आप कैसे हैं|आप कैसी हैं|आप कैसे हो|आप कैसी हो)$/iu,'How are you','hi'],
 ['how-are-you',/^(?:tumhi kase ahat|tumhi kashya ahat|तुम्ही कसे आहात|तुम्ही कशा आहात)$/iu,'How are you','mr'],
 ['thanks',/^(?:thank you|thanks)$/iu,'Thank you','en'],
 ['thanks',/^(?:shukriya|शुक्रिया)$/iu,'Thank you','hi'],
 ['thanks',/^(?:dhanyavad|धन्यवाद)$/iu,'Thank you'],
 ['goodbye',/^(?:bye|goodbye|good bye|बाय|गुडबाय)$/iu,'Goodbye','en'],
]
export function classroomGreeting(transcript:string|null,observed:PreviewLocale):Greeting|null{
 const text=(transcript||'').normalize('NFKC').toLowerCase().trim()
  .replace(/[,.!?।؟]+/gu,' ').replace(/\s+/g,' ').trim()
  .replace(/\s+(?:miss(?: julie)?|teacher|maam|ma'am|madam|मैम|मॅम|मिस(?: जूली| ज्युली)?)$/iu,'')
  .replace(/^(?:miss(?: julie)?|teacher|maam|ma'am|madam|मैम|मॅम)\s+/iu,'')
 for(const [kind,pattern,canonical,preferred] of patterns){
  if(pattern.test(text)){
   const locale=preferred??(kind==='namaste'&&observed==='en'?'hi':observed)
   return {kind,locale,canonical,fallback:phrases[kind][locale]}
  }
 }
 return null
}
// A greeting must actually be reciprocated. Never accept unrelated model praise.
export function matchesGreetingReply(greeting:Greeting,reply:string){
 const lower=reply.toLowerCase()
 switch(greeting.kind){
  case 'salaam':return /wa\s+a?lai?kum\s+as+sala+m|वालेकुम\s+अस्सलाम|वा\s+अलैकुम\s+अस्सलाम/iu.test(lower)
  case 'morning':return /good morning|सुप्रभात|शुभ सकाळ/iu.test(lower)
  case 'afternoon':return /good afternoon|शुभ दोपहर|शुभ दुपार/iu.test(lower)
  case 'evening':return /good evening|शुभ संध्या|शुभ संध्याकाळ/iu.test(lower)
  case 'hello':return /\b(?:hello|hi|hey)\b|नमस्ते|नमस्कार/iu.test(lower)
  case 'namaste':return /namaste|namaskar|नमस्ते|नमस्कार/iu.test(lower)
  case 'how-are-you':return /(?:doing well|i am (?:well|good|fine)|i'm (?:well|good|fine))|ठीक|छान आहे/iu.test(lower)
  case 'thanks':return /welcome|धन्यवाद|स्वागत|हरकत नाही|कोई बात नहीं/iu.test(lower)
  case 'goodbye':return /goodbye|good bye|see you|अलविदा|फिर मिलेंगे|पुन्हा भेटूया/iu.test(lower)
 }
}
