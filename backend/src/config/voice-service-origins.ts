/** Server-owned origins only. No request-supplied URLs, query credentials or redirects.
 * Remote services require TLS; plaintext is restricted to local development or an
 * explicitly acknowledged private service network, never an arbitrary public host. */
export function serviceOrigin(value:string|undefined,fallback:string,allowPrivateHttp=false):string{
 let url:URL
 try{url=new URL(value?.trim()||fallback)}catch{throw Error('Invalid service origin')}
 if(url.username||url.password||url.search||url.hash||url.pathname!=='/')throw Error('Service URL must be an origin without credentials, path, query or fragment')
 const host=url.hostname.toLowerCase()
 const loopback=['localhost','127.0.0.1','[::1]'].includes(host)
 const privateHost=host.endsWith('.railway.internal')||host.endsWith('.svc.cluster.local')
 if(url.protocol!=='https:'&&!(url.protocol==='http:'&&(loopback||(allowPrivateHttp&&privateHost))))throw Error('Service origin requires HTTPS or an explicitly approved private network')
 return url.origin
}
export function brainOrigin(config:NodeJS.ProcessEnv=process.env){
 return serviceOrigin(config.TALKORA_CLASS1_AI_URL,'http://127.0.0.1:8002',config.TALKORA_PRIVATE_SERVICE_HTTP==='YES')
}
export function priyaOrigin(config:NodeJS.ProcessEnv=process.env){
 return serviceOrigin(config.TALKORA_PRIYA_SERVICE_URL||config.AI_SERVICE_URL,'http://127.0.0.1:8001',config.TALKORA_PRIVATE_SERVICE_HTTP==='YES')
}
export async function fetchPriya(endpoint:'/health'|'/v1/tts',options:RequestInit,config:NodeJS.ProcessEnv=process.env,request:typeof fetch=fetch){
 const origin=priyaOrigin(config)
 try{return await request(origin+endpoint,{...options,redirect:'error'})}
 catch(error){
  const name=(error as {name?:unknown})?.name
  const cause=(error as {cause?:{code?:unknown}})?.cause?.code
  const reason=name==='TimeoutError'||name==='AbortError'?' (TIMEOUT)':typeof cause==='string'&&/^[A-Z0-9_]+$/.test(cause)?' ('+cause+')':''
  throw Error('Priya '+endpoint+' '+ (reason===' (TIMEOUT)'?'timed out':'unreachable') +reason+'. Check the configured TTS service, health endpoint and network; generation is not a Git operation.')
 }
}
