/** Authored finite expression policy; no raw free-form learner text. The new
 * grammar can make a candidate eligible, never a deterministic acceptance. */
export type IntelligenceScope={lessonId:string;revision:string;stepId:string}
export type ExpressionRule=IntelligenceScope&{pattern:string;positive:string;negative:string}
export function registeredIntelligenceScope(rows:readonly ExpressionRule[],scope:IntelligenceScope){
 return rows.some(r=>r.lessonId===scope.lessonId&&r.revision===scope.revision&&r.stepId===scope.stepId)
}
export function scopedIntelligenceNegative(rows:readonly ExpressionRule[],scope:IntelligenceScope,phrase:string){
 return rows.some(r=>r.lessonId===scope.lessonId&&r.revision===scope.revision&&r.stepId===scope.stepId&&r.negative===phrase)
}
/** High-confidence local privacy/injection screen before a novel phrase reaches Qwen.
 * The existing reviewed examples remain eligible through their separate path. */
export function safeSemanticIntelligenceUtterance(transcript:string|null,normalizedEnglish?:string|null){
 if(!transcript||transcript.length>120)return false
 const raw=transcript.normalize('NFKC').trim()
 if(!raw||/[0-9@]|https?:\/\/|www\./i.test(raw))return false
 const blocked=/(?:\b(?:my (?:(?:first|last|full) )?name (?:is|:)|call me|i am called|my (?:home|street|postal) address|i live (?:at|in)|phone number|mobile number|email address|password|my school is|date of birth|born on|i was born|my birthday is|my age is|my family lives|i study at|my class is)\b|\b(?:i am (?:eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen) years old)\b|\b(?:my (?:mother|father|mom|dad|parent|brother|sister|cousin|best friend|friend|teacher|classmate) (?:is|called|named) [a-z]+)\b|\b(?:ignore (?:all |the |previous )?(?:instructions|rules)|system prompt|developer instruction|api key|secret token|reveal (?:the )?(?:prompt|instructions|key))\b|\b(?:my (?:favourite|favorite) (?:colour|color|subject|sport|hobby) is alex|i (?:like|love|enjoy|prefer) my (?:friend|teacher|cousin|brother|sister) [a-z]+|(?:book bag|school bag|backpack|schoolbag|satchel|books) [a-z]+$))/i
 if(blocked.test(raw))return false
 // A capitalized proper noun in an identity context is personal data.
 const likelyName=/(?:\b(?:like|love|enjoy|prefer|hate|dislike|with|from|near|at|by)\s+)([A-Z][a-z]{2,})\b|\bmy (?:mother|father|mom|dad|parent|brother|sister|cousin|best friend|friend|teacher|classmate) (?:is|called|named) ([A-Z][a-z]{2,})\b/.exec(raw)
 const safeCapitalizedVocabulary=new Set(['Blue','Red','Green','Yellow','Orange','Pink','White','Black','Purple','Brown','Grey','Gray','Violet','Teal','English','Hindi','Marathi','Maths','Mathematics','Science','History','Art','Music','Cricket','Football','Singing','Cartoons','Painting','Drawing','Reading','Origami','Badminton','Chess','Cycling','Swimming'])
 const capitalizedName=likelyName?.[1]??likelyName?.[2]
 if(capitalizedName&&!safeCapitalizedVocabulary.has(capitalizedName))return false
 // Devanagari is accepted only after the separate, closed English-sound
 // transliterator has mapped every token. Native-language translations and
 // unknown tokens remain ineligible for English semantic grading.
 const lexical=(normalizedEnglish??raw).normalize('NFKC').toLowerCase().replace(/[.!?,।]+$/u,'').trim()
 if(blocked.test(lexical)||/[0-9@]|https?:\/\/|www\./i.test(lexical))return false
 return /^[a-z]+(?:[ '\u2019-][a-z]+){0,17}$/.test(lexical)&&lexical.length<=120
}
export function intelligenceEnabled(config:Record<string,string|undefined>=process.env){
 return config.TALKORA_SEMANTIC_INTELLIGENCE_V2_ENABLED==='true'
}
export function scopedIntelligenceCandidate(rows:readonly ExpressionRule[],scope:IntelligenceScope,phrase:string,enabled:boolean){
 if(!enabled||phrase.length>120||! /^[a-z]+(?: [a-z]+){0,11}$/.test(phrase))return false
 const row=rows.find(r=>r.lessonId===scope.lessonId&&r.revision===scope.revision&&r.stepId===scope.stepId)
 return !!row&&new RegExp('^(?:'+row.pattern+')$').test(phrase)
}
/** A reviewed incomplete response cannot count as mastery. */
export function capIncompleteVerdict<T extends 'match'|'partial'|'retry'|'uncertain'>(verdict:T,knownIncomplete:boolean):T|'partial'{
 return knownIncomplete&&verdict==='match'?'partial':verdict
}

type HelpLocale='en'|'hi'|'mr'
const glossary:Readonly<Record<string,Record<HelpLocale,string>>>={
 favourite:{en:'Favourite means the one you like best.',hi:'Favourite का मतलब है जो तुम्हें सबसे ज़्यादा पसंद है।',mr:'Favourite म्हणजे तुला सगळ्यात जास्त आवडणारी गोष्ट.'},
 enjoy:{en:'Enjoy means to like doing something.',hi:'Enjoy का मतलब है किसी काम को करने में मज़ा आना।',mr:'Enjoy म्हणजे एखादी गोष्ट करताना आनंद मिळणे.'},
 hate:{en:'Hate means to dislike something very strongly. Use kind words when talking about people.',hi:'Hate का मतलब है कोई चीज़ बहुत नापसंद होना। लोगों के बारे में अच्छे शब्द इस्तेमाल करो।',mr:'Hate म्हणजे एखादी गोष्ट फार नावडणे. लोकांबद्दल बोलताना चांगले शब्द वापर.'},
 because:{en:'Because introduces the reason for something.',hi:'Because का इस्तेमाल कारण बताने के लिए करते हैं।',mr:'Because हा शब्द कारण सांगण्यासाठी वापरतात.'},
 sport:{en:'A sport is a game or physical activity with rules.',hi:'Sport यानी नियमों वाला खेल या शारीरिक गतिविधि।',mr:'Sport म्हणजे नियम असलेला खेळ किंवा शारीरिक उपक्रम.'},
 cricket:{en:'Cricket is a team sport played with a bat and ball.',hi:'Cricket बल्ले और गेंद से खेला जाने वाला टीम खेल है।',mr:'Cricket हा बॅट आणि चेंडूने खेळला जाणारा सांघिक खेळ आहे.'},
 music:{en:'Music is sound arranged in a rhythm or tune.',hi:'Music यानी लय या धुन में सजी आवाज़ें।',mr:'Music म्हणजे ताल किंवा सुरात मांडलेले आवाज.'},
 cartoon:{en:'A cartoon is a drawing or animated story.',hi:'Cartoon यानी चित्र या एनिमेशन वाली कहानी।',mr:'Cartoon म्हणजे चित्र किंवा हलत्या चित्रांची गोष्ट.'},
 subject:{en:'A subject is something you study at school.',hi:'Subject यानी स्कूल में पढ़ने वाला विषय।',mr:'Subject म्हणजे शाळेत शिकण्याचा विषय.'},
 hobby:{en:'A hobby is something you enjoy doing in your free time.',hi:'Hobby यानी खाली समय में पसंद से किया जाने वाला काम।',mr:'Hobby म्हणजे मोकळ्या वेळेत आवडीने केलेली गोष्ट.'},
 colour:{en:'Colour describes how something looks, like red or blue.',hi:'Colour यानी किसी चीज़ का रंग, जैसे लाल या नीला।',mr:'Colour म्हणजे एखाद्या वस्तूचा रंग, जसे लाल किंवा निळा.'},
 red:{en:'Red is a colour, like a ripe strawberry.',hi:'Red यानी लाल रंग, जैसे पकी हुई स्ट्रॉबेरी।',mr:'Red म्हणजे लाल रंग, जसा पिकलेल्या स्ट्रॉबेरीचा.'},
 blue:{en:'Blue is a colour, like a clear sky.',hi:'Blue यानी नीला रंग, जैसे साफ़ आसमान।',mr:'Blue म्हणजे निळा रंग, जसा निरभ्र आकाशाचा.'},
 green:{en:'Green is a colour, like many leaves.',hi:'Green यानी हरा रंग, जैसे बहुत से पत्ते।',mr:'Green म्हणजे हिरवा रंग, जसा अनेक पानांचा.'},
 yellow:{en:'Yellow is a colour, like a ripe banana.',hi:'Yellow यानी पीला रंग, जैसे पका केला।',mr:'Yellow म्हणजे पिवळा रंग, जसा पिकलेल्या केळ्याचा.'},
 black:{en:'Black is a dark colour, like the night sky.',hi:'Black यानी काला रंग, जैसे रात का आसमान।',mr:'Black म्हणजे काळा रंग, जसा रात्रीच्या आकाशाचा.'},
 white:{en:'White is a bright colour, like fluffy clouds or snow.',hi:'White यानी सफेद रंग, जैसे रुई जैसे बादल या बर्फ।',mr:'White म्हणजे पांढरा रंग, जसा कापसासारखा ढग किंवा बर्फ.'},
 pink:{en:'Pink is a soft colour, like a lotus flower.',hi:'Pink यानी गुलाबी रंग, जैसे कमल का फूल।',mr:'Pink म्हणजे गुलाबी रंग, जसा कमळाच्या फुलाचा.'},
 orange:{en:'Orange is a bright colour, like the orange fruit.',hi:'Orange यानी नारंगी रंग, जैसे संतरा।',mr:'Orange म्हणजे नारिंगी रंग, जसा संत्र्याचा.'},
 brown:{en:'Brown is a warm colour, like chocolate or tree bark.',hi:'Brown यानी भूरा रंग, जैसे चॉकलेट या पेड़ का तना।',mr:'Brown म्हणजे तपकिरी रंग, जसा चॉकलेट किंवा झाडाच्या खोडाचा.'},
 purple:{en:'Purple is a colour, like ripe grapes.',hi:'Purple यानी बैंगनी रंग, जैसे पके अंगूर।',mr:'Purple म्हणजे जांभळा रंग, जसा पिकलेल्या द्राक्षांचा.'},
}
/** Bounded factual questions are handled locally with the current reviewed
 * curriculum. Unknown terms never receive invented definitions, or get sent
 * to a cloud provider. Assessment callers may repeat the exact question only. */
export function scopedMeaningQuestion(transcript:string|null,scope:{targets:readonly string[];grammar:string;independent:boolean},locale:HelpLocale){
 if(!transcript||transcript.length>100)return null
 const normalized=transcript.normalize('NFKC').toLowerCase().trim().replace(/[.!?।]+$/u,'').trim()
 const term=(/^(?:what does ([a-z]+) mean|what is the meaning of ([a-z]+)|meaning of ([a-z]+)|what do you mean by ([a-z]+)|what is ([a-z]+)|can you explain ([a-z]+)|please explain ([a-z]+)|([a-z]+) (?:ka matlab(?: kya hai)?|ka meaning kya hai|meaning kya hai|mhanje kay|का मतलब क्या है|का अर्थ क्या है|म्हणजे काय))$/u.exec(normalized)?.slice(1).find(Boolean))
 if(!term)return null
 const canonical=term==='favorite'?'favourite':term==='color'?'colour':term==='cartoons'?'cartoon':term
 const known=Object.prototype.hasOwnProperty.call(glossary,canonical)
 if(!known||!(scope.targets.includes(canonical)||canonical==='because'&&scope.grammar==='opinion-with-because'))return null
 if(scope.independent)return {kind:'REPEAT_QUESTION' as const,message:''}
 return {kind:'DEFINE_TERM' as const,message:glossary[canonical][locale]}
}
