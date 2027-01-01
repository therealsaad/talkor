import { AsyncLocalStorage } from 'node:async_hooks'
import mongoose from 'mongoose'

const transactionScope=new AsyncLocalStorage<boolean>()
export const atomicProgressEnabled=()=>process.env.TALKORA_ATOMIC_PROGRESS_ENABLED==='true'
export const insideProgressTransaction=()=>transactionScope.getStore()===true

/** MongoDB remains authoritative. Nested ProgressService calls reuse the same
 * Mongoose ALS transaction. No Redis lock is trusted as a commit fence. */
export async function runProgressTransaction<T>(work:()=>Promise<T>):Promise<T>{
 if(!atomicProgressEnabled()||insideProgressTransaction())return work()
 mongoose.set('transactionAsyncLocalStorage',true)
 for(let attempt=0;;attempt++){
  try{
   const result=await mongoose.connection.transaction(()=>transactionScope.run(true,work),{
    readConcern:{level:'snapshot'},writeConcern:{w:'majority'},readPreference:'primary',maxCommitTimeMS:5000,
   })
   // Queries inside the transaction may attach the now-ended session to returned
   // docs. Callers must not accidentally reuse that session after commit.
   const clear=(value:unknown)=>{if(value instanceof mongoose.Document)value.$session(null)}
   clear(result)
   if(result&&typeof result==='object'&&!(result instanceof mongoose.Document))
    for(const value of Object.values(result))clear(value)
   return result
  }catch(error){
   // A competing unique insert may abort the whole transaction. Restart from a
   // clean snapshot; never query inside the already-aborted transaction.
   if(attempt>=2||(error as {code?:number})?.code!==11000)throw error
  }
 }
}

/** Refuse to start transactional mode without transactions and required unique
 * indexes. This reads metadata only; no automatic migration, drop or repair. */
export async function verifyAtomicProgressDatabase(){
 if(!atomicProgressEnabled())return
 const db=mongoose.connection.db
 if(!db)throw Error('MongoDB unavailable')
 const hello=await db.admin().command({hello:1})
 if(!hello.setName&&hello.msg!=='isdbgrid')throw Error('Atomic progress requires a MongoDB replica set or sharded cluster')
 for(const [collection,fields] of [['progresses',['studentId','classId']],['activityattempts',['studentId','idempotencyKey']],['activityattempts',['studentId','activityId','attemptNumber']]] as const){
  const indexes=await db.collection(collection).indexes()
  if(!indexes.some(index=>index.unique&&Object.keys(index.key).join(',')===fields.join(',')&&fields.every(key=>index.key[key]===1)))
   throw Error('Required unique progress index missing: '+collection+' '+fields.join(','))
 }
 mongoose.set('transactionAsyncLocalStorage',true)
}
