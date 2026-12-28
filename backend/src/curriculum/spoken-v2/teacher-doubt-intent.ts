import type {PreviewLocale} from './teaching-feedback'
export function teacherIdentityQuestion(value:string|null,observed:PreviewLocale){
 const text=(value||'').normalize('NFKC').trim().toLowerCase().replace(/[?!.।]+$/u,'').trim()
 if(/^(?:what is your name|what's your name|your name please|who are you)$/.test(text))return 'en' as const
 if(/^(?:aapka naam kya (?:hai|h)|aap ka naam kya (?:hai|h)|aap kaun (?:ho|hain)|आपका नाम क्या है|आप कौन हैं)$/.test(text))return 'hi' as const
 if(/^(?:tumcha nav kay aahe|tumhi kon ahat|तुमचं नाव काय आहे|तुमचे नाव काय आहे|तुम्ही कोण आहात)$/.test(text))return 'mr' as const
 return /^(?:miss julie)\s+who are you$/.test(text)?observed:null
}
export function teacherIdentityReply(locale:PreviewLocale){
 return locale==='hi'?'मैं मिस जूली हूँ। मैं तुम्हें अंग्रेज़ी सीखने में मदद करती हूँ।':locale==='mr'?'मी मिस ज्युली आहे. मी तुला इंग्रजी शिकायला मदत करते.':"I'm Miss Julie, your English teacher."
}
export function matchesTeacherIdentity(reply:string,locale:PreviewLocale){
 return locale==='en'?/\bmiss julie\b/i.test(reply):/मिस\s+(?:जूली|जुली|ज्युली)/u.test(reply)
}
/** Questions and requests for help are dialogue, not an answer to grade.
 * This only controls cue repetition; the existing server owns acceptance. */
export function directTeachingDoubt(value:string|null){
 const text=(value||'').normalize('NFKC').trim().toLowerCase()
 return /[?？]$|^(?:why|what|how|where|when|who|which|can you|could you|please explain|please repeat|tell me)\b|\b(?:don['’]?t understand|do not understand|samajh nahi|samajh nahin|kya hai|ka matlab|kay aahe|mhanje kay)\b|क्या|मतलब|समझ नहीं|समजलं नाही|समजले नाही|म्हणजे|काय/u.test(text)
}
