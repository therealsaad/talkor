import {serviceOrigin,brainOrigin,priyaOrigin,fetchPriya} from '../../src/config/voice-service-origins'
describe('server-owned voice service origins',()=>{
 it('keeps existing local defaults and supports remote HTTPS deployments',()=>{
  expect(brainOrigin({})).toBe('http://127.0.0.1:8002')
  expect(priyaOrigin({})).toBe('http://127.0.0.1:8001')
  expect(brainOrigin({TALKORA_CLASS1_AI_URL:'https://brain.example.com/'})).toBe('https://brain.example.com')
  expect(priyaOrigin({AI_SERVICE_URL:'https://priya.example.com'})).toBe('https://priya.example.com')
  expect(priyaOrigin({AI_SERVICE_URL:'https://old.example.com',TALKORA_PRIYA_SERVICE_URL:'https://new.example.com'})).toBe('https://new.example.com')
 })
 it('rejects credential-bearing, path, redirect-like and insecure public origins',()=>{
  for(const invalid of ['http://brain.example.com','https://user:password@brain.example.com','https://brain.example.com/v1','https://brain.example.com/?x=secret','https://brain.example.com/#fragment','file:///','ftp://localhost'])expect(()=>serviceOrigin(invalid,'')).toThrow()
  expect(()=>brainOrigin({TALKORA_CLASS1_AI_URL:'http://brain.railway.internal:8002'})).toThrow()
  expect(brainOrigin({TALKORA_CLASS1_AI_URL:'http://brain.railway.internal:8002',TALKORA_PRIVATE_SERVICE_HTTP:'YES'})).toBe('http://brain.railway.internal:8002')
 })
 it('reports failed TTS connection without dumping credentials and prohibits redirects',async()=>{
  const mock=jest.fn(async (_url:unknown,_opts?:RequestInit)=>{throw Object.assign(Error('secret'),{cause:{code:'ECONNREFUSED'}})})
  await expect(fetchPriya('/health',{}, {},mock as unknown as typeof fetch)).rejects.toThrow('ECONNREFUSED')
  expect(mock.mock.calls[0]).toEqual(['http://127.0.0.1:8001/health',{redirect:'error'}])
  await expect(fetchPriya('/v1/tts',{}, {},mock as unknown as typeof fetch)).rejects.not.toThrow('secret')
 })
})
