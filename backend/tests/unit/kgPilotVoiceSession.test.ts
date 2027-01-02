import { createHmac } from 'node:crypto'
jest.mock('../../src/models/VoiceSession', () => ({ VoiceSession: { create: jest.fn(), findOne: jest.fn(), updateOne: jest.fn() } }))
jest.mock('../../src/models/Activity', () => ({ Activity: { findById: jest.fn() } }))
jest.mock('../../src/services/curriculum-access.service', () => ({
  CurriculumAccessService: { assertActivity: jest.fn(), context: jest.fn() },
}))
jest.mock('../../src/providers/speech', () => ({ getSpeechProvider: jest.fn(() => ({ name: 'groq-whisper' })) }))
jest.mock('../../src/services/progress.service', () => ({ ProgressService: { submitAttempt: jest.fn() } }))
jest.mock('../../src/models/ActivityAttempt', () => ({ ActivityAttempt: { exists: jest.fn() } }))
jest.mock('../../src/services/missJulie.service', () => ({ MissJulieService: { converse: jest.fn() } }))

import { VoiceSession } from '../../src/models/VoiceSession'
import { Activity } from '../../src/models/Activity'
import { CurriculumAccessService } from '../../src/services/curriculum-access.service'
import { VoiceService } from '../../src/services/voice.service'
import { getSpeechProvider } from '../../src/providers/speech'
import { env } from '../../src/config/env'

const studentId = '64b000000000000000000001'
const lessonId = '64b000000000000000000002'
const activityId = '64b000000000000000000003'

