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
 tall:{en:'Tall means having more height than average.',hi:'Tall का मतलब है औसत से ज़्यादा लंबा होना।',mr:'Tall म्हणजे सरासरीपेक्षा जास्त उंच असणे.'},
 short:{en:'Short means not very tall in height.',hi:'Short का मतलब है छोटे कद का होना।',mr:'Short म्हणजे कमी उंचीचा असणे.'},
 kind:{en:'Kind means caring, gentle, and considerate to others.',hi:'Kind यानी दयालु और दूसरों का ख़्याल रखने वाला।',mr:'Kind म्हणजे दयाळू आणि इतरांची काळजी घेणारा.'},
 funny:{en:'Funny means making people laugh with harmless jokes or stories.',hi:'Funny यानी मज़ेदार, जो लोगों को हँसाए।',mr:'Funny म्हणजे मजेदार किंवा विनोदी.'},
 honest:{en:'Honest means telling the truth and doing the right thing.',hi:'Honest यानी ईमानदार और सच बोलने वाला।',mr:'Honest म्हणजे प्रामाणिक आणि खरे बोलणारा.'},
 strong:{en:'Strong means having physical or inner strength and capability.',hi:'Strong यानी मज़बूत और सक्षम।',mr:'Strong म्हणजे मजबूत किंवा ताकदवान.'},
 shy:{en:'Shy means feeling quiet or a little nervous around new people. Being shy is completely okay.',hi:'Shy यानी नए लोगों के सामने थोड़ा शांत या शर्मीला होना। यह बिल्कुल ठीक है।',mr:'Shy म्हणजे नवीन लोकांसमोर शांत किंवा लाजाळू असणे. ते पूर्णपणे चांगले आहे.'},
 curly:{en:'Curly describes hair shaped in soft loops or waves.',hi:'Curly यानी घुँघराले बाल।',mr:'Curly म्हणजे कुरळे केस.'},
 friendly:{en:'Friendly means warm, welcoming, and easy to talk to.',hi:'Friendly यानी दोस्ताना और सबसे प्यार से मिलने वाला।',mr:'Friendly म्हणजे मैत्रीपूर्ण आणि मिळूनमिसळून वागणारा.'},
 helpful:{en:'Helpful means ready to give support to others.',hi:'Helpful यानी दूसरों की मदद करने वाला।',mr:'Helpful म्हणजे इतरांना मदत करणारा.'},
 cheerful:{en:'Cheerful means bright, happy, and positive.',hi:'Cheerful यानी खुशमिज़ाज और प्रसन्न।',mr:'Cheerful म्हणजे आनंदी आणि उत्साही.'},
 patient:{en:'Patient means staying calm while waiting, or a person visiting a doctor or nurse for care.',hi:'Patient का मतलब धैर्य रखने वाला, या डॉक्टर के पास आया मरीज़ होता है।',mr:'Patient म्हणजे संयमी व्यक्ती, किंवा डॉक्टरांकडे तपासणीसाठी आलेला रुग्ण.'},
 polite:{en:'Polite means using kind words like please and thank you.',hi:'Polite यानी विनम्र और अच्छे शब्द बोलने वाला।',mr:'Polite म्हणजे नम्र.'},
 brave:{en:'Brave means trying something new even when you feel nervous.',hi:'Brave यानी बहादुर और हिम्मतवाला।',mr:'Brave म्हणजे धाडसी.'},
 creative:{en:'Creative means having fresh ideas in art, stories, or games.',hi:'Creative यानी नए विचार लाने वाला और रचनात्मक।',mr:'Creative म्हणजे कल्पक किंवा सर्जनशील.'},
 quiet:{en:'Quiet means speaking softly or enjoying calm moments.',hi:'Quiet यानी शांत स्वभाव वाला।',mr:'Quiet म्हणजे शांत.'},
 talkative:{en:'Talkative means enjoying chatting and sharing stories.',hi:'Talkative यानी बातूनी और बातें पसंद करने वाला।',mr:'Talkative म्हणजे बोलका.'},
 caring:{en:'Caring means thinking about how others feel.',hi:'Caring यानी दूसरों की भावनाओं की परवाह करने वाला।',mr:'Caring म्हणजे इतरांची काळजी घेणारा.'},
 generous:{en:'Generous means happy to share books, time, or ideas.',hi:'Generous यानी उदार और बाँटकर खुश होने वाला।',mr:'Generous म्हणजे उदार.'},
 responsible:{en:'Responsible means taking good care of tasks and promises.',hi:'Responsible यानी ज़िम्मेदार।',mr:'Responsible म्हणजे जबाबदार.'},
 hardworking:{en:'Hardworking means putting steady effort into learning.',hi:'Hardworking यानी मेहनती।',mr:'Hardworking म्हणजे कष्टाळू.'},
 respectful:{en:'Respectful means listening kindly and valuing everyone.',hi:'Respectful यानी सबका सम्मान करने वाला।',mr:'Respectful म्हणजे सर्वांचा आदर करणारा.'},
 than:{en:'Than is used when we compare two people or things, like taller than.',hi:'Than का इस्तेमाल तुलना करने के लिए करते हैं, जैसे taller than।',mr:'Than हा शब्द तुलना करताना वापरतात, जसे taller than.'},
 headache:{en:'A headache is an uncomfortable pain inside your head.',hi:'Headache का मतलब सिरदर्द होता है।',mr:'Headache म्हणजे डोकेदुखी.'},
 cough:{en:'A cough is when air pushes out of your throat suddenly with a sound.',hi:'Cough का मतलब खाँसी होता है।',mr:'Cough म्हणजे खोकला.'},
 fever:{en:'A fever is when your body feels unusually warm because you are unwell.',hi:'Fever का मतलब बुख़ार होता है।',mr:'Fever म्हणजे ताप.'},
 pain:{en:'Pain is an uncomfortable hurting feeling in part of the body.',hi:'Pain का मतलब दर्द होता है।',mr:'Pain म्हणजे वेदना किंवा दुखणे.'},
 medicine:{en:'Medicine is something a doctor or parent gives to help someone feel better.',hi:'Medicine का मतलब दवा होता है। इसे हमेशा डॉक्टर या माता-पिता की सलाह से ही लें।',mr:'Medicine म्हणजे औषध. ते नेहमी डॉक्टर किंवा पालकांच्या सल्ल्यानेच घ्यावे.'},
 prescription:{en:'A prescription is a written note from a doctor listing approved care.',hi:'Prescription यानी डॉक्टर की लिखी पर्ची।',mr:'Prescription म्हणजे डॉक्टरांनी लिहून दिलेली चिठ्ठी.'},
 rest:{en:'Rest means quiet relaxing time or sleep so the body recovers.',hi:'Rest का मतलब आराम होता है।',mr:'Rest म्हणजे विश्रांती.'},
 injection:{en:'An injection is a quick care step given by a trained doctor or nurse.',hi:'Injection यानी प्रशिक्षित डॉक्टर या नर्स द्वारा लगाया जाने वाला टीका या इंजेक्शन।',mr:'Injection म्हणजे डॉक्टर किंवा नर्सने दिलेले इंजेक्शन किंवा लस.'},
 hospital:{en:'A hospital is a place where doctors and nurses care for people.',hi:'Hospital का मतलब अस्पताल होता है।',mr:'Hospital म्हणजे रुग्णालय.'},
 thermometer:{en:'A thermometer is a tool that measures body temperature.',hi:'Thermometer तापमान नापने का उपकरण है।',mr:'Thermometer म्हणजे ताप मोजण्याचे साधन.'},
 stethoscope:{en:'A stethoscope is a tool doctors use to listen to heartbeat and breathing.',hi:'Stethoscope से डॉक्टर दिल की धड़कन और साँस सुनते हैं।',mr:'Stethoscope वापरून डॉक्टर हृदयाचे ठोके ऐकतात.'},
 offer:{en:'An offer is a special deal or lower price suggested by a shop.',hi:'Offer का मतलब विशेष छूट या प्रस्ताव होता है।',mr:'Offer म्हणजे सवलतीची योजना किंवा ऑफर.'},
 bill:{en:'A bill shows how much you need to pay for items.',hi:'Bill का मतलब ख़रीदे गए सामान की क़ीमत का काग़ज़ है।',mr:'Bill म्हणजे रकमेची यादी.'},
 receipt:{en:'A receipt is a printed proof you keep after paying.',hi:'Receipt यानी भुगतान के बाद मिलने वाली रसीद।',mr:'Receipt म्हणजे पैसे दिल्याची पावती.'},
 expensive:{en:'Expensive means costing a lot of money.',hi:'Expensive का मतलब महँगा होता है।',mr:'Expensive म्हणजे महाग.'},
 cheaper:{en:'Cheaper means costing less money than another item.',hi:'Cheaper का मतलब दूसरी चीज़ से सस्ता होता है।',mr:'Cheaper म्हणजे दुसऱ्या वस्तूपेक्षा स्वस्त.'},
 quality:{en:'Quality means how well-made, fresh, or strong an item is.',hi:'Quality का मतलब सामान की गुणवत्ता या मजबूती है।',mr:'Quality म्हणजे दर्जा किंवा गुणवत्ता.'},
 exchange:{en:'Exchange means trading an item for another size or colour at the shop.',hi:'Exchange का मतलब सामान बदलना होता है।',mr:'Exchange म्हणजे वस्तू बदलून घेणे.'},
 size:{en:'Size describes how big or small clothes or shoes are.',hi:'Size का मतलब कपड़ों या जूतों का माप है।',mr:'Size म्हणजे आकार किंवा माप.'},
 discount:{en:'A discount is a smaller amount taken off the normal price.',hi:'Discount का मतलब क़ीमत में छूट होता है।',mr:'Discount म्हणजे किमतीतील सूट.'},
 customer:{en:'A customer is a person who buys or looks at items in a shop.',hi:'Customer का मतलब ग्राहक होता है।',mr:'Customer म्हणजे ग्राहक.'},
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
