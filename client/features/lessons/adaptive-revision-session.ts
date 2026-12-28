export type RevisionUnit='hello'|'colours'
export type RevisionItem={unit:RevisionUnit;stepId:string;question:string;cue:string|null;reviews:number;dueAt:string;stage?:'first-review'|'repeat-practice'|'spaced-practice';skill?:string}
export type RevisionPlan={units:Array<{unit:RevisionUnit;title:string;due:Array<Omit<RevisionItem,'unit'>>;recordedItems:number;nextDueAt:string|null;adaptive:{dueCount:number;counts:{firstReview:number;repeatPractice:number;spacedPractice:number};recommendation:string}}>;mastery:'not-assessed'}
export type RevisionAudio={audioBase64:string;contentType:string;provider:string}
export type RevisionPrompt=RevisionAudio&{ticket:string;question:string;cue:string|null}
export type RevisionReply=RevisionAudio&{accepted:boolean;retry:boolean;ticket?:string;message:string;language:string}
export type RevisionPhase='preparing'|'speaking'|'listening'|'thinking'|'feedback'|'saving'
type Recording={audio:Blob;durationMs:number}
type IO={prompt:(item:RevisionItem)=>Promise<RevisionPrompt>;record:()=>Promise<Recording>;turn:(item:RevisionItem,ticket:string,recording:Recording)=>Promise<RevisionReply>;ack:(item:RevisionItem,ticket:string)=>Promise<unknown>;play:(audio:RevisionAudio)=>Promise<void>;phase:(phase:RevisionPhase,item:RevisionItem,message?:string)=>void}
function assertTicket(ticket:unknown):asserts ticket is string{if(typeof ticket!=='string'||!ticket||ticket.length>4096)throw Error('Missing review receipt')}
/** Merge the two server-authorized queues, bounded to five prompts. The next
 * unit gets a turn before filling from the same unit; never invent an item. */
export function buildRevisionQueue(plan:RevisionPlan):RevisionItem[]{
 const queues=plan.units.map(unit=>unit.due.map(item=>({...item,unit:unit.unit})))
 const result:RevisionItem[]=[],seen=new Set<string>()
 while(result.length<5&&queues.some(queue=>queue.length)){
  for(const queue of queues){
   const item=queue.shift()
   if(item&&!seen.has(item.stepId)){seen.add(item.stepId);result.push(item)}
   if(result.length===5)break
  }
 }
 return result
}
/** Bounded guided session: play the reviewed prompt, listen, submit, play
 * feedback, then ACK only an accepted receipt. A retry or cancellation never
 * advances and no recording, ticket or transcript is persisted by this client. */
export async function runRevisionSession(items:readonly RevisionItem[],io:IO,signal:AbortSignal){
 const check=()=>signal.throwIfAborted()
 let reviewed=0,stillDue=0
 for(const item of items.slice(0,5)){
  check();io.phase('preparing',item)
  const prompt=await io.prompt(item);check()
  if(prompt.question!==item.question||prompt.cue!==item.cue)throw Error('Review prompt changed')
  assertTicket(prompt.ticket)
  let accepted=false
  // One prompt request plus at most two recordings per item. Stay within
  // the existing per-student voice budget; never repeatedly capture silence.
  for(let attempt=0;attempt<2;attempt++){
   check();io.phase('speaking',item);await io.play(prompt);check()
   io.phase('listening',item);const recording=await io.record();check()
   io.phase('thinking',item);const reply=await io.turn(item,prompt.ticket,recording);check()
   if(typeof reply.accepted!=='boolean'||reply.retry!==!reply.accepted)throw Error('Invalid review decision')
   if(reply.accepted)assertTicket(reply.ticket)
   io.phase('feedback',item,reply.message);await io.play(reply);check()
   if(reply.accepted){
    io.phase('saving',item);await io.ack(item,reply.ticket!);check();reviewed++;accepted=true;break
   }
  }
  if(!accepted)stillDue++
 }
 return {reviewed,stillDue}
}
