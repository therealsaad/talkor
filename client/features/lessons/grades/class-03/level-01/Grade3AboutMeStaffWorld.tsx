import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useReducedMotion } from 'framer-motion'
import {
  ArrowRight,
  BookOpen,
  Building2,
  CalendarDays,
  CheckCircle2,
  ChevronRight,
  CircleHelp,
  Gift,
  Heart,
  House,
  MapPin,
  Mic,
  Palette,
  School,
  Sparkles,
  Users,
  Volume2,
} from 'lucide-react'
import type { JulieVisualState } from '@/components/student/lesson/miss-julie-character'
import type { MissJulieState } from '../../kg/level-01/components/AnimatedMissJulie'
import { Level7MissJulie } from '../../kg/level-07/Level7MissJulie'
import { voiceService, type VoicePlaybackState } from '@/services/voice-service'
import type { ActivityItem } from '@/services/curriculum-service'
import { ABOUT_ME_UNIT_PLAN, PERFORM_PROMPTS } from './activities'
import './grade3-about-me-world.module.css'
import '../../kg/level-07/level-07-classroom.css'

const grade3AboutMeVocabulary = ABOUT_ME_UNIT_PLAN.vocabularyCards
const grade3SentencePatterns = ABOUT_ME_UNIT_PLAN.sentencePatterns
const grade3PerformPrompts = PERFORM_PROMPTS

type PracticeStage = 'Learn' | 'Use' | 'Perform' | 'Review'
type LearnPart = 'word' | 'sentence'
type LessonResponse = { transcript: string; prompt: string }

const PRACTICE_STAGES: PracticeStage[] = ['Learn', 'Use', 'Perform', 'Review']
const WORD_ICONS = [CalendarDays, School, Palette, Heart, House, School, Users, Gift, MapPin, Building2]

function isPracticeStage(stage: string): stage is PracticeStage {
  return PRACTICE_STAGES.includes(stage as PracticeStage)
}

function getStageTotal(stage: PracticeStage): number {
  if (stage === 'Learn') return grade3AboutMeVocabulary.length
  if (stage === 'Use') return grade3SentencePatterns.length
  if (stage === 'Perform') return grade3PerformPrompts.length
  return 1
}

function getStepKey(stage: PracticeStage, index: number, learnPart: LearnPart = 'word'): string {
  if (stage === 'Learn') return `learn:${grade3AboutMeVocabulary[index]?.word ?? index}:${learnPart}`
  if (stage === 'Use') return `use:${grade3SentencePatterns[index]?.label ?? index}`
  if (stage === 'Perform') return `perform:${grade3PerformPrompts[index]?.label ?? index}`
  return 'review:recap'
}

function getPrompt(stage: PracticeStage, index: number, completed: number, learnPart: LearnPart = 'word'): string {
  if (stage === 'Learn') {
    const item = grade3AboutMeVocabulary[index]
    if (learnPart === 'sentence') {
      return `Listen to this sentence: ${item.example} Now say the whole sentence.`
    }
    const greeting = index === 0
      ? 'Hello! I am Miss Julie. Welcome to our classroom. Today we will learn about ourselves.'
      : `Well done for trying. Let us learn another word: ${item.word}.`
    return `${greeting} The word is ${item.word}. ${item.meaning} Now say the word ${item.word}.`
  }
  if (stage === 'Use') {
    const item = grade3SentencePatterns[index]
    const spokenPattern = item.pattern.replace(/_+/g, 'blank')
    return `Now let us practise a sentence pattern. ${spokenPattern} Here is an example: ${item.example} Say your own sentence using this pattern.`
  }
  if (stage === 'Perform') {
    const item = grade3PerformPrompts[index]
    return `It is your turn to tell me about yourself. ${item.question} Take your time, and answer in a complete sentence if you can.`
  }
  const words = grade3AboutMeVocabulary.map((item) => item.word).join(', ')
  return `Wonderful work! Let us review. We learned these ten words: ${words}. You completed ${completed} spoken practice activities. Tell me one thing you learned about yourself.`
}

