import type { TeachingPrompt } from './teaching-feedback'

// This is a conservative transcript checkpoint, not a pronunciation or mastery score.
// The currently released Hello tasks have distinct goals; a word mentioned in the
// vocabulary list is not necessarily the answer to the actual question.
const groups:Record<number,readonly (readonly string[])[]>={
 1:[['hello','hi'],['goodbye','bye']],3:[['teacher']],4:[['book'],['bag']],
 5:[['hello','hi']],6:[['hello','hi']],7:[['book'],['bag'],['school']],
 8:[['hello','hi']],9:[['hello','hi'],['goodbye','bye']],10:[['hello','hi']],
 11:[['hello','hi'],['school','book','bag']],12:[['hello','hi'],['goodbye','bye']],
 13:[['boy'],['girl'],['teacher'],['friend'],['school'],['book'],['bag']],
 14:[['hello','hi'],['goodbye','bye'],['book'],['bag'],['school']],
 15:[['hello','hi']],16:[['hello','hi'],['goodbye','bye'],['book'],['bag']],
}
const nameTasks=new Set([2,6,8,9,12,15,16])
export function guidedResponseAccepted(prompt:TeachingPrompt,transcript:string|null):boolean{
 const match=/^spoken-v2-g01-l01-s(0[1-9]|1[0-6])$/.exec(prompt.id)
 // A future unit needs its own reviewed acceptance contract before using auto advance.
 if(!match||!transcript?.trim())return false
 const words=transcript.toLowerCase().match(/[a-z]+/g)??[]
 const tokens=new Set(words)
 const n=Number(match[1])
 const name=/(?:^| )(?:my name is|i am|i m) [a-z]+(?: |$)/.test(words.join(' '))
 if(nameTasks.has(n)&&!name)return false
 return (groups[n]??[]).every(group=>group.some(w=>tokens.has(w)))
}
