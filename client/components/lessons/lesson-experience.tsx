'use client'

import { canInterruptTeacher } from '@/lib/teacher-interruption'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { boundedVoiceFinal, monitorMicrophoneLoss } from '@/lib/voice-turn-safety'
import { requestKGMicrophone } from '@/lib/kg-microphone'
import { watchVoiceActivity } from '@/lib/voice-activity'
import { lessonAdaptiveEndpoint } from '@/lib/lesson-adaptive-endpoint'
import { isClass1NoSpeechError, class1SilenceRecovery } from '@/lib/class1-microphone-recovery'
import { class1TurnWaitCue } from '@/lib/class1-turn-wait-cue'
import { joinClass1PoemRecitalParts } from '@/lib/class1-poem-recital'
import { getStoredToken } from '@/lib/api-client'
import { isGrade3MicrophoneReady } from '@/features/lessons/grades/class-03/level-01/microphone-readiness'
import { beginRealtimeStt, type RealtimeStt } from '@/services/realtime-stt'
import { isTelemetryRequested, lessonTurnTelemetry, setTelemetrySession } from '@/lib/lesson-turn-telemetry'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { Award, BookOpen, RotateCcw, Sparkles, Trophy } from 'lucide-react'
import type { ActivityItem } from '@/services/curriculum-service'
import { voiceService, type VoiceAIResponse, type VoicePriority, type VoiceSessionData } from '@/services/voice-service'
import { useMissJulieVoice } from '@/hooks/use-miss-julie-voice'
import { useAcousticBargeIn } from '@/hooks/use-acoustic-barge-in'
import { LessonHud } from '@/components/student/lesson/lesson-hud'
import { LatencyReportButton } from '@/components/latency-report-button'
import { Class2Homework } from '@/features/lessons/grades/class-02/level-01/Class2Homework'
import { LessonWorld, TalkoraWorldLoader } from '@/components/student/lesson/lesson-world'
import type { ActivityResponsePhase } from '@/components/student/lesson/activity-response'
import { resolveStageLabel, resolveWorldForLevel } from '@/components/student/worlds/world-config'
import type { JulieVisualState } from '@/components/student/lesson/miss-julie-character'
import { getWarmupPrompts, isWarmupActivity, resolveActivityTeacherLine, warmupQuestion } from '@/services/lesson-presentation'
import { progressService } from '@/services/progress-service'
import { firstUnfinishedActivity, isOpenLessonConversation, personalizeLessonText, shouldUseLessonVoice } from '@/services/lesson-progress'
import { KGLessonIntro } from '@/components/student/lesson/kg-lesson-intro'
import { Class1LessonIntro } from '@/features/lessons/grades/class-01/level-01/Class1LessonIntro'
import { Class1SpokenHomework } from '@/features/lessons/grades/class-01/level-01/Class1SpokenHomework'
import { FIRST_DAY_POEM_COMPLETE, FIRST_DAY_POEM_LINES } from '@/features/lessons/grades/class-01/level-01/FirstDayPoemClassroom'
import { class1SpokenSpelling } from '@/features/lessons/grades/class-01/level-01/first-day-voice-guide'

/**
 * Local matching for spoken answers to published lesson choices.
 * Only determines which visible option the child *said*; correctness is
 * ALWAYS checked by the existing backend attempt endpoint.
 * No AI call and no answer key is shipped to the browser.
 */
const WORD_NUMBERS = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten']

function normalizeSpokenWords(value: string): string {
  return String(value || '')
    .normalize('NFKD').replace(/[\u0300-\u036f]/g, '')
    .toLowerCase().replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ').trim()
}

/** Returns a choice label only when the transcript identifies exactly one option. */
function matchSpokenChoice(transcript: string, choices: readonly string[]): string | null {
  const spoken = normalizeSpokenWords(transcript)
  if (!spoken || !choices.length) return null
  const cleaned = choices.map(normalizeSpokenWords)
  const hits = new Set<number>()
  // If multiple answer labels occur, do not guess and accidentally score one.
  cleaned.forEach((answer, index) => {
    if (answer && (` ${spoken} `).includes(` ${answer} `)) hits.add(index)
  })
  if (hits.size === 1) return choices[[...hits][0]]
  if (hits.size > 1) return null

  // "number two", "option 2", "second one" work for visual/MCQ choices.
  const ordinal = ['first', 'second', 'third', 'fourth', 'fifth', 'sixth']
  const positionHits = new Set<number>()
  for (let index = 0; index < Math.min(choices.length, 6); index++) {
    const number = index + 1
    const word = WORD_NUMBERS[number]
    if (new RegExp(`\\b(?:option|number|choice|picture) (?:${number}|${word})\\b`).test(spoken) ||
        new RegExp(`\\b${ordinal[index]} (?:one|option|picture)?\\b`).test(spoken)) {
      positionHits.add(index)
    }
  }
  if (positionHits.size === 1) return choices[[...positionHits][0]]
  if (positionHits.size > 1) return null
  const bareNumber = WORD_NUMBERS.indexOf(spoken)
  if (bareNumber >= 1 && bareNumber <= choices.length) return choices[bareNumber - 1]
  if (/^[1-6]$/.test(spoken) && Number(spoken) <= choices.length) return choices[Number(spoken) - 1]
  return null
}

function matchSpokenYesNo(transcript: string): boolean | null {
  const spoken = normalizeSpokenWords(transcript)
  if (!spoken) return null
  if (/\b(no|nope|nah|dont|don t|do not|not really|i dislike)\b/.test(spoken)) return false
  if (/\b(yes|yeah|yep|sure|i do|i like|i love)\b/.test(spoken)) return true
  return null
}

function isReplayCommand(text: string): boolean {
  return /^(repeat|repeat please|say again|again please|once more|please repeat|can you repeat)$/.test(normalizeSpokenWords(text))
}

/** Commands are exact phrases so ordinary lesson answers are never intercepted. */
function isExitLessonCommand(text: string): boolean {
  return /^(stop lesson|exit lesson|end lesson|go home|finish lesson)$/.test(normalizeSpokenWords(text))
}

export interface LessonExperienceProps {
  activities: ActivityItem[]
  levelTitle?: string
  syllabusName?: string
  levelNumber?: number
  avatarType?: 'BOY' | 'GIRL'
  studentName?: string
  introVideoKey?: string
  class1IntroVideoUrl?: string
  chapterIntroduction?: string
  localDraftAcceptance?: boolean
  experienceId?: string
  backgroundSrc?: string
  completionMessage?: string
  class2Homework?: string[]
  homeworkMessage?: string
  onLessonComplete?: (xpEarned: number) => void
  completedActivityIds?: string[]
}

type ConversationPhase = 'entering' | 'julie_preparing' | 'julie_speaking' | 'waiting_for_student' | 'student_recording' | 'transcribing' | 'student_submitted' | 'julie_thinking' | 'julie_text_ready' | 'julie_audio_pending' | 'retry_required' | 'hinting' | 'transitioning' | 'activity_complete' | 'lesson_complete' | 'recoverable_error'
type ExperienceState = ConversationPhase
type Evidence = { skill: string; utterance: string; support: 'INDEPENDENT' | 'SUPPORTED' }
type TeacherTurn = {
  id: string
  text: string
  emotion?: JulieVisualState
  intent?: 'ask' | 'react' | 'correct' | 'hint' | 'model' | 'answer' | 'celebrate' | 'transition'
  requiresStudentResponse: boolean
  retryRequired?: boolean
  hintLevel?: number
  modelSentence?: string
  sentenceStarter?: string
  activityComplete?: boolean
  conversationComplete?: boolean
  xpAwarded?: number
  evidence?: unknown[]
  memoryUpdates?: unknown[]
  voicePriority?: VoicePriority
  staticAudioActivityId?: string
  voiceLanguage?: 'en-IN' | 'hi-IN' | 'mr-IN'
  teacherAudioSessionId?: string
  validatedSupport?: boolean
  telemetryTurnId?: string
}
type StudentTurn = { id: string; text: string; source: 'microphone' | 'typed' | 'choice'; transcriptConfidence?: number; durationMs?: number; status: 'captured' | 'transcribing' | 'evaluating' | 'accepted' | 'retry' }
type HistoryTurn = { id: string; role: 'teacher' | 'student'; text: string }

import { ImmersiveLessonStage } from '@/components/student/lesson/immersive-lesson-stage'