function getLearningLines(index: number, part: LearnPart): {
  text: string
  cue?: 'word' | 'sentence'
  emotion?: JulieVisualState
}[] {
  const item = grade3AboutMeVocabulary[index]
  if (part === 'sentence') {
    return [
      { text: `Now let us use ${item.word} in a sentence.`, emotion: 'teaching' },
      { text: 'Listen carefully.' },
      { text: item.example, cue: 'sentence' },
      { text: 'Your turn. Please say the whole sentence.' },
    ]
  }
  return [
    { text: index === 0
      ? 'Hello! I am Miss Julie. Welcome to our classroom. Today we will learn about ourselves.'
      : `Well done for trying. Let us learn another word: ${item.word}.`, emotion: index === 0 ? 'greeting' : 'teaching' },
    { text: 'Listen to the new word.' },
    { text: item.word, cue: 'word' },
    { text: `${item.word} means ${item.meaning}` },
    { text: `Now you say ${item.word}.` },
  ]
}

function getResponseFeedback(transcript: string): string {
  return `Thank you for speaking. I heard: ${transcript.trim()}. Let us keep practising together.`
}

function getFriendlyError(error: unknown): string {
  if (error instanceof Error && error.name === 'NotAllowedError') {
    return 'Microphone permission was not granted. Please allow microphone access and try again.'
  }
  if (error instanceof Error && error.name === 'NotFoundError') {
    return 'I could not find a microphone. Connect one, then retry this question.'
  }
  if (error instanceof Error && error.name === 'NotReadableError') {
    return 'The microphone is busy or unavailable. Close other apps using it and retry.'
  }
  return error instanceof Error ? error.message : 'The voice service could not complete this step. Please try again.'
}

async function requestMicrophonePermission(): Promise<void> {
  if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
    throw new Error('Voice recording is not supported in this browser. Please use a current version of Chrome or Edge.')
  }
  const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
  stream.getTracks().forEach((track) => track.stop())
}

function captureStudentAnswer(
  onListening: (listening: boolean) => void,
  onRecordingNotice: (notice: string) => void,
  signal: AbortSignal,
): Promise<{ audio: Blob; durationMs: number }> {
  return navigator.mediaDevices.getUserMedia({ audio: true }).then((stream) => new Promise<{ audio: Blob; durationMs: number }>((resolve, reject) => {
    let recorder: MediaRecorder | undefined
    let audioContext: AudioContext | undefined
    let silenceTimer: number | undefined
    let maximumTimer: number | undefined
    let settled = false
    let aborted = false
    const chunks: BlobPart[] = []
    let startedAt = 0

    const cleanup = () => {
      signal.removeEventListener('abort', abortRecording)
      if (silenceTimer !== undefined) window.clearInterval(silenceTimer)
      if (maximumTimer !== undefined) window.clearTimeout(maximumTimer)
      if (audioContext) void audioContext.close().catch((error: unknown) => {
        onRecordingNotice(getFriendlyError(error))
      })
      stream.getTracks().forEach((track) => track.stop())
      onListening(false)
    }

    const rejectRecording = (error: Error) => {
      if (settled) return
      settled = true
      cleanup()
      reject(error)
    }

    const abortRecording = () => {
      aborted = true
      if (recorder?.state === 'recording') recorder.stop()
      else rejectRecording(new DOMException('Recording cancelled', 'AbortError'))
    }

    try {
      const mimeType = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4']
        .find((candidate) => MediaRecorder.isTypeSupported(candidate))
      recorder = mimeType ? new MediaRecorder(stream, { mimeType }) : new MediaRecorder(stream)
      recorder.ondataavailable = (event) => {
        if (event.data.size > 0) chunks.push(event.data)
      }
      recorder.onerror = () => {
        rejectRecording(new Error('The microphone recorder stopped unexpectedly. Please retry this question.'))
      }
      recorder.onstop = () => {
        if (settled) return
        settled = true
        if (aborted) {
          cleanup()
          reject(new DOMException('Recording cancelled', 'AbortError'))
          return
        }
        const durationMs = Math.max(0, Math.round(performance.now() - startedAt))
        cleanup()
        const audio = new Blob(chunks, { type: recorder?.mimeType || 'audio/webm' })
        if (!audio.size) {
          reject(new Error('I did not receive any microphone audio. Please check your microphone and retry.'))
          return
        }
        resolve({ audio, durationMs })
      }

      if (signal.aborted) {
        rejectRecording(new DOMException('Recording cancelled', 'AbortError'))
        return
      }
      signal.addEventListener('abort', abortRecording, { once: true })
      recorder.start(250)
      startedAt = performance.now()
      onListening(true)
      maximumTimer = window.setTimeout(() => {
        if (recorder?.state === 'recording') recorder.stop()
      }, 10_500)

      if (typeof AudioContext !== 'undefined') {
        try {
          audioContext = new AudioContext()
          const analyser = audioContext.createAnalyser()
          analyser.fftSize = 512
          audioContext.createMediaStreamSource(stream).connect(analyser)
          const samples = new Uint8Array(analyser.fftSize)
          let heardVoice = false
          let lastVoiceAt = startedAt
          void audioContext.resume().then(() => {
            if (settled) return
            silenceTimer = window.setInterval(() => {
              analyser.getByteTimeDomainData(samples)
              let energy = 0
              for (const sample of samples) {
                const normalized = (sample - 128) / 128
                energy += normalized * normalized
              }
              const now = performance.now()
              if (Math.sqrt(energy / samples.length) > 0.02) {
                heardVoice = true
                lastVoiceAt = now
              } else if (heardVoice && now - lastVoiceAt > 1_300 && recorder?.state === 'recording') {
                recorder.stop()
              }
            }, 200)
          }).catch((error: unknown) => {
            onRecordingNotice(`Automatic silence detection is unavailable. The recording will stop after 10 seconds. ${getFriendlyError(error)}`)
          })
        } catch (error) {
          onRecordingNotice(`Automatic silence detection is unavailable. The recording will stop after 10 seconds. ${getFriendlyError(error)}`)
        }
      } else {
        onRecordingNotice('Automatic silence detection is not supported here. The recording will stop after 10 seconds.')
      }
    } catch (error) {
      rejectRecording(error instanceof Error ? error : new Error('Could not start microphone recording.'))
    }
  }))
}

