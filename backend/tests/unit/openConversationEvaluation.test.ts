import { createHmac } from 'node:crypto'
jest.mock('../../src/models/VoiceSession', () => ({ VoiceSession: { findOne: jest.fn() } }))
jest.mock('../../src/models/Activity', () => ({ Activity: { findById: jest.fn() } }))
jest.mock('../../src/models/ActivityAttempt', () => ({ ActivityAttempt: { exists: jest.fn() } }))
jest.mock('../../src/services/progress.service', () => ({ ProgressService: { submitAttempt: jest.fn() } }))
jest.mock('../../src/services/missJulie.service', () => ({ MissJulieService: { converse: jest.fn() } }))
jest.mock('../../src/providers/pronunciation', () => ({ getPronunciationProvider: jest.fn() }))

import { VoiceSession } from '../../src/models/VoiceSession'
import { Activity } from '../../src/models/Activity'
import { ActivityAttempt } from '../../src/models/ActivityAttempt'
import { ProgressService } from '../../src/services/progress.service'
import { MissJulieService } from '../../src/services/missJulie.service'
import { getPronunciationProvider } from '../../src/providers/pronunciation'
import { VoiceService } from '../../src/services/voice.service'
import { env } from '../../src/config/env'

describe('open conversation evaluation', () => {
  beforeEach(() => jest.clearAllMocks())
  it('rejects Class 1 microphone transcripts that are not bound to the server STT result',async()=>{
    const session={
      _id:'class1-voice-1',studentId:'student-1',activityId:'activity-1',
      startedAt:new Date('2026-10-13T10:00:00.000Z'),metadata:{},
      status:'active',save:jest.fn().mockResolvedValue(undefined),
    }
    const activity={_id:'activity-1',lessonId:'lesson-1',type:'CONVERSATION',
      prompt:'Tell me about your day.',aiEnabled:true,activityKey:'class1-l01-v4-conversation',
      metadata:{conversationMode:'OPEN'}}
    ;(VoiceSession.findOne as jest.Mock).mockResolvedValue(session)
    ;(Activity.findById as jest.Mock).mockReturnValue({select:async()=>activity})
    await expect(VoiceService.submitTranscript('student-1',session._id,{
      transcript:'I went to school.',inputMode:'MIC',detectedLanguage:'mr-IN',
    })).rejects.toThrow('Record your answer in this voice session before submitting it')
    expect(MissJulieService.converse).not.toHaveBeenCalled()
  })

  it.each([
    ['class1-l01-v4-conversation', 'Record your answer in this voice session'],
    ['class1-l01-v4-poem-full', 'Record all five poem sections in order'],
  ])('fails closed when %s has no recognition metadata', async(activityKey, errorMessage)=>{
    const session={
      _id:'class1-missing-metadata',studentId:'student-1',activityId:'activity-1',
      startedAt:new Date('2026-10-13T10:00:00.000Z'),
      status:'active',save:jest.fn().mockResolvedValue(undefined),
    }
    const activity={_id:'activity-1',lessonId:'lesson-1',type:'CONVERSATION',
      prompt:'Speak your answer.',aiEnabled:true,activityKey,metadata:{conversationMode:'OPEN'}}
    ;(VoiceSession.findOne as jest.Mock).mockResolvedValue(session)
    ;(Activity.findById as jest.Mock).mockReturnValue({select:async()=>activity})
    await expect(VoiceService.submitTranscript('student-1',session._id,{
      transcript:'I am ready.',inputMode:'MIC',detectedLanguage:'mr-IN',
    })).rejects.toThrow(errorMessage)
    expect(MissJulieService.converse).not.toHaveBeenCalled()
    expect(ProgressService.submitAttempt).not.toHaveBeenCalled()
    expect(session.save).not.toHaveBeenCalled()
  })

  it('uses the authenticated Class 1 STT locale, never the browser-supplied hint',async()=>{
    const session={
      _id:'class1-voice-2',studentId:'student-1',activityId:'activity-1',
      startedAt:new Date('2026-10-13T10:00:00.000Z'),
      metadata:{recognizedTranscript:'I like playing cricket.',recognitionProvider:'sarvam',
        recognitionLanguage:'mr-IN',recognitionAutoLanguage:true},
      status:'active',markModified:jest.fn(),save:jest.fn().mockResolvedValue(undefined),
    }
    const activity={_id:'activity-1',lessonId:'lesson-1',type:'CONVERSATION',
      prompt:'What do you like?',aiEnabled:true,activityKey:'class1-l01-v4-conversation',
      metadata:{conversationMode:'OPEN'}}
    ;(VoiceSession.findOne as jest.Mock).mockResolvedValue(session)
    ;(Activity.findById as jest.Mock).mockReturnValue({select:async()=>activity})
    ;(ActivityAttempt.exists as jest.Mock).mockResolvedValue(null)
    ;(MissJulieService.converse as jest.Mock).mockResolvedValue({message:'That sounds lovely!',emotion:'curious'})
    await VoiceService.submitTranscript('student-1',session._id,{
      transcript:'I like playing cricket.',inputMode:'MIC',detectedLanguage:'en-IN',
    })
    expect(MissJulieService.converse).toHaveBeenCalledWith('student-1',expect.objectContaining({
      preferredExplanationLanguage:'Marathi',
      inputMode:'MIC',
    }))
  })

  it('accepts the finale only when all five submitted sections exactly match the same session STT evidence',async()=>{
    const sections=['See me skip.','See me run.','I walk to school.','I hear the bell.','Hip hip hooray!']
    const session={
      _id:'class1-poem-session',studentId:'student-1',activityId:'activity-1',
      startedAt:new Date('2026-10-13T10:00:00.000Z'),
      metadata:{
        poemSections:sections.map(transcript=>({
          digest:createHmac('sha256',env.jwtSecret).update(transcript,'utf8').digest('hex'),
          length:transcript.length,provider:'sarvam',
        })),
        recognitionProvider:'sarvam',recognitionLanguage:'mr-IN',recognitionAutoLanguage:true,
      },
      status:'active',markModified:jest.fn(),save:jest.fn().mockResolvedValue(undefined),
    }
    const activity={_id:'activity-1',lessonId:'lesson-1',type:'CONVERSATION',
      prompt:'Recite the whole poem.',aiEnabled:true,activityKey:'class1-l01-v4-poem-full',
      metadata:{conversationMode:'OPEN'}}
    ;(VoiceSession.findOne as jest.Mock).mockResolvedValue(session)
    ;(Activity.findById as jest.Mock).mockReturnValue({select:async()=>activity})
    ;(ActivityAttempt.exists as jest.Mock).mockResolvedValue(null)
    ;(MissJulieService.converse as jest.Mock).mockResolvedValue({message:'Wonderful trying!',emotion:'celebrating'})
    await VoiceService.submitTranscript('student-1',session._id,{
      transcript:sections.join('\n'),inputMode:'MIC',detectedLanguage:'en-IN',
    })
    expect(MissJulieService.converse).toHaveBeenCalledWith('student-1',expect.objectContaining({
      message:sections.join('\n'),preferredExplanationLanguage:'Marathi',inputMode:'MIC',
    }))
  })

  it('rejects a modified, reordered or incomplete Class 1 finale transcript',async()=>{
    const sections=['See me skip.','See me run.','I walk to school.','I hear the bell.','Hip hip hooray!']
    const session={
      _id:'class1-poem-session-invalid',studentId:'student-1',activityId:'activity-1',
      startedAt:new Date('2026-10-13T10:00:00.000Z'),
      metadata:{poemSections:sections.map(transcript=>({
        digest:createHmac('sha256',env.jwtSecret).update(transcript,'utf8').digest('hex'),
        length:transcript.length,provider:'sarvam',
      }))},
      status:'active',markModified:jest.fn(),save:jest.fn().mockResolvedValue(undefined),
    }
    const activity={_id:'activity-1',lessonId:'lesson-1',type:'CONVERSATION',
      prompt:'Recite the whole poem.',aiEnabled:true,activityKey:'class1-l01-v4-poem-full',
      metadata:{conversationMode:'OPEN'}}
    ;(VoiceSession.findOne as jest.Mock).mockResolvedValue(session)
    ;(Activity.findById as jest.Mock).mockReturnValue({select:async()=>activity})
    await expect(VoiceService.submitTranscript('student-1',session._id,{
      transcript:['See me skip.','See me run.','I hear the bell.','I walk to school.','Hip hip hooray!'].join('\n'),
      inputMode:'MIC',
    })).rejects.toThrow('Record all five poem sections in order')
    expect(MissJulieService.converse).not.toHaveBeenCalled()
  })

  it('keeps a spoken open response conversational instead of scoring it as pronunciation', async () => {
    const session = {
      _id: 'voice-open-1',
      studentId: 'student-1',
      lessonId: 'lesson-1',
      activityId: 'activity-1',
      startedAt: new Date('2026-10-13T10:00:00.000Z'),
      metadata: {},
      status: 'active',
      save: jest.fn().mockResolvedValue(undefined),
    }
    const activity = {
      _id: 'activity-1',
      lessonId: 'lesson-1',
      type: 'OPEN_CONVERSATION',
      prompt: 'What do you like to play?',
      aiEnabled: true,
      metadata: { conversationMode: 'OPEN' },
    }
    ;(VoiceSession.findOne as jest.Mock).mockResolvedValue(session)
    ;(Activity.findById as jest.Mock).mockReturnValue({ select: async () => activity })
    ;(ActivityAttempt.exists as jest.Mock).mockResolvedValue(null)
    ;(MissJulieService.converse as jest.Mock).mockResolvedValue({ message: 'That sounds fun!', emotion: 'curious' })

    const result = await VoiceService.submitTranscript('student-1', session._id, {
      transcript: 'I like playing soccer with my friends.',
    })

    expect(result).toMatchObject({
      transcript: 'I like playing soccer with my friends.',
      conversationMode: 'OPEN',
      status: 'completed',
      evaluation: { score: 85, isAcousticPronunciationScore: false },
    })
    expect(MissJulieService.converse).toHaveBeenCalledWith('student-1', expect.objectContaining({
      message: 'I like playing soccer with my friends.',
      activityId: 'activity-1',
      inputMode: 'MIC',
    }))
    expect(getPronunciationProvider).not.toHaveBeenCalled()
    expect(ProgressService.submitAttempt).not.toHaveBeenCalled()
  })
})
