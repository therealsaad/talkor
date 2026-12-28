import hello from './semantic-hello-lesson-wide.json'


/** Server-reviewed scene evidence, scoped to the exact authored task. */
export type PictureContext={description:string;singular:string[];plural:string[];retryHint:Record<'en'|'hi'|'mr',string>}
type PictureRubric={pictureContext?:PictureContext;matches:string[]}
export type PictureStep={id?:string;text:string;targets?:readonly string[];listenAfter?:boolean;independent?:boolean;cue?:unknown}
export function reviewedGuidedPicture(step:PictureStep){
 // Do not apply a generic picture synonym to different questions or lesson revisions.
 const row=hello.find(r=>r.stepId===step.id&&r.question===step.text&&
  r.independent===step.independent&&step.listenAfter===true&&step.cue===r.target&&
  step.targets?.length===r.targets.length&&r.targets.every((t,i)=>t===step.targets?.[i]))
 return row&&'pictureContext' in row&&row.pictureContext?row as PictureRubric&{pictureContext:PictureContext}:undefined
}
export function pictureIdentificationCandidate(context:PictureContext,phrase:string){
 // Fixed words and reviewed noun phrases only: no identity, arbitrary text or negation.
 const alternatives=(words:string[])=>words.filter(word=>/^[a-z]+(?: [a-z]+)*$/.test(word)).join('|')
 const singular=alternatives(context.singular),plural=alternatives(context.plural)
 const hedge='(?:i think |i guess )?'
 const singlePrefix='(?:(?:this|that|it|he|she) (?:is|s) |i (?:can see|see|am looking at) |here is |there is )?'
 const groupPrefix='(?:(?:these|those|they) (?:are|re) |i (?:can see|see|am looking at) |here are |there are |(?:this|that) (?:is|s) )?'
 return (!!singular&&new RegExp('^'+hedge+singlePrefix+'(?:(?:a|the|one) )?(?:'+singular+')$').test(phrase))||
  (!!plural&&new RegExp('^'+hedge+groupPrefix+'(?:the )?(?:'+plural+')$').test(phrase))
}