export function Grade3AboutMeStaffWorld({
  activity,
  onAdvance,
}: {
  activity: ActivityItem
  onAdvance: () => void
}) {
  const reduceMotion = useReducedMotion()
  const stage = activity.title
  const currentActivityKey = activity.activityKey || activity.id
  const [lessonStarted, setLessonStarted] = useState(false)
  const [permissionPending, setPermissionPending] = useState(false)
  const [permissionGranted, setPermissionGranted] = useState(false)
  const permissionRef = useRef(false)
  const sequenceRef = useRef(0)
  const captureAbortRef = useRef<AbortController | null>(null)
  const activeActivityRef = useRef(currentActivityKey)
  const [learnIndex, setLearnIndex] = useState(0)
  const [learnPart, setLearnPart] = useState<LearnPart>('word')
  const [useIndex, setUseIndex] = useState(0)
  const [performIndex, setPerformIndex] = useState(0)
  const [responses, setResponses] = useState<Record<string, LessonResponse>>({})
  const [voiceState, setVoiceState] = useState<VoicePlaybackState>('idle')
  const [teacherState, setTeacherState] = useState<JulieVisualState>('greeting')
  const [teacherMessage, setTeacherMessage] = useState('Miss Julie is ready to teach you.')
  const [voiceError, setVoiceError] = useState('')
  const [recordingNotice, setRecordingNotice] = useState('')
  const [isListening, setIsListening] = useState(false)
  const [activeBoardCue, setActiveBoardCue] = useState<'word' | 'sentence' | null>(null)
  const [reviewResponseReady, setReviewResponseReady] = useState(false)

  const isUnitCheck = stage === 'Unit Check'
  const activeStage = isPracticeStage(stage) ? stage : null
  const activeIndex = activeStage === 'Learn'
    ? learnIndex
    : activeStage === 'Use'
      ? useIndex
      : activeStage === 'Perform'
        ? performIndex
        : 0
  const currentKey = activeStage ? getStepKey(activeStage, activeIndex, learnPart) : ''
  const currentResponse = currentKey ? responses[currentKey] : undefined
  const responseCount = Object.keys(responses).length
  const totalPracticeSteps = grade3AboutMeVocabulary.length * 2 + grade3SentencePatterns.length + grade3PerformPrompts.length + 1
  const vocabulary = grade3AboutMeVocabulary[activeStage === 'Learn' ? activeIndex : 0]
  const VocabularyIcon = WORD_ICONS[activeStage === 'Learn' ? activeIndex : 0]
  const availableVoiceCapture = typeof window !== 'undefined'
    && Boolean(navigator.mediaDevices?.getUserMedia)
    && typeof MediaRecorder !== 'undefined'
  const step = activeIndex + 1
  const total = activeStage ? getStageTotal(activeStage) : 0

  const updateStageIndex = useCallback((nextStage: PracticeStage, nextIndex: number) => {
    if (nextStage === 'Learn') setLearnIndex(nextIndex)
    if (nextStage === 'Use') setUseIndex(nextIndex)
    if (nextStage === 'Perform') setPerformIndex(nextIndex)
  }, [])

  const speakTeacherLine = useCallback(async (
    text: string,
    key: string,
    sequenceId: number,
    emotion: JulieVisualState = 'teaching',
  ) => {
    setTeacherMessage(text)
    setTeacherState(emotion)
    setVoiceState('loading')
    setVoiceError('')
    try {
      const result = await voiceService.speakStaffPreview(
        text,
        (state, message) => {
          if (sequenceId !== sequenceRef.current) return
          setVoiceState(state)
          if (state === 'error') setVoiceError(message || 'Miss Julie could not play the voice audio.')
          else if (state === 'speaking') setTeacherState('speaking')
        },
        `grade3-about-me:${key}:${sequenceId}`,
      )
      if (sequenceId !== sequenceRef.current) return false
      if (result !== 'spoken') {
        setVoiceState('error')
        setTeacherState('encouraging')
        setVoiceError('Miss Julie’s configured voice service could not play this line. Retry before continuing.')
        return false
      }
      setVoiceState('idle')
      setTeacherState(emotion)
      return true
    } catch (error) {
      if (sequenceId === sequenceRef.current) {
        setVoiceState('error')
        setTeacherState('encouraging')
        setVoiceError(getFriendlyError(error))
      }
      return false
    }
  }, [])

  const runStep = useCallback(async function runStep(
    currentStage: PracticeStage,
    index: number,
    silenceRetry: number,
    sequenceId: number,
    currentLearnPart: LearnPart = 'word',
  ): Promise<void> {
    if (sequenceId !== sequenceRef.current) return
    updateStageIndex(currentStage, index)
    if (currentStage === 'Learn') setLearnPart(currentLearnPart)
    const key = getStepKey(currentStage, index, currentLearnPart)
    const prompt = getPrompt(currentStage, index, responseCount, currentLearnPart)
    setVoiceError('')
    setRecordingNotice('')
    setReviewResponseReady(false)
    setTeacherState(currentStage === 'Learn' && index === 0 && currentLearnPart === 'word' ? 'greeting' : 'teaching')

    const speechLines = currentStage === 'Learn'
      ? getLearningLines(index, currentLearnPart)
      : [{ text: prompt }]
    for (const [lineIndex, line] of speechLines.entries()) {
      setActiveBoardCue(line.cue || null)
      const lineSpoken = await speakTeacherLine(
        line.text,
        `${key}:instruction:${lineIndex}`,
        sequenceId,
        line.emotion || 'teaching',
      )
      setActiveBoardCue(null)
      if (sequenceId !== sequenceRef.current) return
      if (!lineSpoken) return
    }
    if (!permissionRef.current) {
      setVoiceError('Microphone access is not available. Allow microphone access and retry this activity.')
      setTeacherState('encouraging')
      return
    }

    setTeacherState('thinking')
    setRecordingNotice('')
    let capture: { audio: Blob; durationMs: number }
    const captureController = new AbortController()
    captureAbortRef.current = captureController
    try {
      capture = await captureStudentAnswer(
        (listening) => {
          if (sequenceId === sequenceRef.current) {
            setIsListening(listening)
            setTeacherState(listening ? 'listening' : 'thinking')
          }
        },
        (notice) => {
          if (sequenceId === sequenceRef.current) setRecordingNotice(notice)
        },
        captureController.signal,
      )
    } catch (error) {
      if (sequenceId !== sequenceRef.current) return
      setVoiceError(getFriendlyError(error))
      setTeacherState('encouraging')
      return
    } finally {
      if (captureAbortRef.current === captureController) captureAbortRef.current = null
    }
    if (sequenceId !== sequenceRef.current) return

    setTeacherState('thinking')
    setTeacherMessage('Miss Julie is listening to your answer.')
    let transcript: string
    try {
      const result = await voiceService.transcribeStaffPreviewAudio(capture.audio, capture.durationMs)
      if (sequenceId !== sequenceRef.current) return
      transcript = result.transcript.trim()
      if (!transcript) throw new Error('I could not hear any words. Please speak clearly and try again.')
    } catch (error) {
      if (sequenceId !== sequenceRef.current) return
      const message = getFriendlyError(error)
      if (/no speech|no words|empty audio|did not hear/i.test(message) && silenceRetry < 1) {
        setTeacherState('encouraging')
        const retrySpoken = await speakTeacherLine(
          'Good try! Let us practise together. Listen once more, then try.',
          `${key}:silence-retry`,
          sequenceId,
          'gentle-correction',
        )
        if (retrySpoken) await runStep(currentStage, index, silenceRetry + 1, sequenceId, currentLearnPart)
        return
      }
      setVoiceError(message)
      setTeacherState('encouraging')
      return
    }

    const feedback = getResponseFeedback(transcript)
    setResponses((previous) => ({ ...previous, [key]: { transcript, prompt } }))
    const feedbackSpoken = await speakTeacherLine(feedback, `${key}:feedback`, sequenceId, 'encouraging')
    if (sequenceId !== sequenceRef.current) return
    if (!feedbackSpoken) return

    if (currentStage === 'Review') {
      setTeacherState('encouraging')
      setReviewResponseReady(true)
      return
    }
    if (currentStage === 'Learn' && currentLearnPart === 'word') {
      await runStep(currentStage, index, 0, sequenceId, 'sentence')
      return
    }
    const nextIndex = index + 1
    if (nextIndex < getStageTotal(currentStage)) {
      await runStep(currentStage, nextIndex, 0, sequenceId, 'word')
    } else {
      onAdvance()
    }
  }, [onAdvance, responseCount, speakTeacherLine, updateStageIndex])

  const startLesson = useCallback(async () => {
    setPermissionPending(true)
    setVoiceError('')
    try {
      await requestMicrophonePermission()
      permissionRef.current = true
      setPermissionGranted(true)
      setLessonStarted(true)
      const sequenceId = ++sequenceRef.current
      if (isPracticeStage(stage)) void runStep(stage, 0, 0, sequenceId)
    } catch (error) {
      permissionRef.current = false
      setPermissionGranted(false)
      setVoiceError(getFriendlyError(error))
    } finally {
      setPermissionPending(false)
    }
  }, [runStep, stage])

  const retryCurrentStep = useCallback(async () => {
    if (!activeStage) return
    setVoiceError('')
    if (!permissionRef.current) {
      setPermissionPending(true)
      try {
        await requestMicrophonePermission()
        permissionRef.current = true
        setPermissionGranted(true)
      } catch (error) {
        setVoiceError(getFriendlyError(error))
        setPermissionPending(false)
        return
      }
      setPermissionPending(false)
    }
    const sequenceId = ++sequenceRef.current
    const encouragementSpoken = await speakTeacherLine(
      'Good try! Let us practise together. Listen once more, then try.',
      `retry:${getStepKey(activeStage, activeIndex, learnPart)}`,
      sequenceId,
      'gentle-correction',
    )
    if (encouragementSpoken) void runStep(activeStage, activeIndex, 0, sequenceId, learnPart)
  }, [activeIndex, activeStage, learnPart, runStep, speakTeacherLine])

  useEffect(() => {
    if (activeActivityRef.current === currentActivityKey) return
    activeActivityRef.current = currentActivityKey
    captureAbortRef.current?.abort()
    if (!lessonStarted) return
    const sequenceId = ++sequenceRef.current
    setVoiceError('')
    setReviewResponseReady(false)
    if (isPracticeStage(stage)) {
      updateStageIndex(stage, 0)
      setLearnPart('word')
      void runStep(stage, 0, 0, sequenceId, 'word')
    } else if (isUnitCheck) {
      voiceService.stop()
      setTeacherState('teaching')
      setTeacherMessage('Unit Check is unavailable until an approved evaluation contract is in place.')
    }
  }, [currentActivityKey, isUnitCheck, lessonStarted, runStep, stage, updateStageIndex])

  useEffect(() => {
    if (lessonStarted || isUnitCheck || !isPracticeStage(stage)) return
    setLessonStarted(true)
    const sequenceId = ++sequenceRef.current
    activeActivityRef.current = currentActivityKey
    void runStep(stage, 0, 0, sequenceId, 'word')
  }, [currentActivityKey, isUnitCheck, lessonStarted, runStep, stage])

  useEffect(() => () => {
    sequenceRef.current += 1
    captureAbortRef.current?.abort()
    voiceService.stop()
  }, [])

  useEffect(() => {
    if (isListening) setTeacherState('listening')
  }, [isListening])

  const characterState = useMemo<JulieVisualState>(() => {
    if (isListening) return 'listening'
    if (voiceState === 'speaking') return 'speaking'
    return teacherState
  }, [isListening, teacherState, voiceState])

  const currentVocabulary = vocabulary ?? grade3AboutMeVocabulary[0]
  const currentPrompt = activeStage ? getPrompt(activeStage, activeIndex, responseCount, learnPart) : ''
  const stageIndex = PRACTICE_STAGES.indexOf(stage as PracticeStage)
  const previewedStages = stageIndex < 0 ? PRACTICE_STAGES.length : stageIndex
  const responseEntries = Object.entries(responses)
  const recognitionMode = 'Talkora speech recognition · live transcript'
  const julieState: MissJulieState = characterState === 'speaking'
    ? 'speaking'
    : characterState === 'listening'
      ? 'listening'
      : characterState === 'thinking'
        ? 'thinking'
        : characterState === 'greeting'
          ? 'idle'
          : characterState === 'teaching' || characterState === 'modeling'
            ? 'pointing'
            : characterState === 'encouraging' || characterState === 'gentle-correction'
              ? 'encouraging'
              : characterState === 'celebrating' || characterState === 'proud'
                ? 'celebrating'
                : 'idle'

  return (
    <main className="grade3World liveClassroom" data-grade3-level="1" data-testid="grade3-about-me-classroom">
      <header className="grade3World__topbar classroomTopbar">
        <div className="grade3World__brand">
          <div className="grade3World__brandIcon"><BookOpen size={24} /></div>
          <div>
            <p className="grade3World__eyebrow">Talkora classroom · Grade 3</p>
            <h1>About Me</h1>
          </div>
        </div>
        <div className="grade3World__topMeta">
          <span className="grade3World__previewBadge">Staff preview</span>
          <span className="grade3World__stepCount">
            {isUnitCheck ? 'Unit Check' : `${stage} · ${step} of ${total}${activeStage === 'Learn' ? ` · Say the ${learnPart}` : ''}`}
          </span>
        </div>
      </header>

      <nav className="grade3World__progress classroomProgress" aria-label="Preview sequence">
        {PRACTICE_STAGES.map((stageName, index) => {
          const wasPreviewed = index < previewedStages
          const isCurrent = stageName === stage
          return (
            <div
              aria-current={isCurrent ? 'step' : undefined}
              className={`grade3World__progressItem ${isCurrent ? 'is-current' : ''} ${wasPreviewed ? 'is-previewed' : ''}`}
              key={stageName}
            >
              <span className="grade3World__progressNumber">{index + 1}</span>
              <span>{stageName}</span>
              {index < PRACTICE_STAGES.length - 1 && <span className="grade3World__progressLine" />}
            </div>
          )
        })}
        <div className="grade3World__progressItem is-disabled" aria-label="Unit Check unavailable">
          <span className="grade3World__progressNumber"><CircleHelp size={17} /></span>
          <span>Unit Check</span>
        </div>
      </nav>

      <section className="grade3World__stage liveClassroom__stage">
        <div className="grade3World__teacherPanel" data-teacher-state={characterState}>
          <div className="grade3World__teacherHalo" />
          <p className="grade3World__teacherSpeech" aria-live="polite">{teacherMessage}</p>
          <div className="grade3World__teacherScene">
            <div className={`kg7-teacher-panel__character is-${julieState}`}>
              <Level7MissJulie state={julieState} reducedMotion={Boolean(reduceMotion)} />
            </div>
          </div>
          <div className={`grade3World__voiceStatus ${voiceState === 'speaking' ? 'is-speaking' : ''} ${isListening ? 'is-listening' : ''}`}>
            {isListening ? <Mic size={17} /> : <Volume2 size={17} />}
            <span>{isListening
              ? 'Listening to you'
              : voiceState === 'speaking'
                ? 'Miss Julie is speaking'
                : voiceState === 'loading'
                  ? 'Miss Julie is preparing to speak'
                  : voiceState === 'error'
                    ? 'Miss Julie’s voice is unavailable'
                    : teacherState === 'thinking'
                      ? 'Miss Julie is thinking'
                      : 'Voice lesson ready'}</span>
            {voiceState === 'speaking' && <span className="grade3World__voiceWaves" aria-hidden="true"><i /><i /><i /><i /></span>}
            {isListening && <span className="grade3World__listeningPulse" aria-hidden="true" />}
          </div>
          <p className="grade3World__teacherCaption">Miss Julie · your English teacher</p>
          <p className="grade3World__previewEvaluationNote">
            Staff practice only. Answers are not evaluated; no stars or completion are awarded.
          </p>
        </div>

        <div className="grade3World__boardPanel">
          <div className="grade3World__smartboard">
            <div className="grade3World__boardHeader">
              <div>
                <span className="grade3World__boardKicker">{isUnitCheck ? 'Coming later' : `Stage ${Math.max(1, previewedStages + 1)} · ${stage}`}</span>
                <h2>{isUnitCheck ? 'Unit Check' : activeStage === 'Learn' ? 'Today’s word' : activeStage === 'Use' ? 'Let’s make a sentence' : activeStage === 'Perform' ? 'Your turn to speak' : 'Our classroom review'}</h2>
              </div>
              <div className="grade3World__boardProgress">{isUnitCheck ? 'Unavailable' : `${responseCount} / ${totalPracticeSteps} responses heard`}</div>
            </div>

            {activeStage === 'Learn' && (
              <>
                <div className="grade3World__wordCard" key={currentVocabulary.word}>
                  <div
                    className="grade3World__wordIllustration"
                    role="img"
                    aria-label={`Picture for ${currentVocabulary.word}`}
                    data-word-speaking={activeBoardCue === 'word' && voiceState === 'speaking'}
                  >
                    <VocabularyIcon size={56} strokeWidth={1.7} aria-hidden="true" />
                  </div>
                  <div className="grade3World__wordCopy">
                    <span className="grade3World__wordLabel">WORD {String(activeIndex + 1).padStart(2, '0')} OF 10</span>
                    <h3
                      aria-label={currentVocabulary.word.toUpperCase()}
                      data-word-speaking={activeBoardCue === 'word' && voiceState === 'speaking'}
                    >
                      {currentVocabulary.word.toUpperCase().split('').map((letter, index) => (
                        <span className="grade3World__wordLetter" key={`${currentVocabulary.word}-${index}`} style={{ animationDelay: `${index * 75}ms` }}>
                          {letter}
                        </span>
                      ))}
                    </h3>
                    <p>{currentVocabulary.meaning}</p>
                    <p className="grade3World__pronunciation"><Volume2 size={15} aria-hidden="true" /> Say it slowly: <strong>{currentVocabulary.pronunciation}</strong></p>
                  </div>
                </div>
                <div className="grade3World__exampleBox">
                  <span>EXAMPLE SENTENCE</span>
                  <p data-sentence-speaking={activeBoardCue === 'sentence' && voiceState === 'speaking'}>“{currentVocabulary.example}”</p>
                </div>
                <div className="grade3World__wordStrip" aria-label="Vocabulary words">
                  {grade3AboutMeVocabulary.map((item, index) => (
                    <span
                      className={`${index === activeIndex ? 'is-active' : ''} ${responses[getStepKey('Learn', index, 'word')] && responses[getStepKey('Learn', index, 'sentence')] ? 'is-heard' : ''}`}
                      key={item.word}
                    >
                      {item.word}
                    </span>
                  ))}
                </div>
              </>
            )}

            {activeStage === 'Use' && (
              <div className="grade3World__promptCard">
                <span className="grade3World__wordLabel">SENTENCE PATTERN {activeIndex + 1} OF {grade3SentencePatterns.length}</span>
                <h3>{grade3SentencePatterns[activeIndex]?.pattern}</h3>
                <div className="grade3World__exampleBox">
                  <span>EXAMPLE</span>
                  <p>“{grade3SentencePatterns[activeIndex]?.example}”</p>
                </div>
                <p className="grade3World__instruction">Make the sentence true for you. Miss Julie will listen and show the words she heard.</p>
              </div>
            )}

            {activeStage === 'Perform' && (
              <div className="grade3World__promptCard">
                <span className="grade3World__wordLabel">ABOUT YOU · QUESTION {activeIndex + 1} OF {grade3PerformPrompts.length}</span>
                <h3>{grade3PerformPrompts[activeIndex]?.question}</h3>
                <p className="grade3World__instruction">Take your time. You can answer in your own words.</p>
              </div>
            )}

            {activeStage === 'Review' && (
              <div className="grade3World__reviewPanel">
                <div className="grade3World__reviewIntro">
                  <Sparkles size={26} />
                  <div>
                    <h3>Review your spoken practice</h3>
                    <p>{responseCount} of {totalPracticeSteps} spoken responses were captured in this staff preview. Answers are not evaluated and no pronunciation score or lesson completion is generated.</p>
                  </div>
                </div>
                <div className="grade3World__reviewWords">
                  {grade3AboutMeVocabulary.map((item) => <span key={item.word}>{item.word}</span>)}
                </div>
                <div className="grade3World__responseList">
                  {responseEntries.length > 0
                    ? responseEntries.map(([key, response]) => (
                      <div className="grade3World__responseItem" key={key}>
                        <CheckCircle2 size={16} />
                        <div><strong>{response.prompt}</strong><span>“{response.transcript}”</span></div>
                      </div>
                    ))
                    : <p>No spoken responses were captured yet. Retry the review question to continue.</p>}
                </div>
                {reviewResponseReady && (
                  <button className="grade3World__startButton" onClick={onAdvance}>
                    Continue to Unit Check preview <ArrowRight size={20} />
                  </button>
                )}
              </div>
            )}

            {isUnitCheck && (
              <div className="grade3World__promptCard">
                <span className="grade3World__wordLabel">NOT AVAILABLE IN STAFF PREVIEW</span>
                <h3>A proper evaluation contract is required.</h3>
                <p className="grade3World__instruction">This lesson does not generate a score. Unit Check remains disabled until an approved evaluator is integrated.</p>
              </div>
            )}

            {activeStage && activeStage !== 'Review' && currentResponse && (
              <div className="grade3World__recognizedAnswer">
                <span><CheckCircle2 size={16} /> Miss Julie heard</span>
                <p>“{currentResponse.transcript}”</p>
              </div>
            )}
            {activeStage && activeStage !== 'Review' && currentPrompt && !currentResponse && lessonStarted && (
              <div className="grade3World__instructionLine">
                <Mic size={17} />
                <span>{isListening ? 'Speak now. The microphone stops after a pause.' : teacherMessage}</span>
              </div>
            )}
            {recordingNotice && <p className="grade3World__recordingNotice">{recordingNotice}</p>}
            {voiceError && (
              <div className="grade3World__voiceError" role="alert">
                <p>{voiceError}</p>
                {activeStage && lessonStarted && (
                  <div className="grade3World__recoveryActions">
                    <button className="grade3World__retryButton" onClick={() => void retryCurrentStep()} disabled={permissionPending}>
                      {permissionPending ? 'Checking microphone…' : permissionGranted ? 'Try this question again' : 'Retry microphone permission'}
                    </button>
                  </div>
                )}
              </div>
            )}

            {!lessonStarted && !isUnitCheck && (
              <div className="grade3World__startPanel" aria-live="polite">
                <p>Opening Miss Julie’s classroom…</p>
              </div>
            )}

            {isUnitCheck && (
              <button className="grade3World__disabledButton" disabled>Unit Check unavailable</button>
            )}
          </div>

          <div className="grade3World__classroomFooter">
            <span><Volume2 size={15} /> Talkora configured voice service</span>
            <span><Mic size={15} /> {recognitionMode}</span>
          </div>
        </div>
      </section>

      <footer className="grade3World__lessonFooter">
        <div className="grade3World__footerProgress">
          <span>{responseCount} responses heard</span>
          <div className="grade3World__footerTrack"><i style={{ width: `${Math.min(100, Math.round((responseCount / totalPracticeSteps) * 100))}%` }} /></div>
          <span>{totalPracticeSteps} practice turns</span>
        </div>
        <div className="grade3World__nextHint">
          {isUnitCheck ? 'Evaluation stays safely unavailable' : lessonStarted && !voiceError ? 'Listen, speak, and Miss Julie will guide the next step' : 'Your microphone is used only after you start'}
          {!isUnitCheck && <ChevronRight size={18} />}
        </div>
      </footer>
      <span className="grade3World__srOnly" aria-live="polite">{teacherMessage} {isListening ? 'Listening.' : ''}</span>
      <span className="grade3World__srOnly">{permissionGranted ? 'Microphone permission granted.' : ''}</span>
    </main>
  )
}
