export type PendingFeedback<T>={scope:string;authorization:string;expiresAt:number;promptTicket:string;reply:T;played:boolean}
export const RECOVERY_TTL_MS=120000
export function recoverPending<T>(value:PendingFeedback<T>|null,scope:string,authorization:string|null,now=Date.now()){
 return value&&authorization&&value.scope===scope&&value.authorization===authorization&&value.expiresAt>now?value:null
}
export function makePending<T>(scope:string,authorization:string,promptTicket:string,reply:T,now=Date.now()):PendingFeedback<T>{
 return {scope,authorization,expiresAt:now+RECOVERY_TTL_MS,promptTicket,reply,played:false}
}
