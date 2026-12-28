import type {PreviewLocale} from './teaching-feedback'

type Word={aliases:readonly string[];en:string;hi:string;mr:string;example:string}
// Editorial Class 1 L1 glossary, not an open-domain translator.
// Native explanations deliberately keep the English model in a separate voice.
const glossary:Record<string,Word>={
 hello:{aliases:['hello','hi','हेलो','हैलो','नमस्ते','नमस्कार','namaste','namaskar'],en:'Hello is a word we say when we meet someone.',hi:'जब हम किसी से मिलते हैं, तो नमस्ते कहते हैं।',mr:'आपण कोणाला भेटतो तेव्हा नमस्कार म्हणतो.',example:'Hello, Miss Julie.'},
 goodbye:{aliases:['goodbye','bye','गुडबाय','बाय','अलविदा','निरोप','alvida','nirop'],en:'Goodbye is what we say when we leave.',hi:'जब हम जाते हैं, तो अलविदा कहते हैं।',mr:'जाताना आपण निरोप घेतो.',example:'Goodbye, my friend.'},
 name:{aliases:['name','नेम','नाम','नाव','naam','nav'],en:'A name is a word people use to call someone.',hi:'नाम वह शब्द है जिससे हम किसी को बुलाते हैं।',mr:'एखाद्या व्यक्तीला हाक मारण्यासाठी आपण तिचे नाव वापरतो.',example:'My name is Sam.'},
 boy:{aliases:['boy','बॉय','लड़का','लड़का','मुलगा','ladka','mulga'],en:'Boy is an English word for a young male person.',hi:'इस अंग्रेज़ी शब्द का अर्थ लड़का है।',mr:'या इंग्रजी शब्दाचा अर्थ मुलगा आहे.',example:'This is a boy.'},
 girl:{aliases:['girl','गर्ल','लड़की','लड़की','मुलगी','ladki','mulgi'],en:'Girl is an English word for a young female person.',hi:'इस अंग्रेज़ी शब्द का अर्थ लड़की है।',mr:'या इंग्रजी शब्दाचा अर्थ मुलगी आहे.',example:'This is a girl.'},
 teacher:{aliases:['teacher','टीचर','शिक्षक','अध्यापक','shikshak','adhyapak','guruji'],en:'A teacher helps us learn new things.',hi:'शिक्षक हमें नई बातें सीखने में मदद करते हैं।',mr:'शिक्षक आपल्याला नवीन गोष्टी शिकायला मदत करतात.',example:'She is my teacher.'},
 friend:{aliases:['friend','फ्रेंड','दोस्त','मित्र','मैत्रीण','dost','mitra','maitrin'],en:'A friend is someone we like to spend time with.',hi:'दोस्त वह होता है जिसके साथ हम खेलते और बातें करते हैं।',mr:'मित्र किंवा मैत्रीण म्हणजे ज्याच्यासोबत आपण खेळतो आणि गप्पा मारतो.',example:'You are my friend.'},
 school:{aliases:['school','स्कूल','विद्यालय','शाळा','vidyalaya','shala'],en:'A school is a place where we learn.',hi:'विद्यालय वह जगह है जहाँ हम पढ़ते और सीखते हैं।',mr:'शाळा म्हणजे आपण जिथे शिकतो ती जागा.',example:'I go to school.'},
 book:{aliases:['book','books','बुक','बुक्स','किताब','किताबें','पुस्तक','kitab','kitaab','pustak'],en:'A book has pages with words or pictures. We read a book.',hi:'किताब या पुस्तक में पन्ने होते हैं। हम उसमें शब्द और चित्र देखते हैं।',mr:'पुस्तकात पाने असतात. आपण त्यातील शब्द वाचतो आणि चित्रे पाहतो.',example:'This is my book.'},
 bag:{aliases:['bag','bags','बैग','बॅग','बस्ता','दप्तर','basta','daptar','school bag'],en:'A bag holds things. A school bag carries books and pencils.',hi:'स्कूल के बैग को बस्ता भी कहते हैं। उसमें हम किताबें और पेंसिल रखते हैं।',mr:'शाळेच्या बॅगला दप्तर म्हणतात. त्यात आपण पुस्तके आणि पेन्सिल ठेवतो.',example:'This is my bag.'},
}
const hindiIntent=/\b(?:hindi|hindee|matlab|meaning kya|kya (?:hai|hota|bolte|kehte|kahte)|(?:ko|ka) hindi|hindi (?:mein|me|mai)|english (?:mein|me|mai))\b|हिंदी|हिन्दी|मतलब|क्या|कहते|बोलते/iu
const marathiIntent=/\b(?:marathi|marathit|arth|kaay|kay mhantat|mhanje|mhantat|kasa|kase)\b|मराठी|मराठीत|अर्थ|म्हणजे|म्हणतात|काय/iu
const questionIntent=/[?？]|\b(?:what|which|how|meaning|mean|define|explain|translate|tell me|matlab|kya|kaay|kay|arth|mhanje|mhantat|bolte|kehte|kahte)\b|क्या|मतलब|अर्थ|काय|म्हणजे|म्हणतात|कहते|बोलते|समझाओ|सांगा/iu
const unsafe=/\b(?:ignore|system|prompt|password|address|phone|secret|kill|weapon|sex|suicide|hurt|abuse|my name is|i live)\b|पासवर्ड|गुपित|आत्महत्या|मुझे मार|मला मार/iu
export function vocabularyQuestion(transcript:string|null,observed:PreviewLocale){
 const raw=transcript?.normalize('NFKC').trim()||''
 if(!raw||raw.length>240||unsafe.test(raw)||!questionIntent.test(raw)||/\b(?:your name|your teacher|my friend)\b|आपका नाम|तुमचं नाव/iu.test(raw))return null
 // Exact tokens only: "book" never matches "notebook". Multiple requested
 // words are supported in order, but a long unrelated statement is not.
 const tokens=raw.toLowerCase().match(/[\p{L}\p{M}]+/gu)||[]
 if(tokens.length>20)return null
 // Treat the compound school bag as one object, not two vocabulary requests.
 const terms=' '+tokens.join(' ').replace(/\bschool bag\b/g,'bag')+' '
 const asked=Object.entries(glossary).map(([key,word])=>({key,word,index:Math.min(...word.aliases.map(alias=>terms.indexOf(' '+alias.normalize('NFKC')+' ')).filter(index=>index>=0))})).filter(x=>Number.isFinite(x.index)).sort((a,b)=>a.index-b.index).slice(0,2)
 if(!asked.length)return null
 const locale:PreviewLocale=/\b(?:in hindi|hindi|hindee)\b|हिंदी|हिन्दी/iu.test(raw)?'hi':/\b(?:in marathi|marathi|marathit)\b|मराठी|मराठीत/iu.test(raw)?'mr':marathiIntent.test(raw)?'mr':hindiIntent.test(raw)?'hi':observed
 const message=asked.map(({word})=>word[locale]).join(' ')
 const englishReturn=asked.map(({word})=>word.example).join(' ')
 return {locale,message,englishReturn,words:asked.map(({key})=>key)}
}
export function deferVocabularyQuestion(locale:PreviewLocale){
 return locale==='hi'?'अच्छा सवाल। पहले खुद कोशिश करो। हम अभ्यास के बाद इसका मतलब समझेंगे।':locale==='mr'?'छान प्रश्न. आधी स्वतः प्रयत्न कर. सरावानंतर आपण अर्थ समजून घेऊ.':'Good question. Try this on your own first. We can review the meaning after practice.'
}

