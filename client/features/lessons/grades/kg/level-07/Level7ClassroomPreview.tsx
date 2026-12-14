'use client'

import { useEffect, useRef, useState } from 'react'
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion'
import { Mic, RotateCw, Volume2 } from 'lucide-react'
import { requestKGMicrophone } from '@/lib/kg-microphone'
import { watchVoiceActivity } from '@/lib/voice-activity'
import { parseSilenceMs } from '@/lib/silence-policy'
import type { MissJulieState } from '../level-01/components/AnimatedMissJulie'
import { kgAlphabetService } from '../level-01/services/kg-alphabet-service'
import { Level7MissJulie } from './Level7MissJulie'
import {
  LEVEL7_ACTIVITIES,
  LEVEL7_CORRECT_NARRATION_ID,
  LEVEL7_RETRY_NARRATION_ID,
  LEVEL7_GREETING_NARRATION_ID,
  LEVEL7_LANGUAGE_SWITCH_NARRATION_ID,
  LEVEL7_SPEECH_LANGUAGES,
  level7StageTarget,
  type Level7SpeechLanguage,
  type Level7WordStage,
} from './level7-activities'
import '../level-01/styles/kg-alphabet.css'
import '../level-01/styles/kg-level1-polish.css'
import './level-07-classroom.css'

const INTRO_VIDEO = '/lessons/kg/level-07/two-letter-words-intro.mp4'
const RECORDING_DURATION_MS = 12_000
const RECORDING_SAFETY_MS = 9_800
const KG_SILENCE_AFTER_SPEECH_MS = parseSilenceMs(process.env.NEXT_PUBLIC_KG_SILENCE_AFTER_SPEECH_MS, 750, 1100)
const CELEBRATION_DURATION_MS = 1_800

type FlowStage = 'greeting' | 'teaching' | 'explaining' | 'prompting' | 'listening' | 'transcribing' | 'retry' | 'celebrating' | 'complete'
type RetryReason = 'incorrect' | 'unclear' | 'silence' | 'permission' | 'narration' | 'recording' | 'transcription' | 'authorization'
type Level7TeacherState = MissJulieState | 'happy' | 'retry'

