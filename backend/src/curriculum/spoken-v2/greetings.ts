import sessions from './greetings-turns.json'
import type { PreviewLocale, TeachingPrompt } from './teaching-feedback'

export const greetingsId = 'spoken-v2-g02-l01'
export const greetingsPrompts: TeachingPrompt[] = sessions.map(({id,words,independent,turns}) => {
  const {question,model,hi,mr} = turns[0]
  return {id,words,independent,question,model,locale:{hi,mr}}
})

// Full utterances only. Never treat matching words as an acoustic score.
const morning = /^good morning(?: teacher| miss julie| maam| mam| madam| sir)?$/
const please = /^(please|(?:can i have |may i have )?a pencil please|(?:may|can) i please (?:have|borrow) (?:a|your) pencil|please (?:give|lend) me a pencil)$/
const thanks = /^(thank you|thanks)( so much| very much)?( teacher| miss julie| maam)?$/
const sorry = /^(i am |im )?(so |very )?sorry( teacher| miss julie| about that)?$/
const excuse = /^excuse me( please| teacher| miss julie| maam)?$/
const help = /^(help( me)?( please)?|please help( me)?|(?:can|could|will) you (?:please )?help me(?: please)?)$/
const entry = /^(please )?may i (please )?come in( please| teacher| maam)?$/
const role = /^good morning (teacher|maam|miss julie|sir|madam) (please )?may i (please )?come in( please)?$/
const answers: RegExp[][] = [
  [morning], [/^good afternoon(?: teacher| miss julie| maam| mam| sir| madam)?$/], [please],
  [thanks,/^(youre |you are )?welcome$/,/^welcome( to (our|my|the) class(room)?)?$/], [sorry], [excuse], [help],
  [/^yes please$/, /^no (thank you|thanks)$/],
  [/^good morning( teacher| miss julie)?$/, /^good night( mum| mom| mother| mummy)?$/, /^(goodbye|good bye|bye|bye bye|goodbye bye)( friend)?$/],
  [/^yes yes help good book good book$/], [entry],
  [entry,/^can i (please )?sit here( please)?$/],
  [role,/^yes welcome( in)?$/], [sorry,excuse,help], [role],
  [please,thanks,sorry,excuse,help,role],
]

export function greetingTurn(id:string, part:number) {
  const i = sessions.findIndex(s => s.id === id)
  const cue = sessions[i]?.turns[part]
  const expected = answers[i]?.[part]
  if (!cue || !expected) return null
  const independent = sessions[i].independent
  const model = independent ? null : cue.model
  const teaching = !independent && 'teach' in cue ? cue.teach : null
  return {
    ...cue, model, independent,
    opening: i===0,
    text: teaching ? teaching.en+' '+cue.question : cue.question,
    hi: teaching ? teaching.hi+' '+cue.hi : cue.hi,
    mr: teaching ? teaching.mr+' '+cue.mr : cue.mr,
    accepts: (text:string) => expected.test(text.toLowerCase().replace(/['’]/g,'').replace(/[.,!?।\s]+/g,' ').trim()),
  }
}

export function greetingFeedback(turn:NonNullable<ReturnType<typeof greetingTurn>>, transcript:string, locale:PreviewLocale, semanticAccepted?:boolean) {
  const heard = !!transcript.trim()
  const advance = heard && (semanticAccepted ?? turn.accepts(transcript))
  if (advance && turn.opening) {
    const praise={en:'Perfect! Well done!',hi:'बिल्कुल सही! शाबाश!',mr:'अगदी बरोबर! शाबास!'}
    return {heard,advance,retry:false,message:praise[locale],englishReturn:''}
  }
  const messages = {
    en: ['I could not hear you. Try again.', 'Nice work! You used the right words.', 'Take your time. Try again in English.'],
    hi: ['आवाज़ नहीं आई। फिर कोशिश करो।','शाबाश! तुमने सही शब्द बोले।','आराम से फिर अंग्रेज़ी में बोलो।'],
    mr: ['आवाज आला नाही. पुन्हा प्रयत्न कर.', 'छान! तू योग्य शब्द वापरलेस.', 'सावकाश पुन्हा इंग्रजीत बोल.'],
  }
  const message = heard && turn.opening ? {
    en:'Almost! It is morning, so try saying good morning.',
    hi:'अभी सुबह है। फिर से सुबह का अभिवादन करो।',
    mr:'आता सकाळ आहे. पुन्हा सकाळचे अभिवादन कर.',
  }[locale] : messages[locale][!heard ? 0 : advance ? 1 : 2]
  const hint = !advance && heard && !(turn.opening && locale==='en') && turn.model ? turn.model.replace(/ • /g,' ') : ''
  return {heard,advance,retry:!advance,message:locale==='en' && hint ? message+' '+hint : message,
    englishReturn:locale!=='en' ? hint : ''}
}