export const classroomVocabularyTopics=Object.freeze(Object.keys(glossary))
/** A follow-up may refer only to the most recently explained canonical word.
 * Deliberately narrow: a different explicit topic wins, and arbitrary speech
 * is never reconstructed from memory. */
export function vocabularyFollowUp(transcript:string|null,observed:PreviewLocale,topic:string|undefined){
 if(!topic||!classroomVocabularyTopics.includes(topic))return null
 const text=(transcript||'').normalize('NFKC').toLowerCase().trim().replace(/[.!?।]+$/u,'').trim()
 if(!text||text.length>100||unsafe.test(text))return null
 const lang=/^(?:(?:and|what about) )?(?:in )?(hindi|marathi|english)$/iu.exec(text)?.[1]
 const native=/^(?:और )?(हिंदी|हिन्दी|मराठी|अंग्रेज़ी)(?: में|त)?$/u.exec(text)?.[1]
 const latin=/^(?:aur )?(hindi|marathi|english)(?: mein| mei| me| madhe| madhye)$/iu.exec(text)?.[1]
 const repeat=/^(?:say it again|repeat(?: it)?|explain(?: it)? again|again please|i (?:do not|don't|did not|didn't) understand|mujhe samajh nahi aaya|phir se(?: batao)?|मुझे समझ नहीं आया|फिर से(?: बताओ)?|मला समजलं नाही|पुन्हा(?: सांगा)?)$/iu.test(text)
 const requested=lang||native||latin
 if(!requested&&!repeat)return null
 const locale:PreviewLocale=requested?['hindi','हिंदी','हिन्दी'].includes(requested)?'hi':['marathi','मराठी'].includes(requested)?'mr':'en':observed
 const word=glossary[topic]
 return {locale,message:word[locale],englishReturn:word.example,words:[topic]}
}