export function LessonExperience({ activities, levelTitle = 'Favourite Fair', syllabusName = 'My Favourite Things', levelNumber = 1, avatarType = 'BOY', studentName = 'Explorer', onLessonComplete, completedActivityIds = [], introVideoKey, class1IntroVideoUrl, chapterIntroduction, localDraftAcceptance = false, experienceId, backgroundSrc, completionMessage, homeworkMessage, class2Homework }: LessonExperienceProps) {
  const router = useRouter()
  const skippedPictureActivityCount = activities.filter((item) => typeof item.content?.pilotUnavailableMessage === 'string').length
  const playableActivities = activities.filter((item) => typeof item.content?.pilotUnavailableMessage !== 'string')
  const draftRehearsalFinished = localDraftAcceptance && playableActivities.length > 0 &&
    playableActivities.every(item => completedActivityIds.includes(item.id))
  const [index, setIndex] = useState(() => firstUnfinishedActivity(
    playableActivities.map((item) => item.id),
    new Set(completedActivityIds),
  ))
  const [experience, setExperience] = useState<ExperienceState>(() => draftRehearsalFinished ? 'lesson_complete' : 'entering')
  const [selected, setSelected] = useState('')
  const [transcript, setTranscript] = useState('')
  const [teacherText, setTeacherText] = useState('')
  const [feedback, setFeedback] = useState('')
  const [modelSentence, setModelSentence] = useState('')
  const [expectedPhrase, setExpectedPhrase] = useState('')
  const [activityComplete, setActivityComplete] = useState(false)
  const [conversationTurn, setConversationTurn] = useState(0)
  const [evidence, setEvidence] = useState<Evidence[]>([])
  const [xp, setXp] = useState(0)
  const [seconds, setSeconds] = useState(0)
  const [pose, setPose] = useState<JulieVisualState>('greeting')
  const [teacherTurn, setTeacherTurn] = useState<TeacherTurn | null>(null)
  const [studentTurn, setStudentTurn] = useState<StudentTurn | null>(null)
  const [history, setHistory] = useState<HistoryTurn[]>([])
  const [retryAttempt, setRetryAttempt] = useState(0)
  const [spokenWarmupAnswer, setSpokenWarmupAnswer] = useState<{ id: number; likesIt: boolean } | null>(null)
  const [audioBlocked, setAudioBlocked] = useState(false)
  const [introState, setIntroState] = useState<'checking' | 'playing' | 'done'>(introVideoKey ? 'checking' : 'done')
  const [introAvailable, setIntroAvailable] = useState(false)
  const [introReplayRequest, setIntroReplayRequest] = useState(0)
  const [homeworkSaved, setHomeworkSaved] = useState(false)
  // One memory-only login owner; timestamps never go to a provider, API or persistent store.
  useEffect(() => {
    if ((experienceId === 'g01-l01' || experienceId === 'g02-l01') || process.env.NEXT_PUBLIC_TALKORA_UNIVERSAL_VOICE_ENABLED === 'true') setTelemetrySession(() => getStoredToken())
  }, [experienceId])
  useEffect(() => {
    // The Class 1 final homework is mandatory: never route before its
    // server-persisted spoken submission, or before Julie's closing voice.
    if (experienceId !== 'g01-l01' || !homeworkSaved || experience !== 'lesson_complete') return
    const timer = window.setTimeout(() => router.replace('/student/continue'), 700)
    return () => window.clearTimeout(timer)
  }, [experienceId, homeworkSaved, experience, router])

  const [poemRecitalChunk, setPoemRecitalChunk] = useState(0)
  const poemRecitalParts = useRef<string[]>([])

  const activity = playableActivities[index]
  const julie = useMissJulieVoice()
  const recorder = useRef<MediaRecorder | null>(null)
  const realtimeStt = useRef<RealtimeStt | null>(null)
  const stream = useRef<MediaStream | null>(null)
  const sessionId = useRef<string | null>(null)
  const interval = useRef<number | null>(null)
  const stopVoiceWatcher = useRef<(() => void) | null>(null)
  const startingMic = useRef(false)
  const micSetupAbort = useRef<AbortController|null>(null)
  const micLossCleanup = useRef<(()=>void)|null>(null)
  const ignoreRecordingResult = useRef(false)
  const recordingTimeout = useRef<number | null>(null)
  const recordingStartedAt = useRef<number | null>(null)
  const noSpeechMisses = useRef(0)
  const activeRecordingSessionId = useRef<string | null>(null)
  const teacherSequence = useRef(0)
  const spokenTurnIds = useRef(new Set<string>())
  const speakingTurnIds = useRef(new Set<string>())
  const pendingTeacherAck = useRef<string | null>(null)
  const interruptedTurn = useRef<{ id: string; token: string | null } | null>(null)
  const acousticTriggerAt = useRef<number | null>(null)
  const playbackGeneration = useRef(0)
  const lastSpokenTurnIdRef = useRef<string | null>(null)
  const currentTeacherTurnRef = useRef<TeacherTurn | null>(null)
  const finishIntro = useCallback(() => setIntroState('done'), [])
  const markIntroAvailable = useCallback(() => setIntroAvailable(true), [])

  const world = resolveWorldForLevel(levelNumber, levelTitle)
  const warmupPrompts = useMemo(() => getWarmupPrompts(activity), [activity])
  const isWarmup = isWarmupActivity(activity)
  const firstRepeatLine = activity?.type === 'REPEAT_SENTENCE' && Array.isArray(activity.content?.dialogueTurns)
    ? (activity.content.dialogueTurns[0] as { text?: string } | undefined)?.text
    : undefined
  const draftTeachingLine = experienceId === 'g02-l01' && localDraftAcceptance
    ? [index === 0 ? chapterIntroduction : undefined, activity?.content?.teachingIntroduction,
      activity?.content?.listeningInput, activity?.prompt].filter(value => typeof value === 'string' && value.trim()).join(' ')
    : undefined
  const reviewedClass2Line = experienceId === 'g02-l01' && !localDraftAcceptance &&
    activity?.metadata?.narrationReviewStatus === 'approved' &&
    typeof activity.metadata.reviewedNarrationText === 'string'
      ? activity.metadata.reviewedNarrationText : undefined
  const initialLine = reviewedClass2Line || personalizeLessonText(
    draftTeachingLine || (isWarmup && warmupPrompts[0]
      ? warmupQuestion(warmupPrompts[0].label)
      : experienceId === 'g02-l01' && index === 0 && chapterIntroduction
        ? `${chapterIntroduction} ${resolveActivityTeacherLine(activity, studentName)}`
        : resolveActivityTeacherLine(activity, studentName)),
    studentName,
  )
  const dialogue = personalizeLessonText(teacherText || initialLine, studentName)
  const isQuiz = ['MCQ', 'PICTURE_CHOICE', 'VISUAL_CHOICE', 'WORD_RECOGNITION', 'LISTENING', 'MATCHING', 'SPELLING'].includes(String(activity?.type)) && activity?.stage !== 'REWARD'
  const voiceChoiceMode = isQuiz || isWarmup
  const isSpelling = String(activity?.type).toUpperCase() === 'SPELLING'
  const isModelDialogue = String(activity?.type).toUpperCase() === 'LISTEN_MODEL' ||
    String(activity?.metadata?.digitalType).toUpperCase() === 'MODEL_CONVERSATION'
  const isVoicePractice = [
    'REPEAT_SENTENCE', 'LISTEN_AND_REPEAT', 'SPEAK_PROMPT',
    'SENTENCE_BUILDER', 'SPEAKING', 'OPEN_CONVERSATION',
    'FOLLOW_UP_CONVERSATION', 'FINAL_CONVERSATION', 'CONVERSATION',
  ].includes(String(activity?.type).toUpperCase())
  const localRealVoice = localDraftAcceptance &&
    (experienceId === 'g03-l01' || experienceId === 'g03-l02' ||
      experienceId === 'g02-l01' && process.env.NEXT_PUBLIC_CLASS2_LOCAL_REAL_VOICE === 'true')
  const hasMic = (!localDraftAcceptance || localRealVoice) && !voiceChoiceMode && !isModelDialogue && activity?.stage !== 'REWARD' &&
    activity?.metadata?.micDisabled !== true && Boolean(
      isVoicePractice || activity?.voiceEnabled || activity?.allowMic || activity?.metadata?.micMode ||
      ['SPEAK', 'INTERACT', 'FOLLOW_UP', 'REASONS', 'FINAL_TALK', 'FINAL_CHALLENGE', 'PRACTICE_ZONE'].includes(String(activity?.stage)),
    )
  const wantsMic = hasMic || voiceChoiceMode
  const isConversation = Boolean(activity && isOpenLessonConversation(activity))
  // A picture or MCQ prompt must be spoken too: young readers cannot rely on text.
  const audioEnabled = (!localDraftAcceptance || localRealVoice) && (experienceId === 'g02-l01' || experienceId === 'g03-l01' || experienceId === 'g03-l02' ||
    activity?.metadata?.voiceDisabled !== true && (voiceChoiceMode || shouldUseLessonVoice(activity || {})))
  function hasEndedGrade3TeacherTurn() {
    const currentTurn = currentTeacherTurnRef.current
    return Boolean(currentTurn && (
      spokenTurnIds.current.has(currentTurn.id) ||
      interruptedTurn.current?.id === currentTurn.id &&
        interruptedTurn.current.token === getStoredToken()
    ))
  }
  function isGrade3MicReady() {
    return isGrade3MicrophoneReady({
      phase: experience,
      teacherTurnEnded: hasEndedGrade3TeacherTurn(),
      isJulieSpeaking: julie.isSpeaking,
      julieLoading: julie.state === 'loading',
      audioBlocked,
      audioEnabled,
    })
  }
  const isGrade3Experience = experienceId === 'g03-l01' || experienceId === 'g03-l02'
  const grade3TeacherReady = isGrade3Experience && isGrade3MicReady()

  useEffect(() => {
    if (introState !== 'done' || draftRehearsalFinished) return
    // Class 2 must finish its authored narration before the existing shared
    // voice loop starts recording; never open the microphone during preparation.
    const reveal = window.setTimeout(() => setExperience(experienceId === 'g02-l01' ? 'transitioning' : 'waiting_for_student'), 300)
    return () => window.clearTimeout(reveal)
  }, [introState, draftRehearsalFinished, experienceId])

  useEffect(() => {
    if (introState !== 'done' || !activity || experience === 'entering' || draftRehearsalFinished) return
    playbackGeneration.current += 1
    julie.stop()
    setSelected('')
    setTranscript('')
    setTeacherText('')
    setFeedback('')
    setModelSentence('')
    setExpectedPhrase(personalizeLessonText(firstRepeatLine || activity.target || '', studentName))
    setActivityComplete(false)
    setConversationTurn(0)
    setStudentTurn(null)
    setRetryAttempt(0)
    noSpeechMisses.current = 0
    setSpokenWarmupAnswer(null)
    setAudioBlocked(false)
    setPoemRecitalChunk(0)
    poemRecitalParts.current = []
    spokenTurnIds.current.clear()
    speakingTurnIds.current.clear()
    pendingTeacherAck.current = null
    interruptedTurn.current = null
    acousticTriggerAt.current = null
    setPose(index === 0 ? 'greeting' : 'teaching')
    setExperience('julie_preparing')
    let stopped = false
    const timer = window.setTimeout(() => {
      void (async () => {
        try {
          if (/^class1-l01-v(?:3|4)-/.test(activity.activityKey || '') || experienceId === 'g02-l01' && !localDraftAcceptance) {
            // A previous Qwen final reply may be pending after a browser reload
            // or failed Azure playback. Restore that exact turn before asking
            // a new question so students don't get trapped by completed state.
            const pending = await voiceService.pendingTeacherAudio(activity.id)
            if (stopped) return
            if (pending.pending && pending.sessionId && pending.text) {
              pendingTeacherAck.current = pending.sessionId
              const recovered: TeacherTurn = {
                id: `teacher-${activity.id}-recover-${pending.sessionId}`,
                text: pending.text, requiresStudentResponse: false,
                activityComplete: true, emotion: 'encouraging',
                voicePriority: 'CONVERSATION', voiceLanguage: pending.language,
                teacherAudioSessionId: pending.sessionId,
              }
              const spoken = await commitTeacherTurn(recovered, 'julie_text_ready')
              if (spoken && !stopped) await acknowledgeFirstDayTeacherAudio()
              return
            }
          }
          if (stopped) return
          await commitTeacherTurn({
            id: `teacher-${activity?.id || index}-intro`,
            text: initialLine,
            emotion: index === 0 ? 'greeting' : 'teaching',
            intent: 'ask',
            requiresStudentResponse: wantsMic || localDraftAcceptance,
            retryRequired: false,
            hintLevel: 0,
            activityComplete: false,
            staticAudioActivityId: activity.id,
            voicePriority: 'LESSON',
          }, wantsMic || localDraftAcceptance ? 'waiting_for_student' : 'transitioning')
        } catch (error) {
          if (stopped) return
          setFeedback(error instanceof Error ? error.message : 'Miss Julie could not restore that turn.')
          setExperience('recoverable_error')
        }
      })()
    }, 350)
    return () => { stopped = true; window.clearTimeout(timer) }
    // Activity identity is the reset boundary.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activity?.id, index, experience === 'entering', introState])

  const replayIntro = useCallback(async () => {
    if (!introVideoKey) return
    playbackGeneration.current += 1
    julie.stop()
    resetRecorder()
    setExperience('entering')
    setIntroState('playing')
    setIntroReplayRequest((value) => value + 1)
    await cancelActiveVoiceSession()
  // A user initiated replay ends any active audio turn before opening the video.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [introVideoKey, julie.stop])

  useEffect(() => () => resetRecorder(), [])

  useEffect(() => {
    if (julie.state === 'speaking') setExperience('julie_speaking')
    if (julie.state === 'loading') setExperience('julie_audio_pending')
  }, [julie.state])

  function normalizeTeacherTurnFromAi(result: VoiceAIResponse | undefined, fallbackText: string, baseTurn?: Partial<TeacherTurn>): TeacherTurn {
    const normalizedText = [result?.message, result?.followUpQuestion].filter(Boolean).join(' ') || fallbackText || 'Thanks for sharing that.'
    const retryRequired = Boolean(result?.shouldRetry || result?.conversation?.retryState?.waiting)
    const activityComplete = Boolean(result?.activityComplete || result?.conversation?.complete)
    const conversationComplete = Boolean(result?.conversation?.complete)
    const hintLevel = Math.max(0, Number(result?.hintLevel ?? result?.conversation?.retryState?.hintLevel ?? 0))

    return {
      id: baseTurn?.id || `teacher-${activity?.id || index}-${++teacherSequence.current}`,
      text: normalizedText,
      emotion: baseTurn?.emotion || (retryRequired ? 'gentle-correction' : activityComplete ? 'celebrating' : result?.emotion === 'thinking' ? 'thinking' : result?.emotion === 'curious' ? 'curious' : 'encouraging'),
      intent: baseTurn?.intent || (retryRequired ? 'correct' : activityComplete ? 'celebrate' : result?.followUpQuestion ? 'ask' : 'react'),
      requiresStudentResponse: !activityComplete && !conversationComplete,
      retryRequired,
      hintLevel,
      modelSentence: result?.modelSentence || result?.correction?.corrected || baseTurn?.modelSentence,
      sentenceStarter: baseTurn?.sentenceStarter,
      activityComplete,
      conversationComplete,
      xpAwarded: result?.conversation?.complete ? 0 : baseTurn?.xpAwarded,
      evidence: result?.conversation?.skillEvidence ?? baseTurn?.evidence,
      memoryUpdates: result?.conversation ? [] : baseTurn?.memoryUpdates,
      staticAudioActivityId: experienceId === 'g01-l01' || experienceId === 'g02-l01' ? activity?.id : baseTurn?.staticAudioActivityId,
      voiceLanguage: baseTurn?.voiceLanguage,
      teacherAudioSessionId: baseTurn?.teacherAudioSessionId,
      validatedSupport: baseTurn?.validatedSupport === true,
      // This function builds a submitted student's response, never fixed narration.
      voicePriority: result ? 'CONVERSATION' : 'FEEDBACK',
    }
  }

  async function commitTeacherTurn(input: TeacherTurn, afterState?: ExperienceState, telemetryTurnId?: string): Promise<boolean> {
    const turn = { ...input, text: experienceId === 'g02-l01' && input.voicePriority === 'LESSON' ? input.text : personalizeLessonText(input.text, studentName), id: input.id || `teacher-${activity?.id || index}-${++teacherSequence.current}`, telemetryTurnId }
    setTeacherTurn(turn)
    setTeacherText(turn.text)
    currentTeacherTurnRef.current = turn
    setHistory((current) => [...current, { id: turn.id, role: 'teacher', text: turn.text } satisfies HistoryTurn].slice(-8))
    return speakTeacherTurn(turn, afterState, telemetryTurnId)
  }

  async function speakTeacherTurn(turn: TeacherTurn, afterState?: ExperienceState, telemetryTurnId?: string): Promise<boolean> {
    if (!turn.text.trim()) return false
    const generation = playbackGeneration.current
    const class1 = experienceId === 'g01-l01'
    if (spokenTurnIds.current.has(turn.id) || speakingTurnIds.current.has(turn.id)) {
      // In-flight or already spoken teacher audio cannot be treated as a
      // second completion event. This guards duplicate React effects.
      if (experienceId === 'g01-l01') return false
      if (experienceId === 'g02-l01' && audioEnabled) return false
      setExperience(afterState || (turn.retryRequired ? 'retry_required' : turn.activityComplete || turn.conversationComplete ? 'activity_complete' : 'waiting_for_student'))
      return true
    }
    speakingTurnIds.current.add(turn.id)
    lastSpokenTurnIdRef.current = turn.id
    try {
      if (!audioEnabled && experienceId === 'g01-l01') {
        setAudioBlocked(true)
        setFeedback('Teacher audio is required for this voice-first lesson. Please enable sound.')
        setExperience('recoverable_error')
        return false
      }
      if (!audioEnabled && experienceId === 'g02-l01' && !localDraftAcceptance) {
        setAudioBlocked(true)
        setFeedback('Teacher audio is required for this voice-first lesson. Please enable sound.')
        setExperience('recoverable_error')
        return false
      }
      if (audioEnabled) {
        setExperience('julie_audio_pending')
        // One unique playback ID per teacher turn. The promise resolves
        // "spoken" only from HTMLAudioElement.onended in voice-service.
        if (telemetryTurnId) lessonTurnTelemetry.markFor(telemetryTurnId, 'audioRequestStart')
        const playback = await julie.speak(turn.text, `${turn.id}:${++teacherSequence.current}`, turn.voicePriority || 'LESSON', turn.staticAudioActivityId, turn.voiceLanguage, turn.teacherAudioSessionId,
          (state) => { if (telemetryTurnId && state === 'speaking' && generation === playbackGeneration.current) lessonTurnTelemetry.markFor(telemetryTurnId, 'audioPlaying') }, telemetryTurnId,
          localDraftAcceptance && (experienceId === 'g03-l01' || experienceId === 'g03-l02') ? experienceId : undefined)
        if (telemetryTurnId && playback === 'spoken') lessonTurnTelemetry.markFor(telemetryTurnId, 'audioEnded')
        if (generation !== playbackGeneration.current) return false
        if (playback !== 'spoken') {
          setAudioBlocked(true)
          setFeedback(playback === 'autoplay-blocked'
            ? 'Sound permission is needed. Please enable sound once.'
            : 'Miss Julie could not play her voice. Please check the sound service.')
          setExperience('recoverable_error')
          return false
        }
      }
      if (generation !== playbackGeneration.current) return false
      spokenTurnIds.current.add(turn.id)
      setAudioBlocked(false)
      setExperience(afterState || (turn.retryRequired ? 'retry_required' : turn.activityComplete || turn.conversationComplete ? 'activity_complete' : turn.requiresStudentResponse ? 'waiting_for_student' : 'transitioning'))
      return true
    } finally {
      speakingTurnIds.current.delete(turn.id)
    }
  }

  async function acknowledgeFirstDayTeacherAudio(): Promise<boolean> {
    const pendingId = pendingTeacherAck.current
    if (!pendingId) return true
    try {
      await voiceService.acknowledgeTeacherAudio(pendingId)
      pendingTeacherAck.current = null
      setActivityComplete(true)
      setExperience('activity_complete')
      return true
    } catch (error) {
      setFeedback(error instanceof Error ? error.message : 'Could not save the heard teacher response. Please replay.')
      setExperience('recoverable_error')
      return false
    }
  }

  async function replayCurrentTeacherTurn() {
    if (!audioEnabled) return
    if (julie.isSpeaking || julie.state === 'loading') return
    const lastTurn = currentTeacherTurnRef.current
    if (!lastTurn) return
    const generation = playbackGeneration.current
    if (isGrade3Experience) spokenTurnIds.current.delete(lastTurn.id)
    setExperience('julie_audio_pending')
    const result = await julie.replay(localDraftAcceptance && (experienceId === 'g03-l01' || experienceId === 'g03-l02') ? experienceId : undefined)
    if (generation !== playbackGeneration.current) return
    if (result !== 'spoken') {
      setAudioBlocked(true)
      setFeedback('Miss Julie could not play her voice. Ask your teacher to check audio.')
      setExperience('recoverable_error')
      return
    }
    if (pendingTeacherAck.current) {
      await acknowledgeFirstDayTeacherAudio()
      return
    }
    // Successful replay restores the microphone gate as well as the visible state.
    setAudioBlocked(false)
    spokenTurnIds.current.add(lastTurn.id)
    // Replaying an explanation cannot itself earn a new answer or bypass retry.
    setExperience(lastTurn.activityComplete || lastTurn.conversationComplete
      ? 'activity_complete' : lastTurn.retryRequired ? 'retry_required' : 'waiting_for_student')
  }

  async function enableAudioAndContinue() {
    // Called by a real tap: browser autoplay policy requires user activation.
    const unlocked = await voiceService.unlockPlayback()
    if (!unlocked) {
      setFeedback('Sound is blocked. Allow sound for this website and tap again.')
      return
    }
    setFeedback('')
    const playback = await julie.replay(localDraftAcceptance && (experienceId === 'g03-l01' || experienceId === 'g03-l02') ? experienceId : undefined)
    if (playback !== 'spoken') {
      setAudioBlocked(playback === 'autoplay-blocked')
      setFeedback('Sound is still blocked. Check your browser sound permissions.')
      return
    }
    setAudioBlocked(false)
    if (pendingTeacherAck.current) {
      await acknowledgeFirstDayTeacherAudio()
      return
    }
    const pending = currentTeacherTurnRef.current
    if (pending) spokenTurnIds.current.add(pending.id)
    if (pending?.activityComplete || pending?.conversationComplete) {
      setExperience('activity_complete')
    } else if (pending?.retryRequired) {
      setExperience('retry_required')
    } else {
      setExperience('waiting_for_student')
    }
  }

  function resetRecorder(preserveRealtime = false) {
    micSetupAbort.current?.abort(); micSetupAbort.current=null
    micLossCleanup.current?.(); micLossCleanup.current=null
    if (!preserveRealtime) { realtimeStt.current?.cancel(); realtimeStt.current = null }
    stopVoiceWatcher.current?.()
    stopVoiceWatcher.current = null
    startingMic.current = false
    if (interval.current !== null) {
      window.clearInterval(interval.current)
      interval.current = null
    }

    if (recordingTimeout.current !== null) {
      window.clearTimeout(recordingTimeout.current)
      recordingTimeout.current = null
    }

    if (recorder.current?.state === 'recording') {
      ignoreRecordingResult.current = true
      recorder.current.stop()
    }
    stream.current?.getTracks().forEach((track) => track.stop())
    stream.current = null
    recorder.current = null
    recordingStartedAt.current = null
    setSeconds(0)
  }

  async function cancelActiveVoiceSession() {
    realtimeStt.current?.cancel()
    realtimeStt.current = null
    const id = activeRecordingSessionId.current || sessionId.current
    activeRecordingSessionId.current = null
    sessionId.current = null
    if (activity?.activityKey === 'class1-l01-v4-poem-full') {
      poemRecitalParts.current = []
      setPoemRecitalChunk(0)
    }

    if (!id) return

    try {
      await voiceService.cancelSession(id)
    } catch {
      // Best-effort cleanup only. The original microphone/STT error is more useful.
    }
  }

  const stopMic = () => {
    if (recordingTimeout.current !== null) {
      window.clearTimeout(recordingTimeout.current)
      recordingTimeout.current = null
    }

    if (recorder.current?.state === 'recording') {
      recorder.current.stop()
    }
  }

  async function startMic() {
    if (pendingTeacherAck.current) {
      setAudioBlocked(true)
      setFeedback('Listen to Miss Julie finish this scene before answering again.')
      setExperience('recoverable_error')
      return
    }
    if (!activity || julie.isSpeaking || julie.state === 'loading' || audioBlocked) return
    if (isGrade3Experience && !isGrade3MicReady()) return
    if (experience === 'julie_audio_pending' || experience === 'julie_speaking' || experience === 'julie_thinking' || experience === 'activity_complete') return
    if (startingMic.current || recorder.current?.state === 'recording') return
    startingMic.current = true
    const setup = new AbortController()
    micSetupAbort.current=setup
    ignoreRecordingResult.current = false

    // Only microphone opening after the previous turn ended is allowed.
    // Do not cancel a teacher mid-sentence to begin recording.
    setExperience('student_recording')
    setPose('listening')
    setTranscript('')
    // A new Class 1 take must not display the *previous* child's answer
    // beside a fresh listening or no-speech state.
    if (experienceId === 'g01-l01') setStudentTurn(null)
    setFeedback('')
    setSeconds(0)

    try {
      if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) {
        throw new Error('Voice is not available in this browser.')
      }

      // Request permissions and create the server session in parallel. Whichever
      // finishes first is tracked so failures always release both resources.
      let cancelled = false
      const micPromise = requestKGMicrophone(setup.signal).then((mediaStream) => {
        if (cancelled || setup.signal.aborted) {
          mediaStream.getTracks().forEach(track => track.stop())
          throw new Error('Microphone setup was cancelled')
        }
        stream.current = mediaStream
        return mediaStream
      })
      const grade3StaffPreview = Boolean(localDraftAcceptance && (experienceId === 'g03-l01' || experienceId === 'g03-l02'))
      const poemFinale=activity.activityKey==='class1-l01-v4-poem-full'
      const existingPoemSessionId=poemFinale&&poemRecitalParts.current.length>0?sessionId.current:null
      const sessionPromise: Promise<VoiceSessionData | null> = voiceChoiceMode || grade3StaffPreview ? Promise.resolve(null) : (
        existingPoemSessionId
          ? Promise.resolve<VoiceSessionData>({_id:existingPoemSessionId})
          : voiceService.startSession({
              lessonId: activity.lessonId,
              activityId: activity.id,
              expectedPhrase: isConversation ? undefined : (expectedPhrase || activity.target || undefined),
            }, process.env.NEXT_PUBLIC_TALKORA_UNIVERSAL_VOICE_ENABLED === 'true')
      ).then(session => {
        if (cancelled || setup.signal.aborted) {
          void voiceService.cancelSession(session._id).catch(() => undefined)
          throw new Error('Voice setup was cancelled')
        }
        sessionId.current = session._id
        activeRecordingSessionId.current = session._id
        return session
      })
      let mediaStream: MediaStream
      let universalLevel: string | undefined
      try {
        const [acquired, session] = await Promise.all([micPromise, sessionPromise])
        if(setup.signal.aborted)throw new DOMException('Cancelled','AbortError')
        mediaStream = acquired
        const transport = session?.metadata?.voiceTransport
        if (process.env.NEXT_PUBLIC_TALKORA_UNIVERSAL_VOICE_ENABLED === 'true' && transport?.version === 1 && transport.realtime === true && /^g(?:0[0-9]|10)-l(?:0[1-9]|10)$/.test(transport.level)) universalLevel = transport.level
      } catch (error) {
        cancelled = true
        throw error
      }

      const preferredTypes = [
        'audio/webm;codecs=opus',
        'audio/webm',
        'audio/ogg;codecs=opus',
        'audio/mp4',
      ]

      const mimeType =
        preferredTypes.find((type) => MediaRecorder.isTypeSupported(type)) || ''

      const timingLevel = universalLevel || experienceId
      const supervisedTimingId = (Boolean(universalLevel) || experienceId === 'g01-l01' || experienceId === 'g02-l01') && !voiceChoiceMode && activeRecordingSessionId.current &&
        isTelemetryRequested(window.location.search) ? globalThis.crypto?.randomUUID?.() : undefined
      const chunks: Blob[] = []
      const activeRecorder = new MediaRecorder(
        mediaStream,
        mimeType ? { mimeType } : undefined,
      )

      activeRecorder.ondataavailable = (event) => {
        if (event.data.size > 0) chunks.push(event.data)
      }

      activeRecorder.onerror = () => {
        setFeedback('The microphone recorder stopped unexpectedly. Please try again.')
        setExperience('recoverable_error')
        setPose('encouraging')
        void cancelActiveVoiceSession()
        resetRecorder()
      }

      activeRecorder.onstop = async () => {
        if (ignoreRecordingResult.current) {
          // A touch answer superseded the recording. Cancel only the old
          // session, never a new one that might already be starting.
          const discardedSession = activeRecordingSessionId.current || sessionId.current
          ignoreRecordingResult.current = false
          resetRecorder()
          activeRecordingSessionId.current = null
          sessionId.current = null
          if (discardedSession) void voiceService.cancelSession(discardedSession).catch(() => undefined)
          return
        }
        const startedAt = recordingStartedAt.current
        const stoppedAt = performance.now()
        const measuredDurationMs =
          startedAt === null
            ? undefined
            : Math.round(stoppedAt - startedAt)

        // Capture the session before any cleanup changes refs.
        const currentSessionId =
          activeRecordingSessionId.current || sessionId.current

        // A fresh anonymous browser-only ID, never a Mongo voice-session ID or PIN.
        // Record only actual Class 1 speech turns during a supervised ?latency=1 pilot.
        const telemetryTurnId = currentSessionId ? supervisedTimingId : undefined
        if (telemetryTurnId) {
          lessonTurnTelemetry.mark('recorderStop', timingLevel || '', stoppedAt)
          lessonTurnTelemetry.bind(telemetryTurnId)
          lessonTurnTelemetry.markFor(telemetryTurnId, 'requestStart')
        }

        const live = realtimeStt.current
        const liveToken = getStoredToken()
        const liveResult = live ? boundedVoiceFinal(live) : undefined
        resetRecorder(Boolean(live))

        if (!currentSessionId && !voiceChoiceMode && !grade3StaffPreview) {
          setFeedback('The voice session ended unexpectedly. Please try again.')
          setExperience('recoverable_error')
          setPose('encouraging')
          return
        }

        try {
          const blob = new Blob(chunks, {
            type: activeRecorder.mimeType || mimeType || 'audio/webm',
          })

          if (!blob.size) {
            throw new Error('I could not hear enough. Please try again.')
          }

          if (
            measuredDurationMs !== undefined &&
            measuredDurationMs < 250
          ) {
            throw new Error('Please speak for a little longer and try again.')
          }

          // Backend accepts 250..10,000 ms. Clamp timer drift at the upper edge
          // so a nominal 10 s recording never becomes 10,012 ms and gets a 400.
          const durationMs =
            measuredDurationMs === undefined
              ? undefined
              : Math.min(10_000, measuredDurationMs)

          if (process.env.NODE_ENV !== 'production') {
            console.info('[STT CLIENT] upload', {
              bytes: blob.size,
              mimeType: blob.type,
              durationMs,
            })
          }

          setExperience('transcribing')

          // Only Class 1 uses Sarvam's existing detected-language metadata.
          // Other grades keep their original transcript-only contract. This
          // does NOT make a second STT request or classify language by script.
          const streamed = liveResult ? await liveResult : null
          if (live && (realtimeStt.current !== live || getStoredToken() !== liveToken)) return
          if (live) realtimeStt.current = null
          const finaleSectionIndex=activity.activityKey==='class1-l01-v4-poem-full'?poemRecitalChunk:undefined
          const voiceResult = streamed ?? (grade3StaffPreview
            ? await voiceService.transcribeStaffPreviewAudio(blob, durationMs, experienceId as 'g03-l01' | 'g03-l02')
            : universalLevel || experienceId === 'g01-l01' || experienceId === 'g02-l01'
            ? await voiceService.transcribeAudioDetailed(blob, durationMs, 'en-IN', 'fast',
              (universalLevel || experienceId === 'g01-l01' || experienceId === 'g02-l01') ? currentSessionId || undefined : undefined,
              telemetryTurnId,finaleSectionIndex)
            : { transcript: await voiceService.transcribeAudio(blob, durationMs, 'en-IN'), languageCode: undefined })
          if (telemetryTurnId) lessonTurnTelemetry.markFor(telemetryTurnId, 'sttDone')

          let normalizedText = voiceResult.transcript.trim()
          if (normalizedText) noSpeechMisses.current = 0

          if (!normalizedText) {
            throw new Error('I could not hear that clearly. Try once more.')
          }

          if (grade3StaffPreview) {
            setTranscript(normalizedText)
            setStudentTurn({
              id: `grade3-staff-preview-student-${activity.id}-${Date.now()}`,
              text: normalizedText,
              source: 'microphone',
              status: 'accepted',
              durationMs,
            })
            setFeedback(`Thank you for speaking. I heard: ${normalizedText}`)
            setActivityComplete(true)
            setPose('celebrating')
            setExperience('activity_complete')
            await commitTeacherTurn({
              id: `grade3-staff-preview-${activity.id}-${Date.now()}`,
              text: `Thank you for speaking. I heard: ${normalizedText}. Well done for trying.`,
              emotion: 'encouraging',
              intent: 'celebrate',
              requiresStudentResponse: false,
              activityComplete: true,
              voicePriority: 'FEEDBACK',
            }, 'activity_complete')
            return
          }

          // Voice navigation works for every grade. End unused STT sessions
          // before returning to listening or leaving this lesson.
          if (isExitLessonCommand(normalizedText)) {
            await cancelActiveVoiceSession()
            router.replace('/student/home')
            return
          }
          if (isReplayCommand(normalizedText)) {
            await cancelActiveVoiceSession()
            setExperience('julie_audio_pending')
            // replayCurrentTeacherTurn restores the authoritative state,
            // including an unacknowledged final reply or a playback failure.
            await replayCurrentTeacherTurn()
            return
          }

          // Sarvam accepts short clips only. For the full ten-line poem,
          // collect five consecutive two-line recordings. A separate newline
          // preserves each clip boundary in the final authenticated transcript
          // so the backend can check each current section independently.
          // No intermediate clip can save progress or award XP.
          if (activity.activityKey === 'class1-l01-v4-poem-full') {
            if (poemRecitalChunk < 4) {
              poemRecitalParts.current.push(normalizedText)
              // Keep this one authenticated session open across all five
              // ordered STT sections; Node stores each section before advancing.
              const next = poemRecitalChunk + 1
              setPoemRecitalChunk(next)
              setTranscript(normalizedText)
              const nextLines = FIRST_DAY_POEM_LINES.slice(next*2,next*2+2).join('. ')
              const nextTurn: TeacherTurn = {
                id: `poem-next-${activity.id}-${next}-${Date.now()}`,
                text: `Thank you for trying! Now listen to the next two lines: ${nextLines}. Say one word from these lines, or try both lines.`,
                emotion: 'encouraging',
                intent: 'ask',
                requiresStudentResponse: true,
                retryRequired: false,
                hintLevel: 0,
                activityComplete: false,
                voicePriority: 'CONVERSATION',
                staticAudioActivityId: activity.id,
              }
              setTeacherText(nextTurn.text)
              await commitTeacherTurn(nextTurn, 'waiting_for_student')
              return
            }
            normalizedText = joinClass1PoemRecitalParts([...poemRecitalParts.current, normalizedText])
          }

          setTranscript(normalizedText)

          if (voiceChoiceMode) {
            if (isWarmup) {
              const decision = matchSpokenYesNo(normalizedText)
              if (decision === null) {
                setFeedback('Please say Yes or No, beta. You can also touch a button.')
                setExperience('waiting_for_student')
              } else {
                setSpokenWarmupAnswer({ id: Date.now(), likesIt: decision })
                setExperience('julie_thinking')
              }
              return
            }
            // Spelling is checked as a full word, not against a single letter tile.
            const choice = isSpelling
              ? (experienceId === 'g01-l01'
                  ? class1SpokenSpelling(normalizedText, activity.target || undefined)?.toUpperCase() || null
                  : normalizedText.replace(/[^a-z]/gi, '').toUpperCase())
              : matchSpokenChoice(normalizedText, activity.choices || [])
            if (!choice) {
              setFeedback(experienceId === 'g01-l01'
                ? 'Please say one word aloud. Miss Julie is listening.'
                : 'Say one answer clearly, or touch its picture.')
              setExperience('waiting_for_student')
              return
            }
            await choose(choice)
            return
          }

          const capturedTurn: StudentTurn = {
            id: `student-${activity.id}-${Date.now()}`,
            text: normalizedText,
            source: 'microphone',
            status: 'captured',
            durationMs,
          }

          setStudentTurn(capturedTurn)
          setHistory((current) => [
            ...current,
            {
              id: capturedTurn.id,
              role: 'student',
              text: normalizedText,
            } satisfies HistoryTurn,
          ].slice(-8))

          setExperience('student_submitted')

          // submitTranscript completes the server-side VoiceSession. Do not clear
          // its id until this call has finished.
          // Choice-mode activities return above. Speaking activities must have
          // an active server session before submitting a transcript.
          if (!currentSessionId) {
            setFeedback('The voice session ended unexpectedly. Please try again.')
            setExperience('recoverable_error')
            setPose('encouraging')
            return
          }
          const submitted=await submit(normalizedText, currentSessionId, 'MIC', universalLevel ? undefined : voiceResult.languageCode, telemetryTurnId)
          if (submitted) {
            activeRecordingSessionId.current = null
            sessionId.current = null
            if (activity.activityKey==='class1-l01-v4-poem-full') {
              poemRecitalParts.current = []
              setPoemRecitalChunk(0)
            }
          } else {
            await cancelActiveVoiceSession()
          }
        } catch (error) {
          // Do not spend another Sarvam/Qwen/Azure turn or advance any lesson
          // after an empty microphone recording. Cancel the unused session
          // before re-opening the mic, so the next session cannot be cancelled.
          activeRecordingSessionId.current = currentSessionId
          sessionId.current = currentSessionId
          await cancelActiveVoiceSession()
          if (experienceId === 'g01-l01' && isClass1NoSpeechError(error)) {
            const recovery = class1SilenceRecovery(noSpeechMisses.current)
            noSpeechMisses.current = recovery.misses
            setFeedback(recovery.feedback)
            setPose('encouraging')
            // One short, fixed Azure sentence: no Qwen request and no attempt
            // or XP is recorded. Wait for real audio completion before a new
            // mic, otherwise Miss Julie's voice would overlap the child.
            const generation = playbackGeneration.current
            setExperience('julie_audio_pending')
            let playback: 'spoken' | 'autoplay-blocked' | 'unavailable' = 'unavailable'
            if (audioEnabled) {
              try {
                playback = await julie.speak(
                  recovery.autoListen
                    ? 'I did not hear you. Let us try that line again.'
                    : 'I am here. Tap the microphone when you are ready.',
                  `class1-silence-${activity.id}-${Date.now()}`,
                  'FEEDBACK', activity.id, 'en-IN',
                )
              } catch {
                playback = 'unavailable'
              }
            }
            if (generation !== playbackGeneration.current) return
            if (playback !== 'spoken') {
              setAudioBlocked(true)
              setFeedback('Miss Julie could not speak. Please enable sound and try again.')
              setExperience('recoverable_error')
              return
            }
            setAudioBlocked(false)
            setExperience(recovery.autoListen ? 'waiting_for_student' : 'recoverable_error')
            return
          }
          setFeedback(error instanceof Error ? error.message : 'I could not hear that clearly.')
          setExperience('recoverable_error')
          setPose('encouraging')
        }
      }

      recorder.current = activeRecorder
      recordingStartedAt.current = performance.now()
      activeRecorder.start()
      micLossCleanup.current=monitorMicrophoneLoss(mediaStream,()=>{if(recorder.current===activeRecorder){void cancelActiveVoiceSession(); resetRecorder();setFeedback('Microphone disconnected. Please reconnect and try again.');setExperience('recoverable_error');setPose('encouraging')}})
      if ((universalLevel || experienceId === 'g02-l01' || experienceId === 'g01-l01' && process.env.NEXT_PUBLIC_TALKORA_CLASS1_REALTIME_STT_ENABLED === 'true') &&
          activity.activityKey!=='class1-l01-v4-poem-full' && !voiceChoiceMode && activeRecordingSessionId.current) {
        realtimeStt.current = beginRealtimeStt(mediaStream, activeRecordingSessionId.current, supervisedTimingId)
      }
      const prior = currentTeacherTurnRef.current
      if (prior?.telemetryTurnId && interruptedTurn.current?.id === prior.id && interruptedTurn.current?.token === getStoredToken()) {
        lessonTurnTelemetry.markFor(prior.telemetryTurnId, 'micReady')
      }
      startingMic.current = false
      const adaptiveEndpoint = lessonAdaptiveEndpoint({
        enabled: process.env.NEXT_PUBLIC_TALKORA_ADAPTIVE_ENDPOINT_ENABLED === 'true',
        experienceId, activityKey: activity.activityKey, activityType: String(activity.type),
        conversation: isConversation, voiceChoice: voiceChoiceMode, recovering: noSpeechMisses.current > 0,
      })
      stopVoiceWatcher.current = watchVoiceActivity(mediaStream, (info) => {
        if (supervisedTimingId && timingLevel && info?.heardVoice) lessonTurnTelemetry.mark('speechEnd', timingLevel, info.lastVoiceAt)
        if (activeRecorder.state === 'recording') activeRecorder.stop()
      }, {
        // Two authored poem lines need a little more space for a child's breath
        // between "See me skip" and "See me run". Other lessons stay fast.
        silenceMs: activity.activityKey?.startsWith('class1-l01-v4-poem-') ? 1900 : 1350,
        ...(adaptiveEndpoint || {}),
        minimumSpeechMs: 420, noSpeechTimeoutMs: 8000,
        speechThreshold: 0.012, resumeContext: true,
        onUnavailable: () => {
          if (process.env.NODE_ENV !== 'production') console.warn('[MIC] WebAudio voice activity unavailable; hard recorder timeout active')
        },
      })

      interval.current = window.setInterval(() => {
        const startedAt = recordingStartedAt.current
        if (startedAt === null) return
        setSeconds(Math.min(10, Math.floor((performance.now() - startedAt) / 1000)))
      }, 250)

      if (recordingTimeout.current !== null) {
        window.clearTimeout(recordingTimeout.current)
      }

      // Stop a little before the backend's hard 10,000 ms duration ceiling.
      recordingTimeout.current = window.setTimeout(() => {
        if (activeRecorder.state === 'recording') {
          activeRecorder.stop()
        }
      }, 9_800)
    } catch (error) {
      if(setup.signal.aborted && micSetupAbort.current!==setup)return
      resetRecorder()
      await cancelActiveVoiceSession()

      const message =
        error instanceof DOMException && error.name === 'NotAllowedError'
          ? 'Microphone permission was denied. Please allow microphone access and try again.'
          : error instanceof DOMException && error.name === 'NotFoundError'
            ? 'No microphone was found on this device.'
            : error instanceof DOMException && error.name === 'NotReadableError'
              ? 'Your microphone is being used by another app. Close it there and try again.'
              : error instanceof Error
                ? error.message
                : 'Please allow microphone access.'

      setFeedback(message)
      setExperience('recoverable_error')
      setPose('encouraging')
    }
  }

  // Voice-first lab UX: after Julie finishes speaking, the microphone opens
  // automatically. A failed permission request remains manual so we never trap
  // the student in a browser permission loop.
  useEffect(() => {
    if (!wantsMic || activityComplete || julie.isSpeaking || julie.state === 'loading') return
    if (isGrade3Experience && !grade3TeacherReady) return
    const currentTurn = currentTeacherTurnRef.current
    const interrupted = interruptedTurn.current?.id === currentTurn?.id &&
      interruptedTurn.current?.token === getStoredToken() && currentTurn?.validatedSupport === true
    if (experienceId === 'g02-l01' && (audioBlocked || !currentTurn || (!interrupted && !spokenTurnIds.current.has(currentTurn.id)))) return
    if (experience !== 'waiting_for_student' && experience !== 'retry_required') return
    const delay = interrupted ? 0 : experienceId === 'g01-l01' && noSpeechMisses.current > 0 ? 1400 : 420
    const token = getStoredToken()
    const generation = playbackGeneration.current
    const timer = window.setTimeout(() => {
      if (generation === playbackGeneration.current && token && token === getStoredToken()) void startMic()
    }, delay)
    return () => window.clearTimeout(timer)
    // startMic closes over the current activity; it is intentionally re-bound.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [experience, activity?.id, wantsMic, activityComplete, julie.isSpeaking, julie.state, experienceId, grade3TeacherReady])

  // Correct answers progress without requiring another click. We wait until
  // praise audio finishes so speaking and microphones never overlap.
  useEffect(() => {
    if (experience !== 'activity_complete' || !activityComplete || julie.isSpeaking || julie.state === 'loading') return
    const timer = window.setTimeout(() => advance(), 1100)
    return () => window.clearTimeout(timer)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [experience, activityComplete, julie.isSpeaking, julie.state, activity?.id])

  // Reward screen lasts briefly, then the server selects the next unlocked
  // lesson; if the grade has no more published activities, it opens home.
  useEffect(() => {
    if (experience !== 'lesson_complete' || experienceId === 'g02-l01' || (experienceId === 'g01-l01' && !homeworkSaved) || julie.isSpeaking || julie.state === 'loading') return
    const timer = window.setTimeout(() => router.replace('/student/continue'), 6500)
    return () => window.clearTimeout(timer)
  }, [experience, experienceId, homeworkSaved, julie.isSpeaking, julie.state, router])

  async function submit(
    text: string,
    id: string,
    inputMode: 'MIC' | 'TEXT' | 'OPTION' = 'MIC',
    detectedLanguage?: 'en-IN' | 'hi-IN' | 'mr-IN',
    telemetryTurnId?: string,
  ): Promise<boolean> {
    setExperience('julie_thinking')
    setPose('thinking')
    try {
      if (telemetryTurnId) lessonTurnTelemetry.markFor(telemetryTurnId, 'teachingStart')
      const validatedAudio = experienceId === 'g02-l01' && audioEnabled &&
        process.env.NEXT_PUBLIC_TALKORA_VALIDATED_AZURE_HANDOFF_ENABLED === 'true'
      const submitToken = getStoredToken()
      const submitGeneration = playbackGeneration.current
      const result = await voiceService.submitTranscript(id, text, inputMode, detectedLanguage, validatedAudio, telemetryTurnId)
      if (submitToken !== getStoredToken() || submitGeneration !== playbackGeneration.current) return false
      if (telemetryTurnId) {
        lessonTurnTelemetry.markFor(telemetryTurnId, 'teachingDone')
        lessonTurnTelemetry.markFor(telemetryTurnId, 'apiResponse')
      }
      const ai = result.aiResponse
      const fallbackText = result.evaluation?.feedback || 'Thank you for sharing that.'
      const retryRequired = Boolean(ai?.shouldRetry || ai?.conversation?.retryState?.waiting)
      const serverComplete = Boolean(ai?.activityComplete || ai?.conversation?.complete)
      const controlledComplete = !ai && Number(result.evaluation?.score || 0) >= 70
      const complete = /^class1-l01-v(?:3|4)-/.test(activity?.activityKey || '')
        ? serverComplete && Boolean(ai?.conversation?.id)
        : serverComplete || controlledComplete
      const normalizedTurn = normalizeTeacherTurnFromAi(ai, fallbackText, {
        id: `teacher-${activity?.id || index}-${ai?.conversation?.id || id}-${ai?.conversation?.turnCount || conversationTurn + 1}`,
        emotion: poseFromAi(ai, retryRequired, complete),
        intent: retryRequired ? 'correct' : complete ? 'celebrate' : 'react',
        requiresStudentResponse: !complete,
        retryRequired,
        hintLevel: ai?.hintLevel || ai?.conversation?.retryState?.hintLevel || 0,
        modelSentence: ai?.modelSentence || ai?.correction?.corrected || undefined,
        voiceLanguage: detectedLanguage,
        ...(result.metadata?.voiceTransport?.version === 1 ? { staticAudioActivityId: activity?.id } : {}),
        activityComplete: complete,
        validatedSupport: validatedAudio && result.validatedAudioSessionId === id && !complete,
        teacherAudioSessionId: (validatedAudio && result.validatedAudioSessionId === id) || localRealVoice || ((/^class1-l01-v(?:3|4)-/.test(activity?.activityKey || '') || experienceId === 'g02-l01' && !localDraftAcceptance) && complete) ? id : undefined,
      })

      setTeacherText(normalizedTurn.text)
      // An open Class 1 poem is not an essay test: 'Run' is meaningful
      // evidence, not an incomplete sentence. Avoid the generic
      // 'add more words' feedback from the shared open-response scorer.
      const class1Gentle = /^class1-l01-v(?:3|4)-/.test(activity?.activityKey || '')
      setFeedback(class1Gentle
        ? (retryRequired && ai?.correction?.needed ? ai.correction.explanation : '')
        : ai ? (retryRequired ? ai.correction?.explanation || result.evaluation?.feedback || '' : '')
          : result.evaluation?.feedback || '')
      setModelSentence(retryRequired ? normalizedTurn.modelSentence || '' : '')
      setXp((value) => value + (result.xpAwarded || 0))
      setConversationTurn((value) => value + 1)
      if (activity?.activityKey === 'class1-l01-v4-poem-full' && !complete) {
        poemRecitalParts.current = []
        setPoemRecitalChunk(0)
      }
      const firstDayV3 = /^class1-l01-v(?:3|4)-/.test(activity?.activityKey || '') === true
      const receiptRequired = firstDayV3 || experienceId === 'g02-l01' && !localDraftAcceptance
      if (!receiptRequired) setActivityComplete(complete)
      setPose(poseFromAi(ai, retryRequired, complete))
      setRetryAttempt(ai?.conversation?.retryState?.attempt || 0)
      setStudentTurn((current) => current ? { ...current, status: retryRequired ? 'retry' : 'accepted' } : current)
      setExperience('julie_text_ready')
      const additions = ai?.conversation?.skillEvidence || []
      if (additions.length) setEvidence((current) => uniqueEvidence([...current, ...additions]))
      if (receiptRequired && complete) pendingTeacherAck.current = id
      const spoken = await commitTeacherTurn(normalizedTurn,
        receiptRequired && complete ? 'julie_text_ready' : complete ? 'activity_complete' : retryRequired ? 'retry_required' : 'waiting_for_student', telemetryTurnId)
      if (receiptRequired && complete && spoken) {
        const acknowledged = await acknowledgeFirstDayTeacherAudio()
        if (acknowledged && telemetryTurnId) lessonTurnTelemetry.markFor(telemetryTurnId, 'ackDone')
      }
      return true
    } catch (error) {
      setFeedback(error instanceof Error ? error.message : 'Miss Julie could not check that turn.')
      setExperience('recoverable_error')
      setPose('encouraging')
      return false
    }
  }

  async function choose(value: string, source: 'choice' | 'typed' = 'choice', detectedLanguage?: 'en-IN' | 'hi-IN' | 'mr-IN') {
    if (!activity || activityComplete || experience === 'julie_thinking' || isWarmupActivity(activity)) return
    if (recorder.current?.state === 'recording') {
      ignoreRecordingResult.current = true
      recorder.current.stop()
    }
    setSelected(value)
    if (isQuiz) {
      // A quiz is NOT a voice session. The correct answer is not sent to the client.
      // Backend /attempts checks the stored activity.answer and awards XP atomically.
      setExperience('julie_thinking')
      try {
        const result = await progressService.submitAttempt(activity.id, {
          answer: value, startedAt: new Date().toISOString(),
          idempotencyKey: `quiz:${activity.id}:${value}:${Date.now()}`,
        })
        const attempt = result.attempt as { correct?: boolean; isCorrect?: boolean; score?: number } | undefined
        const correct = attempt?.correct === true || attempt?.isCorrect === true || Number(attempt?.score ?? 0) >= 70
        const message = correct ? 'Wonderful! You got it! ⭐' : 'Good try! Choose another answer.'
        setFeedback(message)
        setActivityComplete(correct)
        setPose(correct ? 'celebrating' : 'encouraging')
        setXp((current) => current + (result.xpAwarded || 0))
        setExperience(correct ? 'activity_complete' : 'waiting_for_student')
        // Feedback uses fixed, repeatable text and the existing Azure/S3 backend cache.
        if (correct) await commitTeacherTurn({ id: `quiz-${activity.id}-success`, text: message, requiresStudentResponse: false, voicePriority: 'FEEDBACK' }, 'activity_complete')
      } catch (error) {
        setFeedback(error instanceof Error ? error.message : 'Could not check this choice. Try again.')
        setExperience('waiting_for_student')
      }
      return
    }
    const capturedTurn: StudentTurn = {
      id: `student-${activity.id}-${Date.now()}`, text: value, source, status: 'evaluating',
    }
    setStudentTurn(capturedTurn)
    setTranscript(value)
    setHistory((current) => [...current, { id: capturedTurn.id, role: 'student', text: value } satisfies HistoryTurn].slice(-8))
    try {
      const session = await voiceService.startSession({
        lessonId: activity.lessonId, activityId: activity.id,
        expectedPhrase: isConversation ? undefined : (expectedPhrase || activity.target || undefined),
      })
      await submit(value, session._id, source === 'typed' ? 'TEXT' : 'OPTION', detectedLanguage)
    } catch (error) {
      setFeedback(error instanceof Error ? error.message : 'Could not submit. Please try again.')
      setExperience('recoverable_error')
    }
  }

  function advance() {
    if (experience === 'retry_required' || experience === 'recoverable_error' || (!activityComplete && isConversation)) return
    if (index >= playableActivities.length - 1 || activity.stage === 'REWARD') {
      setExperience('lesson_complete')
      setPose('celebrating')
      onLessonComplete?.(xp)
      // Class 2's homework screen owns its closing flow. Do not synthesize a
      // generic, unbound celebration using another voice provider.
      if (experienceId === 'g02-l01') return
      const celebration = completionMessage || (syllabusName.toLowerCase().includes('favourite')
        ? `You did it, ${studentName}! You shared your favourites, asked questions, gave reasons, and spoke politely.`
        : `You did it, ${studentName}! You finished ${syllabusName} and used clear English in real speaking turns.`)
      void commitTeacherTurn({
        id: `teacher-${activity?.id || index}-complete`,
        text: activity?.activityKey === 'class1-l01-v4-poem-full'
          ? `${celebration} Let us hear the whole poem one last time with our happy rhythm. ${FIRST_DAY_POEM_COMPLETE} For your speaking homework, recite it with actions at home!`
          : homeworkMessage
            ? `${celebration} For your speaking homework, ${homeworkMessage.replace(/^Homework:\s*/i, '')}`
            : celebration,
        emotion: 'celebrating',
        intent: 'celebrate',
        requiresStudentResponse: false,
        retryRequired: false,
        hintLevel: 0,
        activityComplete: true,
        // The finale's complete poem is a live Azure reading, never a v3 S3 word clip.
        voicePriority: activity?.activityKey === 'class1-l01-v4-poem-full' ? 'CONVERSATION' : 'LESSON',
        staticAudioActivityId: activity?.activityKey === 'class1-l01-v4-poem-full' ? activity.id : undefined,
      }, 'lesson_complete').then((voicePlayed) => {
        // Server progress was persisted by the individual answer endpoint.
        // Only after the final Miss Julie audio resolves from onended may we
        // request the next server-authorized published lesson. Class 1 waits
        // until its separate spoken homework is saved too.
        if (voicePlayed && experienceId !== 'g01-l01' && experienceId !== 'g02-l01' && !localDraftAcceptance) router.replace('/student/continue')
      })
      return
    }
    setExperience('transitioning')
    window.setTimeout(() => setIndex((value) => value + 1), 320)
  }

  const class2InterruptEnabled = experienceId === 'g02-l01' &&
    process.env.NEXT_PUBLIC_TALKORA_CLASS2_INTERRUPT_ENABLED === 'true' &&
    currentTeacherTurnRef.current?.validatedSupport === true
  const interruptionScope = {
    enabled: class2InterruptEnabled || process.env.NEXT_PUBLIC_TALKORA_TEACHER_INTERRUPT_ENABLED === 'true',
    validatedSupportEnabled: class2InterruptEnabled,
    wantsMic: hasMic && !activityComplete, protectedFlow: (experienceId === 'g02-l01' || localDraftAcceptance) && !class2InterruptEnabled ||
      Boolean(activity?.activityKey?.startsWith('class1-l01-v4-poem-')),
    pendingAck: Boolean(pendingTeacherAck.current), phase: experience, turn: currentTeacherTurnRef.current,
  }
  function interruptTeacherAndListen() {
    // Recheck the live receipt ref before stopping. Never synthesize a played
    // event or acknowledge completion from an intentional interruption.
    if (!canInterruptTeacher({ ...interruptionScope, pendingAck: Boolean(pendingTeacherAck.current),
      turn: currentTeacherTurnRef.current })) return
    const turn = currentTeacherTurnRef.current
    const token = getStoredToken()
    if (!turn || !token || interruptedTurn.current?.id === turn.id) return
    interruptedTurn.current = { id: turn.id, token }
    const candidateAt = acousticTriggerAt.current
    acousticTriggerAt.current = null
    if (turn.telemetryTurnId) {
      if (candidateAt !== null) {
        lessonTurnTelemetry.markFor(turn.telemetryTurnId, 'acousticCandidate', candidateAt)
        lessonTurnTelemetry.markFor(turn.telemetryTurnId, 'acousticConfirmed')
      } else lessonTurnTelemetry.markFor(turn.telemetryTurnId, 'interruptTap')
    }
    playbackGeneration.current += 1
    julie.stop()
    if (turn.telemetryTurnId) lessonTurnTelemetry.markFor(turn.telemetryTurnId, 'audioStopped')
    // Cancel the exact support turn on the server as well as aborting playback.
    // Do not wait for a network round trip before opening the next microphone.
    if (turn.validatedSupport && turn.teacherAudioSessionId) {
      void voiceService.cancelSession(turn.teacherAudioSessionId).catch(() => undefined)
    }
    setAudioBlocked(false)
    setFeedback('')
    setPose('listening')
    setExperience('waiting_for_student')
  }

  // Explicitly authorized, nonfinal Class 2 support only. No acoustic capture
  // during mandatory narration, final playback, recording, thinking or idle.
  const acousticTurnId = currentTeacherTurnRef.current?.id
  const acousticGeneration = playbackGeneration.current
  const acoustic = useAcousticBargeIn({
    available: experienceId === 'g02-l01' && introState === 'done' && audioEnabled &&
      process.env.NEXT_PUBLIC_TALKORA_CLASS2_INTERRUPT_ENABLED === 'true' &&
      process.env.NEXT_PUBLIC_TALKORA_ACOUSTIC_BARGE_IN_ENABLED === 'true',
    eligible: class2InterruptEnabled && julie.isSpeaking && experience === 'julie_speaking' &&
      canInterruptTeacher(interruptionScope) && !startingMic.current && recorder.current?.state !== 'recording',
    activityId: activity?.id, turnId: acousticTurnId,
    isEligibleNow: () => playbackGeneration.current === acousticGeneration &&
      currentTeacherTurnRef.current?.id === acousticTurnId && !pendingTeacherAck.current &&
      !startingMic.current && recorder.current?.state !== 'recording',
    isPlaying: () => {
      const audio = voiceService.activeAudio
      return Boolean(audio && !audio.paused && !audio.ended && !audio.seeking && !audio.muted && audio.volume > 0 && audio.readyState >= 2)
    },
    onTrigger: candidateAt => {
      acousticTriggerAt.current = candidateAt
      try { interruptTeacherAndListen() } finally { acousticTriggerAt.current = null }
    },
  })

  const responsePhase: ActivityResponsePhase = experience === 'student_recording' ? 'listening_mic' : ['transcribing', 'student_submitted', 'julie_thinking'].includes(experience) ? 'evaluating' : experience === 'retry_required' || experience === 'recoverable_error' ? 'retry' : experience === 'activity_complete' ? 'correct' : experience === 'lesson_complete' ? 'completed' : isConversation && conversationTurn > 0 ? 'conversation' : 'ready'
  const learnerState = experience === 'student_recording' ? 'speaking' : experience === 'transcribing' || experience === 'student_submitted' || experience === 'julie_thinking' ? 'thinking' : experience === 'activity_complete' ? 'happy' : experience === 'retry_required' || experience === 'recoverable_error' ? 'retry' : julie.isSpeaking ? 'listening' : 'idle'
  const class1WaitCue = experienceId === 'g01-l01' ? class1TurnWaitCue(experience) : null
  const statusText = class1WaitCue?.label ||
    (experience === 'student_recording' ? 'Listening to you…'
      : experience === 'transcribing' ? 'Turning your voice into words…'
        : experience === 'julie_thinking' ? 'Miss Julie is thinking…'
          : julie.state === 'loading' ? 'Julie is getting ready to speak…' : '')
  const stageLabel = resolveStageLabel(activity?.stage, world.stageLabel)
  const reflection = useMemo(() => evidence.slice(-3), [evidence])

  if (!activity) return <main className="lesson-empty-state"><h2>No activities found.</h2><Link href="/student/continue">My next lesson</Link></main>

  return (
    <LessonWorld activity={activity} levelNumber={levelNumber} worldName={levelTitle} syllabusName={syllabusName} backgroundSrc={backgroundSrc} experienceId={experienceId}>
      <AnimatePresence>{experience === 'entering' ? <TalkoraWorldLoader key="arrival" destination={levelTitle} subtitle={`Opening ${levelTitle}...`} /> : null}</AnimatePresence>
      <div className={`talkora-lesson ${experience === 'lesson_complete' ? 'is-celebrating' : ''}`} data-experience={experience}
        style={experienceId === 'g01-l01' ? { height: '100dvh', maxHeight: '100dvh', overflow: 'hidden', display: 'flex', flexDirection: 'column' } : undefined}>
        {/^class1-l01-v(?:3|4)-/.test(activity?.activityKey || '') ? null : <LessonHud
          title={syllabusName}
          levelLabel={stageLabel}
          xp={xp}
          index={index}
          total={playableActivities.length}
          mode={wantsMic ? 'speak' : 'listen'}
          onModeChange={() => undefined}
          hideModes
          extraAction={introVideoKey && introAvailable && introState === 'done' ? (
            <button type="button" className="kg-intro-replay" onClick={() => void replayIntro()} aria-label="Replay Miss Julie’s story intro">
              <RotateCcw size={15} aria-hidden="true" /><span>Story</span>
            </button>
          ) : undefined}
        />}

        {experience !== 'lesson_complete' ? (
          <main className="talkora-lesson__immersive-stage"
            style={experienceId === 'g01-l01' ? { flex: '1 1 0', minHeight: 0, height: 'auto', overflow: 'hidden', padding: 0 } : undefined}>
            {experienceId !== 'g02-l01' && canInterruptTeacher(interruptionScope) && <button type="button"
              className="kg-intro-replay" onClick={interruptTeacherAndListen}>
              My turn to speak
            </button>}
            <ImmersiveLessonStage
              activity={activity}
              experienceId={experienceId}
              localDraftAcceptance={localDraftAcceptance}
              canonicalPrompt={initialLine}
              index={index}
              totalActivities={playableActivities.length}
              skippedPictureActivityCount={skippedPictureActivityCount}
              julieMessage={dialogue}
              julieState={julie.isSpeaking ? 'speaking' : pose}
              isJulieSpeaking={julie.isSpeaking}
              audioEnabled={audioEnabled}
              transcript={isQuiz ? "" : transcript}
              studentTurnText={isQuiz ? undefined : studentTurn?.text}
              learnerState={learnerState}
              avatarType={avatarType}
              studentName={studentName}
              statusText={statusText}
              waitInvitation={class1WaitCue?.invitation}
              feedback={feedback}
              modelSentence={modelSentence}
              expectedPhrase={expectedPhrase}
              seconds={seconds}
              isRecording={responsePhase === 'listening_mic'}
              // Show the teacher preparing immediately, including the Azure
              // audio fetch. No separate filler TTS or extra model round trip.
              isProcessing={responsePhase === 'evaluating' || Boolean(class1WaitCue && !julie.isSpeaking) ||
                localDraftAcceptance && !['waiting_for_student', 'retry_required', 'recoverable_error', 'activity_complete'].includes(experience)}
              teacherReady={isGrade3Experience ? grade3TeacherReady : experienceId === 'g02-l01' ? ['waiting_for_student', 'retry_required', 'recoverable_error'].includes(experience) && !audioBlocked && !julie.isSpeaking && julie.state !== 'loading' : experience === 'transitioning' && !julie.isSpeaking && julie.state !== 'loading' && currentTeacherTurnRef.current?.id === `teacher-${activity.id}-intro`}
              requiresVoiceResponse={hasMic}
              spokenWarmupAnswer={spokenWarmupAnswer}
              onResumeListening={() => setExperience('waiting_for_student')}
              needsAudioGesture={audioBlocked}
              onEnableAudio={() => void enableAudioAndContinue()}
              isCompleted={experience === 'activity_complete'}
              isRetry={experience === 'retry_required' || experience === 'recoverable_error'}
              conversationTurn={conversationTurn}
              xpEarned={xp}
              onReplayFromStart={index > 0 && completedActivityIds.length > 0 ? () => setIndex(0) : undefined}
              poemRecitalChunk={poemRecitalChunk}
              canInterruptTeacher={experienceId === 'g02-l01' && canInterruptTeacher(interruptionScope)}
              onInterruptTeacher={interruptTeacherAndListen}
              acousticBargeIn={experienceId === 'g02-l01' && introState === 'done' && audioEnabled &&
                process.env.NEXT_PUBLIC_TALKORA_CLASS2_INTERRUPT_ENABLED === 'true' &&
                process.env.NEXT_PUBLIC_TALKORA_ACOUSTIC_BARGE_IN_ENABLED === 'true' ? acoustic : undefined}
              onStartMic={() => void startMic()}
              onStopMic={stopMic}
              onReplayJulie={() => void replayCurrentTeacherTurn()}
              onSelectChoice={(val: string) => void choose(val, 'choice')}
              onSubmitText={(text, language) => void choose(text, 'typed', language)}
              onAdvance={advance}
              onSpeakText={async (text, key) => {
                if (!audioEnabled || !text.trim()) return
                setTeacherText(text)
                // On demand, replay the exact highlighted poem pair using the
                // authenticated activity's Azure voice. This never records XP.
                const poemLineReplay = key?.startsWith('poem:' + activity.id + ':') === true &&
                  activity.activityKey?.startsWith('class1-l01-v4-poem-')
                const playback = await julie.speak(
                  text, (key || 'activity:' + activity.id) + ':' + (++teacherSequence.current),
                  poemLineReplay ? 'CONVERSATION' : 'LESSON',
                  poemLineReplay ? activity.id : undefined,
                  undefined,
                  undefined,
                  undefined,
                  undefined,
                  localDraftAcceptance && isGrade3Experience ? experienceId as 'g03-l01' | 'g03-l02' : undefined,
                )
                if (poemLineReplay && playback === 'spoken') setExperience('waiting_for_student')
              }}
              onLocalComplete={(message?: string, answer?: string) => {
                if (!answer) return
                setExperience('julie_thinking')
                void progressService.completeLocalActivity(activity.id, answer).then((result) => {
                  if (message) setFeedback(message)
                  setXp((value) => value + (result.xpAwarded || 0))
                  setActivityComplete(true)
                  setPose('celebrating')
                  setExperience('activity_complete')
                }).catch((error) => {
                  setFeedback(error instanceof Error ? error.message : 'Progress could not be saved. Please try again.')
                  setExperience('recoverable_error')
                })
              }}
            />
          </main>
        ) : experienceId === 'g02-l01' ? <Class2Homework tasks={class2Homework || []} localDraftAcceptance={localDraftAcceptance} /> : (
          <RewardScene studentName={studentName} syllabusName={syllabusName} xp={xp} evidence={reflection} homeworkMessage={homeworkMessage} homeworkSaved={homeworkSaved} class1Homework={experienceId === 'g01-l01' ? {
            lessonId: activity.lessonId,
            activityId: activity.id,
            prompt: homeworkMessage?.replace(/^Homework:\s*/i, '') || 'Say one little word and tell someone about your school.',
            onSaved: () => setHomeworkSaved(true),
            onSpeak: (text: string) => { void julie.speak(text, `class1-homework:${activity.id}:${++teacherSequence.current}`, 'LESSON') },
          } : undefined} onReplayHomework={homeworkMessage ? () => {
            void julie.speak(homeworkMessage, `homework:${activity.id}:${++teacherSequence.current}`, 'LESSON')
          } : undefined} onReplay={() => {
            playbackGeneration.current += 1
            julie.stop()
            setIndex(0)
            setXp(0)
            setEvidence([])
            setHistory([])
            setHomeworkSaved(false)
            setExperience('waiting_for_student')
          }} />
        )}
      </div>
      {introVideoKey && introState !== 'done' ? (
        introVideoKey === 'class1-g01-l01' ? (
          <Class1LessonIntro
            key={`${introVideoKey}:${introReplayRequest}`}
            approvedVideoUrl={class1IntroVideoUrl}
            lessonId={activity?.lessonId}
            firstDayOnly={/^class1-l01-v(?:3|4)-/.test(activity?.activityKey || '') === true}
            onAvailable={markIntroAvailable}
            onDone={finishIntro}
          />
        ) : (
          <KGLessonIntro
            key={`${introVideoKey}:${introReplayRequest}`}
            lessonKey={introVideoKey}
            replayRequest={introReplayRequest}
            onAvailable={markIntroAvailable}
            onDone={finishIntro}
          />
        )
      ) : null}
      {(experienceId === 'g01-l01' || experienceId === 'g02-l01' || process.env.NEXT_PUBLIC_TALKORA_UNIVERSAL_VOICE_ENABLED === 'true') ? <LatencyReportButton /> : null}
    </LessonWorld>
  )
}

function poseFromAi(ai: VoiceAIResponse | undefined, retry: boolean, complete: boolean): JulieVisualState {
  if (retry) return ai?.teachingAction?.includes('MODEL') ? 'modeling' : 'gentle-correction'
  if (complete) return 'celebrating'
  const emotion = ai?.emotion
  if (emotion === 'curious' || emotion === 'thinking' || emotion === 'listening' || emotion === 'surprised' || emotion === 'proud' || emotion === 'modeling') return emotion
  if (emotion === 'delighted' || emotion === 'celebrating') return 'celebrating'
  return 'encouraging'
}

function uniqueEvidence(items: Evidence[]) {
  return items.filter((item, index) => items.findIndex((candidate) => candidate.skill === item.skill) === index)
}


function RewardScene({ studentName, syllabusName, xp, evidence, homeworkMessage, homeworkSaved, class1Homework, onReplayHomework, onReplay }: { studentName: string; syllabusName: string; xp: number; evidence: Evidence[]; homeworkMessage?: string; homeworkSaved?: boolean; class1Homework?: { lessonId: string; activityId: string; prompt: string; onSaved: () => void; onSpeak: (text: string) => void }; onReplayHomework?: () => void; onReplay: () => void }) {
  return <main className="talkora-reward">
    <div className="talkora-reward__sky" aria-hidden="true">{Array.from({ length: 6 }, (_, index) => <motion.i key={index} animate={{ y: [0, -22, 0], rotate: [0, 35, 0], opacity: [0.25, 1, 0.25] }} transition={{ duration: 1.6 + index * 0.08, repeat: Infinity, delay: index * 0.06 }} />)}</div>
    <motion.div className="talkora-reward__badge" initial={{ scale: 0, rotate: -18 }} animate={{ scale: 1, rotate: 0 }} transition={{ type: 'spring', stiffness: 160, damping: 12 }}><Award /><span>{syllabusName.toLowerCase().includes('favourite') ? 'Favourite Finder' : 'Lesson Star'}</span></motion.div>
    <span className="talkora-reward__eyebrow"><Trophy /> ADVENTURE COMPLETE</span>
    <h1>You found your speaking power, {studentName}!</h1>
    <p>Miss Julie heard what you can really do in English.</p>
    <div className="talkora-reward__evidence">{evidence.length ? evidence.map((item) => <span key={item.skill}><BookOpen /> {friendlySkill(item.skill)}</span>) : <><span><BookOpen /> Lesson practice completed</span><span><BookOpen /> Keep learning with Miss Julie</span></>}</div>
    <motion.div className="talkora-reward__xp" initial={{ y: 18, opacity: 0 }} animate={{ y: 0, opacity: 1 }} transition={{ delay: 0.45 }}><Sparkles /><strong>+{xp} XP</strong></motion.div>
    <p className="talkora-reward__home">{homeworkMessage || 'Your speaking homework was part of this lesson. Miss Julie has saved your learning progress.'}</p>
    {class1Homework ? <Class1SpokenHomework {...class1Homework} /> : null}
    <div className="talkora-reward__actions">
      {onReplayHomework ? <button type="button" className="talkora-reward__continue talkora-reward__continue--secondary" onClick={onReplayHomework}>Hear homework</button> : null}
      <button type="button" className="talkora-reward__continue talkora-reward__continue--secondary" onClick={onReplay}>Replay lesson</button>
      {!class1Homework ? <Link href="/student/practice/talk" className="talkora-reward__continue talkora-reward__continue--secondary">Practice with Miss Julie</Link> : null}
      {!class1Homework ? <Link href="/student/practice/home" className="talkora-reward__continue talkora-reward__continue--secondary">Record home conversation</Link> : null}
      {class1Homework && !homeworkSaved
        ? <button type="button" className="talkora-reward__continue" disabled aria-disabled="true">Save voice homework to continue</button>
        : <Link href="/student/continue" className="talkora-reward__continue">Next Lesson</Link>}
    </div>
  </main>
}

function friendlySkill(skill: string) {
  return skill.replaceAll('_', ' ').replace(/^./, (letter) => letter.toUpperCase())
}
