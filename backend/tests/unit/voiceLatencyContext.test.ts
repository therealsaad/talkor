import { voiceTiming, voiceTimingId, withVoiceTiming, recordVoiceTiming } from '../../src/services/voice-latency-context'
import { logger } from '../../src/utils/logger'

const a = '12345678-1234-4abc-8def-123456789abc'
const b = '12345678-1234-4abc-8def-123456789abd'
const previous = process.env.TALKORA_VOICE_LATENCY_ENABLED
afterEach(() => {
  if (previous === undefined) delete process.env.TALKORA_VOICE_LATENCY_ENABLED
  else process.env.TALKORA_VOICE_LATENCY_ENABLED = previous
  jest.restoreAllMocks()
})
test('timing context is opt-in, isolated and numeric only', async () => {
  const info = jest.spyOn(logger, 'info').mockImplementation(() => undefined)
  delete process.env.TALKORA_VOICE_LATENCY_ENABLED
  await withVoiceTiming(a, 'sttRequest', async () => expect(voiceTimingId()).toBeUndefined())
  expect(info).not.toHaveBeenCalled()
  process.env.TALKORA_VOICE_LATENCY_ENABLED = 'true'
  await withVoiceTiming('not-a-uuid', 'sttRequest', async () => expect(voiceTimingId()).toBeUndefined())
  await Promise.all([a,b].map(id => withVoiceTiming(id,'teachingRequest',async () => {
    await Promise.resolve()
    expect(voiceTimingId()).toBe(id)
    voiceTiming('azureSdk',{firstAudioMs:100,student:'private',durationMs:-1,success:true})
  })))
  expect(voiceTimingId()).toBeUndefined()
  for (const id of [a,b]) expect(info).toHaveBeenCalledWith('Voice latency timing',{timingId:id,stage:'azureSdk',firstAudioMs:100,success:true})
  expect(JSON.stringify(info.mock.calls)).not.toContain('private')
})
test('cancelled or unsuccessful delivery is not marked successful', async () => {
  process.env.TALKORA_VOICE_LATENCY_ENABLED='true'
  const info=jest.spyOn(logger,'info').mockImplementation(()=>undefined)
  await withVoiceTiming(a,'audioRequest',async()=>undefined,()=>false)
  expect(info).toHaveBeenCalledWith('Voice latency timing',expect.objectContaining({timingId:a,stage:'audioRequest',success:false}))
})

test('realtime audio duration is retained as bounded numeric telemetry without transcript content',()=>{
 process.env.TALKORA_VOICE_LATENCY_ENABLED='true'
 const info=jest.spyOn(logger,'info').mockImplementation(()=>undefined)
 recordVoiceTiming(a,'sarvamRealtime',{audioMs:425,success:true,transcript:'private learner speech'})
 expect(info).toHaveBeenCalledWith('Voice latency timing',{
  timingId:a,stage:'sarvamRealtime',audioMs:425,success:true
 })
 expect(JSON.stringify(info.mock.calls)).not.toContain('private learner speech')
 recordVoiceTiming(a,'sarvamRealtime',{audioMs:120001,success:true})
 expect(info).toHaveBeenCalledTimes(2)
 expect(info).toHaveBeenLastCalledWith('Voice latency timing',{
  timingId:a,stage:'sarvamRealtime',success:true
 })
})