export function Level7ClassroomPreview({ onOpenAuthoringDraft }: { onOpenAuthoringDraft: () => void }) {
  const reduceMotion = useReducedMotion()
  const videoRef = useRef<HTMLVideoElement>(null)
  const maxVideoTimeRef = useRef(0)
  const lastValidVideoTimeRef = useRef(0)
  const speechSequenceRef = useRef(0)
  const narrationAudioRef = useRef<HTMLAudioElement | null>(null)
  const narrationControllerRef = useRef<AbortController | null>(null)
  const transcriptionControllerRef = useRef<AbortController | null>(null)
  const voiceErrorRef = useRef('')
  const turnGenerationRef = useRef(0)
  const recordingGenerationRef = useRef(0)
  const microphoneControllerRef = useRef<AbortController | null>(null)
  const microphoneStreamRef = useRef<MediaStream | null>(null)
  const recorderRef = useRef<MediaRecorder | null>(null)
  const voiceWatcherRef = useRef<(() => void) | null>(null)
  const hardStopRef = useRef<number | null>(null)
  const transitionRef = useRef<number | null>(null)
  const mountedRef = useRef(true)
  const recordingBusyRef = useRef(false)
  const submissionInFlightRef = useRef(false)
  const greetingCompleteRef = useRef(false)

  const [introComplete, setIntroComplete] = useState(false)
  const [isVideoPlaying, setIsVideoPlaying] = useState(false)
  const [videoError, setVideoError] = useState('')
  const [wordIndex, setWordIndex] = useState(0)
  const [wordStage, setWordStage] = useState<Level7WordStage>('first-letter')
  const [flowStage, setFlowStage] = useState<FlowStage>('teaching')
  const [teacherState, setTeacherState] = useState<Level7TeacherState>('idle')
  const [isSpeaking, setIsSpeaking] = useState(false)
  const [isNarrationLoading, setIsNarrationLoading] = useState(false)
  const [isRequestingMicrophone, setIsRequestingMicrophone] = useState(false)
  const [isRecording, setIsRecording] = useState(false)
  const [isTranscribing, setIsTranscribing] = useState(false)
  const [studentIsSpeaking, setStudentIsSpeaking] = useState(false)
  const [retryReason, setRetryReason] = useState<RetryReason | null>(null)
  const [message, setMessage] = useState('')
  const [speechLanguage, setSpeechLanguage] = useState<Level7SpeechLanguage>('auto')
  const speechLanguageRef = useRef<Level7SpeechLanguage>('auto')
  const responseLanguageRef = useRef<Exclude<Level7SpeechLanguage, 'auto'>>('en-IN')

  const currentWord = LEVEL7_ACTIVITIES[wordIndex]
  useEffect(() => {
    mountedRef.current = true
    return () => {
      mountedRef.current = false
      speechSequenceRef.current += 1
      turnGenerationRef.current += 1
      recordingGenerationRef.current += 1
      microphoneControllerRef.current?.abort()
      narrationControllerRef.current?.abort()
      transcriptionControllerRef.current?.abort()
      voiceWatcherRef.current?.()
      if (hardStopRef.current !== null) window.clearTimeout(hardStopRef.current)
      if (transitionRef.current !== null) window.clearTimeout(transitionRef.current)
      const recorder = recorderRef.current
      if (recorder) {
        recorder.onstop = null
        recorder.onerror = null
        recorder.ondataavailable = null
        if (recorder.state === 'recording') recorder.stop()
      }
      microphoneStreamRef.current?.getTracks().forEach((track) => track.stop())
      narrationAudioRef.current?.pause()
    }
  }, [])

  function restrictForwardSeeking() {
    const video = videoRef.current
    if (video && video.currentTime > maxVideoTimeRef.current + 1.25) {
      video.currentTime = lastValidVideoTimeRef.current
    }
  }

  function playVideo() {
    const video = videoRef.current
    if (!video) return
    setVideoError('')
    void video.play().catch(() => {
      setIsVideoPlaying(false)
      setVideoError('The introduction could not start. Check your browser’s video permissions and try again.')
    })
  }

  function restartVideo() {
    const video = videoRef.current
    maxVideoTimeRef.current = 0
    lastValidVideoTimeRef.current = 0
    setVideoError('')
    setIsVideoPlaying(false)
    if (video) {
      video.currentTime = 0
      video.load()
    }
  }

  function releaseMicrophone() {
    voiceWatcherRef.current?.()
    voiceWatcherRef.current = null
    if (hardStopRef.current !== null) window.clearTimeout(hardStopRef.current)
    hardStopRef.current = null
    microphoneStreamRef.current?.getTracks().forEach((track) => track.stop())
    microphoneStreamRef.current = null
    microphoneControllerRef.current = null
    recordingBusyRef.current = false
    setStudentIsSpeaking(false)
  }

  function stopNarration() {
    speechSequenceRef.current += 1
    narrationControllerRef.current?.abort()
    narrationControllerRef.current = null
    narrationAudioRef.current?.pause()
    setIsSpeaking(false)
    setIsNarrationLoading(false)
  }

  function friendlyVoiceError(detail: string): string {
    if (/403|forbidden|do not have access|not authorized/i.test(detail)) {
      return 'This staff account cannot access Miss Julie’s voice preview. Check your school staff permissions, then try again.'
    }
    if (/401|sign in|unauthorized/i.test(detail)) {
      return 'Miss Julie’s voice service needs an active school sign-in. Please sign in again and retry.'
    }
    if (/network|connection|fetch/i.test(detail)) {
      return 'Miss Julie’s voice could not connect just now. Check your connection and retry.'
    }
    if (/autoplay|playback|audio/i.test(detail)) {
      return 'Miss Julie’s voice could not play. Check that sound is enabled and retry.'
    }
    return 'Miss Julie’s voice is unavailable right now. Please try again.'
  }

  function friendlyTranscriptionError(error: unknown): string {
    const detail = error instanceof Error ? error.message : ''
    if (/403|forbidden|do not have access|not authorized/i.test(detail)) {
      return 'This staff account cannot access speech checking. Your answer was not checked. Check your school staff permissions, then retry.'
    }
    if (/401|unauthorized|sign in/i.test(detail)) {
      return 'The speech service could not verify this session. Please sign in again, then retry.'
    }
    if (/429|busy/i.test(detail)) {
      return 'Speech recognition is busy right now. Please wait a moment and try again.'
    }
    if (/temporarily unavailable|502|503|504/i.test(detail)) {
      return 'Speech recognition is temporarily unavailable. Please try again in a moment.'
    }
    if (/connection|network|reach speech/i.test(detail)) {
      return 'Speech recognition could not connect. Check your connection and try again.'
    }
    return 'Speech recognition could not check that answer. Please try again.'
  }

  function isStaffVoiceAuthorizationError(detail: string): boolean {
    return /403|forbidden|do not have access|not authorized/i.test(detail)
  }

  async function speak(
    audioId: string,
    completedState: Level7TeacherState = 'pointing',
  ): Promise<boolean> {
    const sequence = ++speechSequenceRef.current
    narrationControllerRef.current?.abort()
    narrationAudioRef.current?.pause()
    const controller = new AbortController()
    narrationControllerRef.current = controller
    const audio = narrationAudioRef.current || new Audio()
    narrationAudioRef.current = audio
    voiceErrorRef.current = ''
    setIsSpeaking(false)
    setIsNarrationLoading(true)
    setTeacherState('idle')
    let audioStarted = false
    const handlePlaying = () => {
      if (sequence !== speechSequenceRef.current || !mountedRef.current) return
      audioStarted = true
      setIsNarrationLoading(false)
      setIsSpeaking(true)
      setTeacherState('speaking')
    }
    audio.addEventListener('playing', handlePlaying, { once: true })

    try {
      const localizedAudioId = responseLanguageRef.current === 'hi-IN' || responseLanguageRef.current === 'mr-IN'
        ? `${audioId}-${responseLanguageRef.current}`
        : audioId
      await kgAlphabetService.previewPlay(localizedAudioId, audio, controller.signal, 'dynamic_tts')
    } catch (error) {
      if (sequence === speechSequenceRef.current && mountedRef.current) {
        voiceErrorRef.current = error instanceof Error ? error.message : ''
      }
    } finally {
      audio.removeEventListener('playing', handlePlaying)
    }

    if (sequence !== speechSequenceRef.current || !mountedRef.current) return false
    if (audioStarted) {
      setIsNarrationLoading(false)
      setIsSpeaking(false)
      voiceErrorRef.current = ''
      setTeacherState(completedState)
      return true
    }

    if (!voiceErrorRef.current) voiceErrorRef.current = 'Audio playback did not start.'
    if (sequence === speechSequenceRef.current && mountedRef.current) {
      setIsNarrationLoading(false)
      setIsSpeaking(false)
      setTeacherState('retry')
      setMessage(friendlyVoiceError(voiceErrorRef.current))
    }
    return false
  }

  function showRetry(reason: RetryReason, text: string) {
    if (!mountedRef.current) return
    setFlowStage('retry')
    setRetryReason(reason)
    setMessage(text)
    setTeacherState('retry')
    setIsRecording(false)
    setIsTranscribing(false)
    setIsRequestingMicrophone(false)
  }

  async function askForStudentWord(index: number, generation: number, stage: Level7WordStage = wordStage) {
    if (generation !== turnGenerationRef.current || !mountedRef.current) return
    setFlowStage('prompting')
    setRetryReason(null)
    setMessage(stage === 'whole-word'
      ? `Miss Julie is inviting you to say ${LEVEL7_ACTIVITIES[index].word}.`
      : `Miss Julie is inviting you to say the ${stage === 'first-letter' ? 'first' : 'second'} letter ${level7StageTarget(LEVEL7_ACTIVITIES[index].word, stage)}.`)
    const played = await speak(
      stage === 'whole-word'
        ? LEVEL7_ACTIVITIES[index].narration.prompt
        : stage === 'first-letter'
          ? `kg07-stage-first-${LEVEL7_ACTIVITIES[index].word.toLowerCase()}`
          : `kg07-stage-second-${LEVEL7_ACTIVITIES[index].word.toLowerCase()}`,
      'listening',
    )
    if (generation !== turnGenerationRef.current || !mountedRef.current) return
    if (!played) {
      showRetry(
        isStaffVoiceAuthorizationError(voiceErrorRef.current) ? 'authorization' : 'narration',
        friendlyVoiceError(voiceErrorRef.current),
      )
      return
    }
    await startWordRecording(index, generation, stage)
  }

  async function startWordRecording(index: number, generation: number, stage: Level7WordStage = wordStage) {
    if (recordingBusyRef.current || generation !== turnGenerationRef.current || !mountedRef.current) return

    const recordingGeneration = ++recordingGenerationRef.current
    const recordingLanguage = speechLanguageRef.current
    const controller = new AbortController()
    microphoneControllerRef.current = controller
    recordingBusyRef.current = true
    setRetryReason(null)
    setMessage('Requesting microphone permission.')
    setIsRequestingMicrophone(true)

    try {
      const stream = await requestKGMicrophone(controller.signal)
      if (!mountedRef.current || generation !== turnGenerationRef.current ||
        recordingGeneration !== recordingGenerationRef.current || controller.signal.aborted) {
        stream.getTracks().forEach((track) => track.stop())
        recordingBusyRef.current = false
        return
      }

      microphoneStreamRef.current = stream
      const mimeTypes = ['audio/webm;codecs=opus', 'audio/webm', 'audio/ogg;codecs=opus', 'audio/mp4']
      const mimeType = mimeTypes.find((type) => MediaRecorder.isTypeSupported(type)) || ''
      const recorder = new MediaRecorder(stream, mimeType ? { mimeType } : undefined)
      recorderRef.current = recorder
      const chunks: Blob[] = []
      let heardSpeech = false
      let voiceActivityAvailable = true
      const startedAt = performance.now()

      recorder.ondataavailable = (event) => {
        if (event.data.size) chunks.push(event.data)
      }
      recorder.onerror = () => {
        if (recordingGeneration !== recordingGenerationRef.current) return
        recorder.onstop = null
        recorder.onerror = null
        if (recorder.state === 'recording') recorder.stop()
        recorderRef.current = null
        releaseMicrophone()
        showRetry('recording', 'The microphone stopped unexpectedly. Check it and try speaking again.')
      }
      recorder.onstop = () => {
        const durationMs = Math.min(RECORDING_DURATION_MS, Math.max(250, Math.round(performance.now() - startedAt)))
        const blob = new Blob(chunks, { type: recorder.mimeType || mimeType || 'audio/webm' })
        releaseMicrophone()
        recorderRef.current = null
        setIsRecording(false)
        if (!mountedRef.current || generation !== turnGenerationRef.current ||
          recordingGeneration !== recordingGenerationRef.current) return
        if (submissionInFlightRef.current) return
        submissionInFlightRef.current = true

        if ((voiceActivityAvailable && !heardSpeech) || blob.size === 0) {
          void respondToNoAnswer(generation, 'silence')
          submissionInFlightRef.current = false
          return
        }

        setFlowStage('transcribing')
        setIsTranscribing(true)
        setStudentIsSpeaking(false)
        setTeacherState('thinking')
        setMessage('Miss Julie is checking the word she heard.')
        const submissionController = new AbortController()
        transcriptionControllerRef.current?.abort()
        transcriptionControllerRef.current = submissionController
        void (async () => {
          try {
            const prepared = await kgAlphabetService.prepare({
              activityId: LEVEL7_ACTIVITIES[index].id,
              replay: false,
              audio: blob,
              durationMs,
              timeSpentMs: durationMs,
            })
            const preparedBody: Record<string, unknown> = JSON.parse(prepared.body)
            const level7Prepared = {
              ...prepared,
              body: JSON.stringify({
                ...preparedBody,
                stage,
                languageCode: recordingLanguage === 'auto' ? undefined : recordingLanguage,
              }),
            }
            const result: Awaited<ReturnType<typeof kgAlphabetService.previewSubmitPrepared>> & {
              languageCode?: Exclude<Level7SpeechLanguage, 'auto'>
              supportRequested?: boolean
              languageChangeRequested?: boolean
              requestedLanguageCode?: Exclude<Level7SpeechLanguage, 'auto'>
            } = await kgAlphabetService.previewSubmitPrepared(level7Prepared, submissionController.signal)
            if (!mountedRef.current || generation !== turnGenerationRef.current ||
              recordingGeneration !== recordingGenerationRef.current) return
            if (recordingLanguage === 'auto' && result.languageCode &&
              LEVEL7_SPEECH_LANGUAGES.some((language) => language.value === result.languageCode)) {
              responseLanguageRef.current = result.languageCode
            }
            setIsTranscribing(false)
            if (result.languageChangeRequested) {
              if (!result.requestedLanguageCode) {
                showRetry('unclear', 'I could not identify the language you asked for. Choose English, Hindi, or Marathi above, then try again.')
                return
              }
              speechLanguageRef.current = result.requestedLanguageCode
              responseLanguageRef.current = result.requestedLanguageCode
              setSpeechLanguage(result.requestedLanguageCode)
              const confirmed = await speak(LEVEL7_LANGUAGE_SWITCH_NARRATION_ID, 'pointing')
              if (!confirmed || !mountedRef.current || generation !== turnGenerationRef.current) {
                if (mountedRef.current && generation === turnGenerationRef.current) {
                  showRetry('narration', friendlyVoiceError(voiceErrorRef.current))
                }
                return
              }
              await askForStudentWord(index, generation, stage)
              return
            }
            if (result.supportRequested) {
              if (!result.languageCode && recordingLanguage === 'auto') {
                showRetry(
                  'unclear',
                  'I could not identify the language. Choose English, Hindi, or Marathi above, then try again.',
                )
                return
              }
              if (!result.feedbackAudioId) {
                showRetry('transcription', 'Miss Julie could not explain that just now. Please try again.')
                return
              }
              const explained = await speak(result.feedbackAudioId, 'listening')
              if (!explained || !mountedRef.current || generation !== turnGenerationRef.current) {
                if (mountedRef.current && generation === turnGenerationRef.current) {
                  showRetry('narration', friendlyVoiceError(voiceErrorRef.current))
                }
                return
              }
              await askForStudentWord(index, generation, stage)
              return
            }
            const transcript = result.transcript || ''
            if (!transcript.trim()) {
              await respondToNoAnswer(generation, 'silence')
              return
            }
            if (result.outcome === 'unclear') {
              await respondToNoAnswer(generation, 'unclear')
              return
            }
            if (result.outcome === 'correct' && result.advance) {
              setFlowStage('celebrating')
              setRetryReason(null)
              setMessage(`Excellent! ${level7StageTarget(LEVEL7_ACTIVITIES[index].word, stage)}! Miss Julie is proud of you.`)
              await speak(LEVEL7_CORRECT_NARRATION_ID, 'happy')
              if (!mountedRef.current || generation !== turnGenerationRef.current) return
              setFlowStage('celebrating')
              setTeacherState('celebrating')
              transitionRef.current = window.setTimeout(() => {
                if (!mountedRef.current || generation !== turnGenerationRef.current) return
                if (stage === 'first-letter') {
                  setWordStage('second-letter')
                  void askForStudentWord(index, ++turnGenerationRef.current, 'second-letter')
                  return
                }
                if (stage === 'second-letter') {
                  setWordStage('whole-word')
                  void askForStudentWord(index, ++turnGenerationRef.current, 'whole-word')
                  return
                }
                const nextIndex = index + 1
                if (nextIndex >= LEVEL7_ACTIVITIES.length) {
                  setFlowStage('complete')
                  setMessage('You said all six words. Wonderful learning!')
                  setTeacherState('celebrating')
                  return
                }
                beginWordSequence(nextIndex)
              }, CELEBRATION_DURATION_MS)
              return
            }
            await respondToNoAnswer(generation, 'incorrect')
          } catch (error: unknown) {
            if (!mountedRef.current || generation !== turnGenerationRef.current ||
              recordingGeneration !== recordingGenerationRef.current) return
            setIsTranscribing(false)
            if (error instanceof Error && /no speech was detected/i.test(error.message)) {
              await respondToNoAnswer(generation, 'silence')
              return
            }
            const detail = error instanceof Error ? error.message : ''
            showRetry(
              isStaffVoiceAuthorizationError(detail) ? 'authorization' : 'transcription',
              friendlyTranscriptionError(error),
            )
          } finally {
            if (transcriptionControllerRef.current === submissionController) {
              transcriptionControllerRef.current = null
            }
            submissionInFlightRef.current = false
          }
        })()
      }

      recorder.start()
      setFlowStage('listening')
      setTeacherState('listening')
      setIsRequestingMicrophone(false)
      setIsRecording(true)
      setStudentIsSpeaking(false)
      setMessage('I am listening. Say the word when you are ready.')
      voiceWatcherRef.current = watchVoiceActivity(
        stream,
        (info) => {
          if (recorder.state === 'recording') recorder.stop()
          if (info?.heardVoice) setStudentIsSpeaking(true)
        },
        {
          silenceMs: 1100,
          silenceAfterSpeechMs: KG_SILENCE_AFTER_SPEECH_MS,
          minimumSpeechMs: 350,
          noSpeechTimeoutMs: 6500,
          onSpeech: () => {
            heardSpeech = true
            if (mountedRef.current) setStudentIsSpeaking(true)
          },
          onUnavailable: () => { voiceActivityAvailable = false },
          sampleIntervalMs: 50,
          speechThreshold: .017,
          resumeContext: true,
        },
      )
      hardStopRef.current = window.setTimeout(() => {
        if (recorder.state === 'recording') recorder.stop()
      }, RECORDING_SAFETY_MS)
    } catch (error) {
      if (mountedRef.current && generation === turnGenerationRef.current &&
        recordingGeneration === recordingGenerationRef.current && !controller.signal.aborted) {
        releaseMicrophone()
        const permissionDenied = error instanceof Error && ['NotAllowedError', 'SecurityError'].includes(error.name)
        showRetry(
          permissionDenied ? 'permission' : 'recording',
          permissionDenied
            ? 'Microphone access is needed to practise speaking. Allow microphone access in your browser settings, then tap the retry button.'
            : microphoneErrorMessage(error),
        )
      }
    } finally {
      if (recordingGeneration === recordingGenerationRef.current && mountedRef.current) {
        setIsRequestingMicrophone(false)
      }
    }
  }

  function microphoneErrorMessage(error: unknown): string {
    if (!(error instanceof Error)) return 'Microphone setup failed. Please try again.'
    if (['NotAllowedError', 'SecurityError'].includes(error.name)) {
      return 'Microphone access is needed to practise speaking. Allow microphone access in your browser settings, then retry.'
    }
    if (error.name === 'NotFoundError') return 'No microphone was found. Connect a microphone, then try again.'
    if (error.name === 'NotReadableError') return 'The microphone is busy or unavailable. Close other recording apps and try again.'
    if (['NotSupportedError', 'AbortError', 'TimeoutError'].includes(error.name)) {
      return 'Microphone recording is not available right now. Check your browser and try again.'
    }
    return 'The microphone could not be opened. Check your browser settings and try again.'
  }

  async function respondToNoAnswer(generation: number, reason: 'incorrect' | 'unclear' | 'silence') {
    if (!mountedRef.current || generation !== turnGenerationRef.current) return
    const feedback = reason === 'silence'
      ? 'That’s okay! I did not hear a word. Let’s try again.'
      : reason === 'unclear'
        ? 'That’s okay! I could not hear that clearly. Let’s try again.'
      : 'That’s okay! Let’s try again.'
    showRetry(reason, reason === 'silence'
      ? 'No word was heard. Tap the microphone button when you are ready.'
      : reason === 'unclear'
        ? 'I could not hear that clearly. Listen once more, then try saying the word again.'
      : 'That was not the word we are practising. Listen once more, then try saying it again.')
    const played = await speak(LEVEL7_RETRY_NARRATION_ID, 'encouraging')
    if (mountedRef.current && generation === turnGenerationRef.current) {
      setTeacherState('encouraging')
      setMessage(played ? feedback : `${feedback} Tap the microphone button to try again.`)
    }
  }

  async function beginGreetingSequence() {
    if (!mountedRef.current) return
    const generation = ++turnGenerationRef.current
    greetingCompleteRef.current = false
    if (transitionRef.current !== null) window.clearTimeout(transitionRef.current)
    transitionRef.current = null
    transcriptionControllerRef.current?.abort()
    transcriptionControllerRef.current = null
    submissionInFlightRef.current = false
    stopNarration()
    setWordIndex(0)
    setFlowStage('greeting')
    setRetryReason(null)
    setMessage('Miss Julie is saying hello.')
    setTeacherState('speaking')
    const greeted = await speak(LEVEL7_GREETING_NARRATION_ID, 'pointing')
    if (!mountedRef.current || generation !== turnGenerationRef.current) return
    if (!greeted) {
      showRetry(
        isStaffVoiceAuthorizationError(voiceErrorRef.current) ? 'authorization' : 'narration',
        friendlyVoiceError(voiceErrorRef.current),
      )
      return
    }
    greetingCompleteRef.current = true
    beginWordSequence(0)
  }

  function beginWordSequence(index: number) {
    if (!mountedRef.current) return
    const generation = ++turnGenerationRef.current
    submissionInFlightRef.current = false
    if (transitionRef.current !== null) window.clearTimeout(transitionRef.current)
    transitionRef.current = null
    transcriptionControllerRef.current?.abort()
    transcriptionControllerRef.current = null
    stopNarration()
    setWordIndex(index)
    setWordStage('first-letter')
    setFlowStage('teaching')
    setRetryReason(null)
    setMessage(`Word ${index + 1} of ${LEVEL7_ACTIVITIES.length}. Miss Julie is ready to teach.`)
    setTeacherState('pointing')
    const activity = LEVEL7_ACTIVITIES[index]
    void (async () => {
      const taught = await speak(
        activity.narration.introduction,
        'pointing',
      )
      if (!taught || !mountedRef.current || generation !== turnGenerationRef.current) {
        if (mountedRef.current && generation === turnGenerationRef.current) {
          showRetry(
            isStaffVoiceAuthorizationError(voiceErrorRef.current) ? 'authorization' : 'narration',
            friendlyVoiceError(voiceErrorRef.current),
          )
        }
        return
      }
      setFlowStage('explaining')
      setMessage(`Miss Julie is explaining ${activity.word}.`)
      const explained = await speak(
        activity.narration.explanation,
        'pointing',
      )
      if (!explained || !mountedRef.current || generation !== turnGenerationRef.current) {
        if (mountedRef.current && generation === turnGenerationRef.current) {
          showRetry(
            isStaffVoiceAuthorizationError(voiceErrorRef.current) ? 'authorization' : 'narration',
            friendlyVoiceError(voiceErrorRef.current),
          )
        }
        return
      }
      await askForStudentWord(index, generation, 'first-letter')
    })()
  }

  function retryCurrentWord() {
    if (isRecording || isRequestingMicrophone || isTranscribing || isSpeaking || isNarrationLoading) return
    const generation = ++turnGenerationRef.current
    setRetryReason(null)
    setMessage('Let’s listen once more.')
    if (retryReason === 'permission' || retryReason === 'recording' || retryReason === 'transcription') {
      void askForStudentWord(wordIndex, generation, wordStage)
      return
    }
    if (retryReason === 'narration') {
      if (!greetingCompleteRef.current) {
        void beginGreetingSequence()
      } else {
        beginWordSequence(wordIndex)
      }
      return
    }
    void askForStudentWord(wordIndex, generation, wordStage)
  }

  function handleVideoEnded() {
    const video = videoRef.current
    if (!video || !video.ended || !Number.isFinite(video.duration) || video.duration <= 0 ||
      maxVideoTimeRef.current < video.duration - 1.5) {
      setVideoError('The introduction did not finish playing. Please try it again.')
      setIsVideoPlaying(false)
      return
    }
    setIsVideoPlaying(false)
    setIntroComplete(true)
    setMessage('Introduction finished. Miss Julie’s classroom is opening.')
    void beginGreetingSequence()
  }

  const characterState: Level7TeacherState = isSpeaking
    ? 'speaking'
      : isRecording || flowStage === 'listening' || (flowStage === 'prompting' && !isNarrationLoading)
      ? 'listening'
      : isTranscribing || flowStage === 'transcribing'
        ? 'thinking'
          : flowStage === 'retry' && retryReason === 'authorization'
            ? 'idle'
            : flowStage === 'retry'
            ? 'retry'
            : flowStage === 'celebrating' && teacherState === 'happy'
              ? 'happy'
          : flowStage === 'celebrating' || flowStage === 'complete'
          ? 'celebrating'
              : flowStage === 'teaching' || flowStage === 'explaining'
                ? isNarrationLoading ? 'idle' : 'pointing'
              : teacherState

  const animationState: MissJulieState = characterState === 'happy'
      ? 'celebrating'
      : characterState === 'retry'
        ? 'encouraging'
        : characterState
  const spokenWordIsHighlighted = (flowStage === 'teaching' || flowStage === 'explaining') && isSpeaking
  const canRetry = flowStage === 'retry' && retryReason !== 'authorization' && !isSpeaking && !isNarrationLoading &&
    !isRecording && !isRequestingMicrophone && !isTranscribing

  return (
    <main className={`kg7-preview${introComplete ? ' is-classroom' : ''}`}>
      <header className="kg7-header">
        <div>
          <span className="kg7-eyebrow">KINDERGARTEN · LEVEL 7 · STAFF PREVIEW</span>
          <h1>Two-Letter Words</h1>
        </div>
        <button className="kg7-secondary-button" type="button" onClick={onOpenAuthoringDraft}>
          Open existing authoring draft
        </button>
        <label className="kg7-language-picker">
          Speech language
          <select
            aria-label="Speech language"
            value={speechLanguage}
            disabled={isSpeaking || isNarrationLoading || isRecording || isRequestingMicrophone || isTranscribing}
            onChange={(event) => {
              const next = event.target.value as Level7SpeechLanguage
              speechLanguageRef.current = next
              if (next !== 'auto') responseLanguageRef.current = next
              setSpeechLanguage(next)
            }}
          >
            {LEVEL7_SPEECH_LANGUAGES.map((language) => (
              <option key={language.value} value={language.value}>{language.label}</option>
            ))}
          </select>
        </label>
      </header>

      <AnimatePresence mode="wait" initial={false}>
        {!introComplete ? (
          <motion.section
            key="intro"
            className="kg7-intro"
            aria-label="Two-Letter Words introduction video"
            initial={reduceMotion ? false : { opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            exit={reduceMotion ? undefined : { opacity: 0, y: -10 }}
            transition={{ duration: reduceMotion ? 0 : 0.3 }}
          >
            <div className="kg7-intro__copy">
              <span className="kg7-eyebrow">FIRST, WATCH WITH MISS JULIE</span>
              <h2>Let’s get ready to learn!</h2>
              <p>Watch the complete introduction. The classroom opens only when the video reaches its natural end.</p>
              {videoError ? <p className="kg7-alert" role="alert">{videoError}</p> : null}
              <div className="kg7-intro__actions">
                {!isVideoPlaying ? (
                  <button className="kg7-primary-button" type="button" onClick={playVideo}>
                    {videoError ? 'Try the introduction again' : 'Play introduction'}
                  </button>
                ) : (
                  <button className="kg7-secondary-button" type="button" onClick={() => videoRef.current?.pause()}>
                    Pause video
                  </button>
                )}
                {videoError ? <button className="kg7-secondary-button" type="button" onClick={restartVideo}>Restart video</button> : null}
              </div>
              <p className="kg7-small-note">Staff-only preview · no student progress or grades are created.</p>
            </div>
            <div className="kg7-video-frame">
              <video
                ref={videoRef}
                src={INTRO_VIDEO}
                playsInline
                preload="metadata"
                controls={false}
                disablePictureInPicture
                disableRemotePlayback
                controlsList="nodownload noplaybackrate noremoteplayback"
                onContextMenu={(event) => event.preventDefault()}
                onRateChange={() => {
                  if (videoRef.current && videoRef.current.playbackRate !== 1) videoRef.current.playbackRate = 1
                }}
                onSeeking={restrictForwardSeeking}
                onTimeUpdate={() => {
                  const video = videoRef.current
                  if (!video || video.seeking) return
                  if (video.currentTime <= maxVideoTimeRef.current + 1.25) {
                    maxVideoTimeRef.current = Math.max(maxVideoTimeRef.current, video.currentTime)
                    lastValidVideoTimeRef.current = video.currentTime
                  } else {
                    restrictForwardSeeking()
                  }
                }}
                onPlaying={() => { setIsVideoPlaying(true); setVideoError('') }}
                onPause={() => setIsVideoPlaying(false)}
                onEnded={handleVideoEnded}
                onError={() => {
                  setIsVideoPlaying(false)
                  setVideoError('The introduction video could not load. Check the file and try again.')
                }}
                aria-label="Miss Julie’s Two-Letter Words introduction"
              />
              {!isVideoPlaying ? <span className="kg7-video-frame__play-icon" aria-hidden="true">▶</span> : null}
            </div>
          </motion.section>
        ) : (
          <motion.section
            key="classroom"
            className="kg7-classroom kg-alpha-scene"
            aria-label="Miss Julie’s Two-Letter Words classroom preview"
            initial={reduceMotion ? false : { opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: reduceMotion ? 0 : 0.38 }}
          >
            <aside className="kg7-teacher-panel kg-alpha-teacher" aria-label="Miss Julie">
              <div className="kg-alpha-teacher-glow" aria-hidden="true" />
              <div className={`kg7-teacher-panel__character is-${characterState}`}>
                <Level7MissJulie state={animationState} reducedMotion={Boolean(reduceMotion)} />
              </div>
              <div className="kg7-speech-bubble kg-alpha-speech" role="status" aria-live="polite">
                <p>
                  {flowStage === 'complete'
                    ? 'You said all six words. Wonderful learning!'
                    : flowStage === 'retry' && retryReason === 'authorization'
                      ? 'Please check your school staff permissions to use the preview.'
                    : flowStage === 'retry'
                      ? 'That’s okay! Let’s try again together.'
                      : flowStage === 'greeting'
                        ? 'Hello, children! Welcome to our Two-Letter Words garden.'
                      : flowStage === 'listening'
                        ? 'Your turn! I am listening.'
                        : flowStage === 'transcribing'
                          ? 'Let me think about the word I heard.'
                          : flowStage === 'celebrating'
                            ? 'Excellent! I am so proud of you!'
                            : flowStage === 'explaining'
                              ? `${currentWord.meaning} ${currentWord.spokenExample}`
                              : flowStage === 'prompting'
                                    ? wordStage === 'whole-word'
                                      ? `Very good! Now you tell me. Can you say ${currentWord.word}?`
                                      : `The ${wordStage === 'first-letter' ? 'first' : 'second'} letter is ${level7StageTarget(currentWord.word, wordStage)}. Say ${level7StageTarget(currentWord.word, wordStage)}.`
                            : `We are learning ${currentWord.word}!`}
                </p>
                {isSpeaking ? <span className="kg7-speaking-indicator">Miss Julie is speaking…</span> : null}
                {isNarrationLoading ? <span className="kg7-speaking-indicator">Miss Julie is getting ready to speak…</span> : null}
              </div>
            </aside>

            <section className="kg7-board kg-alpha-quest kg-alpha-teaching-board" aria-label="Interactive digital learning board">
              <div className="kg7-board__header">
                <span>MISS JULIE’S WORD GARDEN</span>
                <span>STAFF PREVIEW</span>
              </div>

              {flowStage === 'complete' ? (
                <div className="kg7-complete">
                  <span className="kg7-complete__sparkles" aria-hidden="true">✦ ✧ ✦</span>
                  <h2>Six little words, beautifully said!</h2>
                  <p>MY · NO · OF · SO · TO · WE</p>
                  <span className="kg7-complete__illustration" aria-hidden="true">🌈 ⭐ 🎈</span>
                  <p className="kg7-board__note">This staff preview does not save scores or student progress.</p>
                </div>
              ) : (
                <div className={`kg7-lesson${flowStage === 'celebrating' ? ' is-celebrating' : ''}`} key={currentWord.word}>
                  <div className="kg7-word-progress" aria-label={`Word ${wordIndex + 1} of ${LEVEL7_ACTIVITIES.length}`}>
                    {LEVEL7_ACTIVITIES.map((word, index) => (
                      <span key={word.word} className={index === wordIndex ? 'is-current' : index < wordIndex ? 'is-visited' : ''} />
                    ))}
                  </div>
                  <p className="kg7-board__kicker">
                    {flowStage === 'greeting'
                      ? 'MISS JULIE SAYS HELLO'
                      : flowStage === 'teaching'
                      ? 'LET’S LEARN THIS WORD'
                      : flowStage === 'explaining'
                        ? 'WHAT DOES IT MEAN?'
                        : 'SAY IT WITH MISS JULIE'}
                  </p>
                  <motion.div
                    className={`kg7-word${spokenWordIsHighlighted ? ' is-pronouncing' : ''}`}
                    data-stage={wordStage}
                    aria-label={`The word ${currentWord.word}`}
                    aria-live="polite"
                  >
                    {currentWord.word.split('').map((letter, index) => (
                      <motion.span
                        key={`${currentWord.word}-${letter}`}
                        className={`kg7-word__letter kg7-word__letter--${index + 1}`}
                        initial={reduceMotion ? false : { opacity: 0, y: 28, scale: 0.7, rotate: index ? 7 : -7 }}
                        animate={{ opacity: 1, y: 0, scale: 1, rotate: 0 }}
                        transition={{ duration: reduceMotion ? 0 : 0.48, delay: reduceMotion ? 0 : index * 0.13, type: 'spring', stiffness: 190, damping: 16 }}
                      >
                        {letter}
                      </motion.span>
                    ))}
                  </motion.div>

                  <div className="kg7-word-card">
                    <div className="kg7-word-card__art" role="img" aria-label={currentWord.pictureLabel}>
                      <span aria-hidden="true">{currentWord.picture}</span>
                    </div>
                    <div className="kg7-word-card__copy">
                      <p>{currentWord.meaning}</p>
                      <strong>{currentWord.example}</strong>
                      <small>{currentWord.prompt}</small>
                    </div>
                  </div>

                  {flowStage === 'retry' && retryReason === 'authorization' ? null : (
                    <div className="kg7-turn-panel" aria-live="polite">
                      <div className={`kg7-microphone${isRecording ? ' is-listening' : ''}`} aria-hidden="true">
                        <Mic size={27} strokeWidth={2.5} />
                      </div>
                      {isRecording ? (
                        <p className="kg7-turn-panel__title">{studentIsSpeaking ? 'I can hear you—keep going!' : 'I’m listening…'}</p>
                      ) : isRequestingMicrophone ? (
                        <p className="kg7-turn-panel__title">Opening your microphone…</p>
                      ) : isTranscribing ? (
                        <p className="kg7-turn-panel__title">Checking the word I heard…</p>
                      ) : flowStage === 'celebrating' ? (
                        <p className="kg7-turn-panel__title">That’s it! You said {currentWord.word}!</p>
                      ) : flowStage === 'retry' ? (
                        <>
                          <p className="kg7-turn-panel__title">{message}</p>
                          <button className="kg7-primary-button kg7-retry-button" type="button" onClick={retryCurrentWord} disabled={!canRetry}>
                            <RotateCw size={19} aria-hidden="true" />
                            {retryReason === 'narration'
                              ? greetingCompleteRef.current
                                ? 'Retry Miss Julie’s voice'
                                : 'Start Learning'
                              : retryReason === 'permission'
                                ? 'Request microphone access'
                                : `Try saying ${level7StageTarget(currentWord.word, wordStage)} again`}
                          </button>
                          {retryReason === 'permission' ? (
                            <p className="kg7-permission-note">Allow microphone access for this site in your browser settings, then retry.</p>
                          ) : null}
                        </>
                      ) : (
                        <>
                          <p className="kg7-turn-panel__title">
                            {flowStage === 'teaching' || flowStage === 'explaining' ? 'Listen to Miss Julie' : 'Get ready to say the word'}
                          </p>
                          <span className="kg7-turn-panel__hint">
                            {flowStage === 'teaching' || flowStage === 'explaining' || flowStage === 'prompting' ? 'The microphone opens after Miss Julie finishes.' : 'Your microphone will open automatically.'}
                          </span>
                        </>
                      )}
                    </div>
                  )}
                </div>
              )}
              {isNarrationLoading || isSpeaking ? (
                <div className="kg7-audio-status" aria-live="polite">
                  <Volume2 size={16} aria-hidden="true" /> {isSpeaking ? 'Miss Julie is speaking' : 'Preparing Miss Julie’s voice'}
                </div>
              ) : null}
            </section>
          </motion.section>
        )}
      </AnimatePresence>

      {!introComplete ? (
        <p className="kg7-page-status" role="status" aria-live="polite">
          {isVideoPlaying ? 'Introduction playing. Forward seeking is restricted.' : 'Watch the complete introduction to continue.'}
        </p>
      ) : null}
    </main>
  )
}
