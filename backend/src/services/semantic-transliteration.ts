/** Sarvam can render spoken English as Devanagari. Transliterate only
 * explicitly listed English sounds; native translations never earn English
 * credit. Every normalized phrase is still checked against the exact rubric. */
const englishSounds:Readonly<Record<string,string>>=Object.freeze({
 'बैग':'bag','बॅग':'bag','बैकपैक':'backpack','बॅकपॅक':'backpack',
 'बॉय':'boy','गर्ल':'girl','स्टूडेंट':'student','स्टूडेंट्स':'students','फ्रेंड्स':'friends','चिल्ड्रन':'children','फ्रेंड':'friend','हेलो':'hello','हॅलो':'hello','हाय':'hi','टैग':'tag','लुक':'look','एंड':'and','नेम':'name',
 'बुक':'book','स्कूल':'school','टीचर':'teacher','रेड':'red','ब्लू':'blue','ब्लु':'blue','ग्रीन':'green',
 'येलो':'yellow','येल्लो':'yellow','ब्लैक':'black','ब्लॅक':'black','व्हाइट':'white','व्हाईट':'white','वाइट':'white',
 'पिंक':'pink','ब्राउन':'brown','ब्राऊन':'brown','ऑरेंज':'orange','ऑरेन्ज':'orange','पर्पल':'purple',
 'दिस':'this','धिस':'this','इज़':'is','इज':'is','इट':'it','दैट':'that',
 'लुक्स':'looks','अ':'a','द':'the','आय':'i','सी':'see','कैन':'can','कॅन':'can',
 'हॅव':'have','हैव':'have','माय':'my','गुड':'good','मॉर्निंग':'morning','आफ्टरनून':'afternoon',
 'प्लीज':'please','प्लीज़':'please','थैंक':'thank','थॅंक':'thank','यू':'you','सॉरी':'sorry',
 'एक्सक्यूज':'excuse','एक्सक्यूज़':'excuse','हेल्प':'help','येस':'yes','नो':'no',
 'वेलकम':'welcome','आर':'are','गुडबाय':'goodbye','बाय':'bye','नाइट':'night',
 'देअर':'there','हाउस':'house','रूम':'room','किचन':'kitchen',
 'बेड':'bed','टेबल':'table','डोर':'door','विंडो':'window','विंडोज':'windows','फैन':'fan','फॅन':'fan',
 // Grade 4 opinion vocabulary: recognize English words spoken in Devanagari, never translate native meanings.
 'रियली':'really','रीयली':'really','लाइक':'like','लाईक':'like','प्रिफर':'prefer','प्रीफर':'prefer',
 'एन्जॉय':'enjoy','एंजॉय':'enjoy','मोस्ट':'most','फेवरिट':'favorite','फेवरेट':'favourite',
 'कलर':'color','कलर्':'color','कलर्स':'colors',
 'लाइट':'light','गार्डन':'garden','टू':'two',
 'बॉल':'ball','बॉलून':'balloon','डॉल':'doll','काइट':'kite','कार':'car','टॉय':'toy','टॉप':'top','बॅट':'bat','बैट':'bat','गेम':'game','स्विंग':'swing','स्लाइड':'slide','प्ले':'play','विद':'with','ऑन':'on','गॉट':'got',
})
export function canonicalSpokenEnglish(raw:string):string|null{
 if(!/[\u0900-\u097f]/u.test(raw))return raw
 // No deletion, fuzzy matching, translation or user-controlled instructions.
 const clean=raw.replace(/[.!।]+$/u,'').trim()
 if(!/^[a-z\u0900-\u097f '’]+$/u.test(clean))return null
 const parts=clean.split(/ +/)
 if(parts.length>12)return null
 const mapped=parts.map(word=>/^[a-z]+$/.test(word)?word:Object.prototype.hasOwnProperty.call(englishSounds,word)?englishSounds[word]:null)
 return mapped.some(word=>word===null)?null:mapped.join(' ')
}
