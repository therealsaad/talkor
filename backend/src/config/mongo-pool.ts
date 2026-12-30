/** One driver pool per Node worker. Set limits using Atlas tier and total replicas,
 * never size pools from the number of students. */
export function mongoPoolOptions(config:NodeJS.ProcessEnv=process.env){
 const read=(name:string,defaultValue:number,min:number,max:number)=>{
  const raw=config[name]
  if(raw===undefined)return defaultValue
  if(!/^\d+$/.test(raw)||!Number.isSafeInteger(Number(raw))||Number(raw)<min||Number(raw)>max)throw Error('Invalid Mongo pool configuration: '+name)
  return Number(raw)
 }
 const maxPoolSize=read('MONGO_MAX_POOL_SIZE',30,1,200)
 const minPoolSize=read('MONGO_MIN_POOL_SIZE',0,0,maxPoolSize)
 return {maxPoolSize,minPoolSize,maxConnecting:read('MONGO_MAX_CONNECTING',Math.min(2,maxPoolSize),1,maxPoolSize),
  waitQueueTimeoutMS:read('MONGO_WAIT_QUEUE_TIMEOUT_MS',3000,250,30000),
  maxIdleTimeMS:read('MONGO_MAX_IDLE_TIME_MS',60000,1000,600000)}
}