describe('KG pilot voice sessions', () => {
  beforeEach(() => {
    jest.clearAllMocks()
    ;(VoiceSession.create as jest.Mock).mockResolvedValue({ _id: 'voice-session', status: 'active' })
  })

  it('starts a draft voice session after the server-side KG pilot guard authorizes it', async () => {
    ;(CurriculumAccessService.assertActivity as jest.Mock).mockResolvedValue({
      isKGPilot: true,
      activity: { _id: activityId, status: 'draft', lessonId, target: 'Apple.' },
    })

    await VoiceService.startSession(studentId, { lessonId, activityId, expectedPhrase: 'Apple.' })

    expect(CurriculumAccessService.assertActivity).toHaveBeenCalledWith(studentId, activityId)
    expect(Activity.findById).not.toHaveBeenCalled()
    expect(VoiceSession.create).toHaveBeenCalledWith(expect.objectContaining({
      studentId,
      lessonId,
      activityId,
      provider: 'groq-whisper',
      status: 'active',
      metadata: { expectedPhrase: 'Apple.' },
    }))
  })


  it('uses configured auto language for the REST fallback and saves the trusted Sarvam language', async () => {
    const previousLanguage=env.sarvamSttLanguage
    const session={_id:'voice-session',activityId,metadata:{}}
    const configuredTranscribe=jest.fn().mockResolvedValue({
      transcript:'शाळा',available:true,provider:'sarvam',languageCode:'mr-IN',
    })
    ;(env as any).sarvamSttLanguage='unknown'
    ;(VoiceSession.findOne as jest.Mock).mockResolvedValue(session)
    ;(VoiceSession.updateOne as jest.Mock).mockResolvedValue({matchedCount:1})
    ;(CurriculumAccessService.assertActivity as jest.Mock).mockResolvedValue({isClass1Demo:true})
    ;(CurriculumAccessService.context as jest.Mock).mockResolvedValue({})
    ;(getSpeechProvider as jest.Mock).mockReturnValue({name:'sarvam',transcribe:configuredTranscribe})
    try {
      const result=await VoiceService.transcribeAudio({
        audioBase64:'YXVkaW8=',sessionId:'voice-session',
      },studentId)
      expect(configuredTranscribe).toHaveBeenCalledWith({audioBase64:'YXVkaW8=',sessionId:'voice-session',detectLanguage:true})
      expect(VoiceSession.updateOne).toHaveBeenCalledWith(
        {_id:'voice-session',studentId,status:'active'},
        expect.objectContaining({$set:expect.objectContaining({
          'metadata.recognitionAutoLanguage':true,
          'metadata.recognitionLanguage':'mr-IN',
          'metadata.recognitionProvider':'sarvam',
          'metadata.recognizedTranscript':'शाळा',
        })})
      )
      expect(result).toMatchObject({languageCode:'mr-IN'})
    } finally {
      ;(env as any).sarvamSttLanguage=previousLanguage
    }
  })

  it('returns the same 2,000-character transcript that it stores as session evidence',async()=>{
    const previousLanguage=env.sarvamSttLanguage
    const session={_id:'voice-session-bounded',activityId,metadata:{}}
    const rawTranscript='word '.repeat(500)
    const configuredTranscribe=jest.fn().mockResolvedValue({
      transcript:rawTranscript,available:true,provider:'sarvam',languageCode:'en-IN',
    })
    ;(env as any).sarvamSttLanguage='en-IN'
    ;(VoiceSession.findOne as jest.Mock).mockResolvedValue(session)
    ;(VoiceSession.updateOne as jest.Mock).mockResolvedValue({matchedCount:1})
    ;(CurriculumAccessService.assertActivity as jest.Mock).mockResolvedValue({isClass1Demo:true})
    ;(CurriculumAccessService.context as jest.Mock).mockResolvedValue({})
    ;(getSpeechProvider as jest.Mock).mockReturnValue({name:'sarvam',transcribe:configuredTranscribe})
    try{
      const result=await VoiceService.transcribeAudio({
        audioBase64:'YXVkaW8=',sessionId:'voice-session-bounded',
      },studentId)
      expect(result.transcript).toHaveLength(2000)
      expect(VoiceSession.updateOne).toHaveBeenCalledWith(
        {_id:'voice-session-bounded',studentId,status:'active'},
        expect.objectContaining({$set:expect.objectContaining({
          'metadata.recognizedTranscript':result.transcript,
        })})
      )
    }finally{
      ;(env as any).sarvamSttLanguage=previousLanguage
    }
  })

  it('stores five finale clips as ordered, one-time evidence on a single authenticated session',async()=>{
    const previousLanguage=env.sarvamSttLanguage
    const session={_id:'voice-session-finale',activityId,metadata:{}}
    const transcripts=['See me skip.','See me run.','I walk to school.','I hear the bell.','Hip hip hooray!']
    const configuredTranscribe=jest.fn()
    transcripts.forEach((transcript,index)=>configuredTranscribe.mockResolvedValueOnce({
      transcript,available:true,provider:'sarvam',languageCode:index===4?'mr-IN':'en-IN',
    }))
    ;(env as any).sarvamSttLanguage='unknown'
    ;(VoiceSession.findOne as jest.Mock).mockResolvedValue(session)
    ;(VoiceSession.updateOne as jest.Mock).mockResolvedValue({matchedCount:1})
    ;(CurriculumAccessService.assertActivity as jest.Mock).mockResolvedValue({
      activity:{activityKey:'class1-l01-v4-poem-full'},
    })
    ;(getSpeechProvider as jest.Mock).mockReturnValue({name:'sarvam',transcribe:configuredTranscribe})
    try{
      for(let index=0;index<5;index++){
        const result=await VoiceService.transcribeAudio({
          audioBase64:'YXVkaW8=',sessionId:'voice-session-finale',sectionIndex:index,
        },studentId)
        expect(result.transcript).toBe(transcripts[index])
        expect(configuredTranscribe).toHaveBeenNthCalledWith(index+1,{
          audioBase64:'YXVkaW8=',sessionId:'voice-session-finale',sectionIndex:index,detectLanguage:true,
        })
      }
      const writes=(VoiceSession.updateOne as jest.Mock).mock.calls
      expect(writes).toHaveLength(5)
      expect(writes[0][0].$or).toEqual([
        {'metadata.poemSections':{$exists:false}},
        {'metadata.poemSections':{$size:0}},
      ])
      for(let index=1;index<5;index++){
        expect(writes[index][0]['metadata.poemSections']).toEqual({$size:index})
      }
      for(let index=0;index<5;index++){
        expect(writes[index][1].$push['metadata.poemSections']).toMatchObject({
          digest:createHmac('sha256',env.jwtSecret).update(transcripts[index],'utf8').digest('hex'),
          length:transcripts[index].length,provider:'sarvam',
        })
      }
      expect(writes[4][1].$set['metadata.recognitionLanguage']).toBe('mr-IN')
    }finally{
      ;(env as any).sarvamSttLanguage=previousLanguage
    }
  })

  it('rejects finale section writes for a different activity or out-of-order index',async()=>{
    const previousLanguage=env.sarvamSttLanguage
    const session={_id:'voice-session-wrong-order',activityId,metadata:{}}
    const configuredTranscribe=jest.fn().mockResolvedValue({
      transcript:'See me skip.',available:true,provider:'sarvam',languageCode:'en-IN',
    })
    ;(env as any).sarvamSttLanguage='unknown'
    ;(VoiceSession.findOne as jest.Mock).mockResolvedValue(session)
    ;(CurriculumAccessService.assertActivity as jest.Mock).mockResolvedValue({
      activity:{activityKey:'class1-l01-v4-poem-pair-1'},
    })
    ;(getSpeechProvider as jest.Mock).mockReturnValue({name:'sarvam',transcribe:configuredTranscribe})
    try{
      await expect(VoiceService.transcribeAudio({
        audioBase64:'YXVkaW8=',sessionId:'voice-session-wrong-order',sectionIndex:0,
      },studentId)).rejects.toThrow()
      expect(configuredTranscribe).not.toHaveBeenCalled()
      ;(CurriculumAccessService.assertActivity as jest.Mock).mockResolvedValue({
        activity:{activityKey:'class1-l01-v4-poem-full'},
      })
      ;(VoiceSession.updateOne as jest.Mock).mockResolvedValue({matchedCount:0})
      await expect(VoiceService.transcribeAudio({
        audioBase64:'YXVkaW8=',sessionId:'voice-session-wrong-order',sectionIndex:2,
      },studentId)).rejects.toThrow(/already recorded or is out of order/)
    }finally{
      ;(env as any).sarvamSttLanguage=previousLanguage
    }
  })

  it('keeps configured fixed Hindi when the provider omits a language code', async () => {
    const previousLanguage=env.sarvamSttLanguage
    const session={_id:'voice-session-fixed',activityId,metadata:{}}
    const configuredTranscribe=jest.fn().mockResolvedValue({
      transcript:'नमस्ते',available:true,provider:'sarvam',
    })
    ;(env as any).sarvamSttLanguage='hi-IN'
    ;(VoiceSession.findOne as jest.Mock).mockResolvedValue(session)
    ;(VoiceSession.updateOne as jest.Mock).mockResolvedValue({matchedCount:1})
    ;(CurriculumAccessService.assertActivity as jest.Mock).mockResolvedValue({isClass1Demo:true})
    ;(CurriculumAccessService.context as jest.Mock).mockResolvedValue({})
    ;(getSpeechProvider as jest.Mock).mockReturnValue({name:'sarvam',transcribe:configuredTranscribe})
    try {
      await VoiceService.transcribeAudio({audioBase64:'YXVkaW8=',sessionId:'voice-session-fixed'},studentId)
      expect(configuredTranscribe).toHaveBeenCalledWith({audioBase64:'YXVkaW8=',sessionId:'voice-session-fixed',detectLanguage:false})
      expect(VoiceSession.updateOne).toHaveBeenCalledWith(
        {_id:'voice-session-fixed',studentId,status:'active'},
        expect.objectContaining({
          $set:expect.objectContaining({'metadata.recognitionLanguage':'hi-IN'}),
          $unset:expect.objectContaining({'metadata.recognitionAutoLanguage':1}),
        })
      )
    } finally {
      ;(env as any).sarvamSttLanguage=previousLanguage
    }
  })

  it('does not create a session if the pilot access guard rejects the student or activity', async () => {
    ;(CurriculumAccessService.assertActivity as jest.Mock).mockRejectedValue(new Error('This activity is unavailable'))

    await expect(VoiceService.startSession(studentId, { lessonId, activityId })).rejects.toThrow('This activity is unavailable')

    expect(VoiceSession.create).not.toHaveBeenCalled()
    expect(Activity.findById).not.toHaveBeenCalled()
  })

  it('uses configured Sarvam STT for KG, Class 1 and other grades alike', async () => {
    const configuredTranscribe = jest.fn().mockResolvedValue({ transcript: 'apple', available: true, provider: 'sarvam' })
    ;(getSpeechProvider as jest.Mock).mockReturnValue({ name: 'sarvam', transcribe: configuredTranscribe })
    ;(CurriculumAccessService.context as jest.Mock).mockResolvedValue({ isKGPilot: true })

    const pilotResult = await VoiceService.transcribeAudio({ audioBase64: 'YXVkaW8=' }, studentId)
    expect(configuredTranscribe).toHaveBeenCalledWith({ audioBase64: 'YXVkaW8=' })
    expect(pilotResult).toMatchObject({ provider: 'sarvam' })

    ;(CurriculumAccessService.context as jest.Mock).mockResolvedValue({ isKGPilot: false, isClass1Demo: true })
    await VoiceService.transcribeAudio({ audioBase64: 'Y2xhc3Mx' }, studentId)
    expect(configuredTranscribe).toHaveBeenCalledWith({ audioBase64: 'Y2xhc3Mx' })

    ;(CurriculumAccessService.context as jest.Mock).mockResolvedValue({ isKGPilot: false, isClass1Demo: false })
    const regularResult = await VoiceService.transcribeAudio({ audioBase64: 'YXVkaW8=' }, '64b000000000000000000004')
    expect(configuredTranscribe).toHaveBeenCalledWith({ audioBase64: 'YXVkaW8=' })
    expect(regularResult).toMatchObject({ provider: 'sarvam' })
  })
})
