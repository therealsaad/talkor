import { gradeKGTranscription } from '../kg/kg-child-grading'
import { classifyKGTeachingTurn } from '../teaching/kg-teaching-turn'
import { Request, Response } from 'express'
import { createHash, randomBytes, randomUUID } from 'node:crypto'
import { Types } from 'mongoose'
import { catchAsync } from '../utils/catchAsync'
import { ok } from '../utils/ApiResponse'
import { ApiError } from '../utils/ApiError'
import { Student } from '../models/Student'
import { KGAlphabetProgress, type IKGAlphabetProgress } from '../models/KGAlphabetProgress'
import { KGRewardsService } from '../services/kg-rewards.service'
import { KGAlphabetAttempt, type IKGAlphabetAttempt } from '../models/KGAlphabetAttempt'
import { KGAlphabetSubmission } from '../models/KGAlphabetSubmission'
import { KGIntroPlayback } from '../models/KGIntroPlayback'
import { AUDIO_IDS, AUDIO_LINES, AUDIO_MANIFEST, LETTERS, activityAt, audioKey, evaluateKGSpeech, kgBilingualBridgeLanguage, KG_ALPHABET_VERSION, KG_AUDIO_VERSION, type AudioId } from '../kg/alphabet-content'
import { LEVEL2_NARRATION } from '../kg/level2-content'
import { LEVEL3_NARRATION } from '../kg/level3-content'
import { LEVEL4_NARRATION } from '../kg/level4-content'
import { LEVEL5_NARRATION } from '../kg/level5-content'
import { isKGLevelNumber, kgLevelStatus, lettersForLevel, gradeKGLevelLetter, type KGLevelNumber } from '../kg/level-progression'
import { isAuthorizedKGPilotStudent, isAuthorizedKGAlphabetStudent } from '../services/kg-pilot-access'
import { getKGStaticAudio } from '../services/kg-static-audio-cache'
import { getKGAzureNarrationAudio } from '../services/kg-azure-narration.service'
import { PythonVoiceProvider } from '../providers/voice/PythonVoiceProvider'
import { AzureVoiceProvider } from '../providers/voice/AzureVoiceProvider'
import { KGQwenFeedbackService } from '../services/kg-qwen-feedback.service'
import { KGFeedbackAudioService, type KGFeedbackAudioTurn } from '../services/kg-feedback-audio.service'
import { stableKGTeachingLanguage } from '../services/kg-teaching-language'
import { safeKGFeedback } from '../services/kg-feedback.service'
import { issueKGFeedbackReceipt, verifyKGFeedbackReceipt } from '../services/kg-feedback-receipt'
import { KGSpeechService } from '../services/kg-speech.service'
import { kgTeachingHint } from '../services/kg-teaching-hint'
import { env } from '../config/env'
import { logger } from '../utils/logger'
import { createTurnTimer, logTurnTiming, parseSlowTurnMs, serverTimingHeader, type TurnTimer } from '../services/kg-turn-timing'
import { isSupportedVoiceAudioMimeType } from '../schemas/voice.schema'
import { hasExpectedAudioHeader } from '../services/voice-audio-format'
import { requireKGATeacher } from '../services/teacher-student-access.service'
import { gradeLevel7StageTranscription, LEVEL7_STAGE_NARRATION } from '../kg/student-continuation-catalog'

// Student access remains deliberately limited to the currently released level.
const STUDENT_READY_KG_LEVELS: readonly KGLevelNumber[] = [1]

const KG_LEVEL7_PREVIEW_ACTIVITY_WORDS = {
  'kg07-listen-find-my': 'MY',
  'kg07-repeat-no': 'NO',
  'kg07-speak-of': 'OF',
  'kg07-match-so': 'SO',
  'kg07-missing-to': 'TO',
  'kg07-identify-we': 'WE',
} as const

const KG_LEVEL7_PREVIEW_SCRIPTS: Record<string, string> = {
  'kg07-greeting': 'Hello children! Welcome to the Two-Letter Words garden. I am Miss Julie. Let’s learn together!',
  'kg07-stage-first': 'Let us learn the first letter. Listen carefully and say the letter.',
  'kg07-stage-second': 'Now learn the second letter. Listen carefully and say the letter.',
  ...LEVEL7_STAGE_NARRATION,
  'kg07-teach-my': 'Hello children! Today we are learning a new word. This word is MY. Listen carefully. MY.',
  'kg07-explain-my': 'MY tells us that something belongs to me. This is MY book!',
  'kg07-prompt-my': 'Very good! Now you tell me. Can you say MY?',
  'kg07-teach-no': 'Hello children! Today we are learning a new word. This word is NO. Listen carefully. NO.',
  'kg07-explain-no': 'NO is a word we use when we do not want something. We can say, NO, thank you.',
  'kg07-prompt-no': 'Very good! Now you tell me. Can you say NO?',
  'kg07-teach-of': 'Hello children! Today we are learning a new word. This word is OF. Listen carefully. OF.',
  'kg07-explain-of': 'OF joins words to tell us about something. A cup OF tea!',
  'kg07-prompt-of': 'Very good! Now you tell me. Can you say OF?',
  'kg07-teach-so': 'Hello children! Today we are learning a new word. This word is SO. Listen carefully. SO.',
  'kg07-explain-so': 'SO can tell us how someone feels. I am SO happy!',
  'kg07-prompt-so': 'Very good! Now you tell me. Can you say SO?',
  'kg07-teach-to': 'Hello children! Today we are learning a new word. This word is TO. Listen carefully. TO.',
  'kg07-explain-to': 'TO can show where someone is going. We go TO school.',
  'kg07-prompt-to': 'Very good! Now you tell me. Can you say TO?',
  'kg07-teach-we': 'Hello children! Today we are learning a new word. This word is WE. Listen carefully. WE.',
  'kg07-explain-we': 'WE means you and I together. WE play together!',
  'kg07-prompt-we': 'Very good! Now you tell me. Can you say WE?',
  'kg07-correct': 'Excellent! Very well done!',
  'kg07-retry': "That's okay! Let's try again.",
  'kg07-language-switch': "Of course! I'll teach you in English. Let's try this one again.",
  ...Object.fromEntries(
    Object.values(KG_LEVEL7_PREVIEW_ACTIVITY_WORDS).flatMap((word) =>
      (['first-letter', 'second-letter', 'whole-word'] as const).map((stage) => [
        `kg07-help-${word.toLowerCase()}-${stage}`,
        `Let's learn ${word} together. Listen carefully, then say ${stage === 'first-letter'
          ? word.slice(0, 1)
          : stage === 'second-letter' ? word.slice(1, 2) : word}.`,
      ]),
    ),
  ),
}

const KG_LEVEL7_PREVIEW_WORD_TRANSLATIONS = {
  MY: {
    'hi-IN': 'MY का मतलब है कि कोई चीज़ मेरी है। यह MY किताब है।',
    'mr-IN': 'MY म्हणजे एखादी वस्तू माझी आहे. हे MY पुस्तक आहे.',
  },
  NO: {
    'hi-IN': 'NO का इस्तेमाल तब करते हैं जब हमें कोई चीज़ नहीं चाहिए। हम प्यार से कह सकते हैं, NO, thank you.',
    'mr-IN': 'NO म्हणजे आपल्याला एखादी गोष्ट नको आहे. आपण प्रेमाने म्हणू शकतो, NO, thank you.',
  },
  OF: {
    'hi-IN': 'OF शब्द दो शब्दों को जोड़ता है। एक कप OF चाय।',
    'mr-IN': 'OF हा शब्द दोन शब्द जोडतो. एक कप OF चहा.',
  },
  SO: {
    'hi-IN': 'SO शब्द भावना बताने में मदद करता है। मैं SO खुश हूँ।',
    'mr-IN': 'SO आपल्या भावना सांगायला मदत करतो. मी SO आनंदी आहे.',
  },
  TO: {
    'hi-IN': 'TO शब्द बताता है कि कोई कहाँ जा रहा है। हम TO school जाते हैं।',
    'mr-IN': 'TO शब्द आपण कुठे जात आहोत हे सांगतो. आपण TO school जातो.',
  },
  WE: {
    'hi-IN': 'WE का मतलब है तुम और मैं साथ में। WE साथ खेलते हैं।',
    'mr-IN': 'WE म्हणजे तू आणि मी मिळून. WE एकत्र खेळतो.',
  },
} as const

type Level7PreviewLanguage = 'en-IN' | 'hi-IN' | 'mr-IN'

function localizedLevel7PreviewScript(id: string, language: Level7PreviewLanguage): string | null {
  const english = KG_LEVEL7_PREVIEW_SCRIPTS[id]
  if (!english) return null
  if (language === 'en-IN') return english
  if (id === 'kg07-language-switch') {
    return language === 'hi-IN'
      ? 'ज़रूर! अब मैं तुम्हें हिंदी में सिखाऊँगी। चलो फिर से कोशिश करें।'
      : 'नक्की! आता मी तुम्हाला मराठीत शिकवेन. चला पुन्हा प्रयत्न करूया.'
  }
  if (id === 'kg07-greeting') {
    return language === 'hi-IN'
      ? 'नमस्ते बच्चों! दो अक्षर वाले शब्दों के बगीचे में आपका स्वागत है। मैं मिस जूली हूँ। चलो साथ में सीखें!'
      : 'नमस्कार मुलांनो! दोन अक्षरी शब्दांच्या बागेत तुमचे स्वागत आहे. मी मिस जुली आहे. चला, आपण एकत्र शिकूया!'
  }
  if (id === 'kg07-correct') {
    return language === 'hi-IN' ? 'शाबाश! बहुत बढ़िया।' : 'शाब्बास! खूप छान!'
  }
  if (id === 'kg07-retry') {
    return language === 'hi-IN'
      ? 'कोई बात नहीं! चलो एक बार फिर कोशिश करते हैं।'
      : 'काही हरकत नाही! चला, पुन्हा एकदा प्रयत्न करूया.'
  }

  const stage = /^kg07-stage-(first|second)-([a-z]+)$/.exec(id)
  if (stage) {
    const word = Object.values(KG_LEVEL7_PREVIEW_ACTIVITY_WORDS)
      .find((candidate) => candidate.toLowerCase() === stage[2])
    if (!word) return null
    const letter = stage[1] === 'first' ? word.slice(0, 1) : word.slice(1, 2)
    const name = ({
      M: language === 'hi-IN' ? 'एम' : 'एम',
      Y: language === 'hi-IN' ? 'वाई' : 'वाय',
      N: 'एन',
      O: 'ओ',
      F: 'एफ',
      S: 'एस',
      T: 'टी',
      W: 'डब्ल्यू',
      E: 'ई',
    } as Record<string, string>)[letter]
    if (!name) return null
    const ordinal = language === 'hi-IN'
      ? stage[1] === 'first' ? 'पहला' : 'दूसरा'
      : stage[1] === 'first' ? 'पहिले' : 'दुसरे'
    const instruction = language === 'hi-IN'
      ? `${ordinal} अक्षर ${name} है। ध्यान से सुनो, फिर बोलो। Say ${letter}.`
      : `${ordinal} अक्षर ${name} आहे. लक्ष देऊन ऐका आणि मग बोला. Say ${letter}.`
    return instruction
  }

  if (id === 'kg07-stage-first') {
    return language === 'hi-IN'
      ? 'पहला अक्षर सीखते हैं। ध्यान से सुनो और दोहराओ।'
      : 'पहिले अक्षर शिकूया. लक्ष देऊन ऐका आणि पुन्हा बोला.'
  }
  if (id === 'kg07-stage-second') {
    return language === 'hi-IN'
      ? 'अब दूसरा अक्षर सीखते हैं। ध्यान से सुनो और दोहराओ।'
      : 'आता दुसरे अक्षर शिकूया. लक्ष देऊन ऐका आणि पुन्हा बोला.'
  }

  const helpScript = /^kg07-help-([a-z]+)-(first-letter|second-letter|whole-word)$/.exec(id)
  if (helpScript) {
    const word = Object.values(KG_LEVEL7_PREVIEW_ACTIVITY_WORDS)
      .find((candidate) => candidate.toLowerCase() === helpScript[1])
    if (!word) return null
    const target = helpScript[2] === 'first-letter'
      ? word.slice(0, 1)
      : helpScript[2] === 'second-letter' ? word.slice(1, 2) : word
    const meaning = KG_LEVEL7_PREVIEW_WORD_TRANSLATIONS[word as keyof typeof KG_LEVEL7_PREVIEW_WORD_TRANSLATIONS][language]
    return language === 'hi-IN'
      ? `कोई बात नहीं! ${meaning} ध्यान से सुनो। अब बोलो। Say ${target}.`
      : `काही हरकत नाही! ${meaning} लक्ष देऊन ऐका. आता बोला. Say ${target}.`
  }

  const wordScript = /^kg07-(teach|explain|prompt)-([a-z]+)$/.exec(id)
  if (!wordScript) return null
  const word = Object.keys(KG_LEVEL7_PREVIEW_WORD_TRANSLATIONS)
    .find((candidate) => candidate.toLowerCase() === wordScript[2])
  if (!word) return null
  const details = KG_LEVEL7_PREVIEW_WORD_TRANSLATIONS[word as keyof typeof KG_LEVEL7_PREVIEW_WORD_TRANSLATIONS][language]
  if (wordScript[1] === 'teach') {
    return language === 'hi-IN'
      ? `आज हम दो अक्षर वाला अंग्रेज़ी शब्द सीखेंगे। यह शब्द ${word} है। ध्यान से सुनो। Say ${word}.`
      : `आज आपण दोन अक्षरी इंग्रजी शब्द शिकणार आहोत. हा शब्द ${word} आहे. लक्ष देऊन ऐका. Say ${word}.`
  }
  if (wordScript[1] === 'explain') return `${details} Say ${word}.`
  return language === 'hi-IN'
    ? `बहुत अच्छा! अब तुम बोलो। Say ${word}.`
    : `खूप छान! आता तुम्ही बोला. Say ${word}.`
}

function level7PreviewAudioRequest(id: string): { text: string; language: Level7PreviewLanguage } | null {
  const localized = /^(.*)-(en-IN|hi-IN|mr-IN)$/.exec(id)
  const baseId = localized ? localized[1] : id
  const language = localized ? localized[2] as Level7PreviewLanguage : 'en-IN'
  const text = localizedLevel7PreviewScript(baseId, language)
  return text ? { text, language } : null
}

function isLevel7SupportRequest(transcript: string): boolean {
  const raw = transcript.toLowerCase().replace(/[।,!?]/g, ' ')
  const romanized = raw.replace(/[^\p{L}\p{M}\s]/gu, ' ').replace(/\s+/g, ' ').trim()
  return /(?:समझ|समझा|समझी).*(?:नहीं|नही)|(?:नहीं|नही).*(?:समझ)/u.test(raw) ||
    /(?:समज|समजलं|समजले|समजत).*(?:नाही|नाय)|(?:नाही|नाय).*(?:समज)/u.test(raw) ||
    /\b(?:samajh|samaj|samjha|samajla|samajle|samjat)\b.*\b(?:nahi|nahin|nai)\b/.test(romanized) ||
    /\b(?:nahi|nahin|nai)\b.*\b(?:samajh|samaj|samjha|samajla|samajle|samjat)\b/.test(romanized) ||
    /\b(?:i do not understand|i don't understand|dont understand|don't understand)\b/.test(romanized)
}

function detectLevel7LanguageSwitch(transcript: string): Level7PreviewLanguage | null {
  const spoken = transcript.toLowerCase().replace(/[।,!?]/g, ' ')
    .replace(/[^\p{L}\p{M}\s]/gu, ' ').replace(/\s+/g, ' ').trim()
  const englishRequest = /\b(?:teach|speak|talk|explain|switch|change|use|want|prefer|learn)\b/.test(spoken) ||
    /\b(?:sikhao|sikha|shikva|shika|padhao|padhai|batao|bolo|bolna|samjhao|samjha)\b/.test(spoken) ||
    /(?:सिख|पढ़ा|बोल|समझ|शिकव|शिक|समजाव)/u.test(spoken)
  if (!englishRequest) return null
  if (/\b(?:english|angrezi|ingraji|inglish)\b|(?:अंग्रेज़ी|अंग्रेजी|इंग्रजी|इंग्लिश)/u.test(spoken)) return 'en-IN'
  if (/\b(?:hindi)\b|(?:हिंदी|हिन्दी)/u.test(spoken)) return 'hi-IN'
  if (/\b(?:marathi)\b|(?:मराठी)/u.test(spoken)) return 'mr-IN'
  return null
}

async function studentContext(req: Request) {
  if (req.auth?.role !== 'STUDENT') throw ApiError.forbidden('Student login required')
  const student = await Student.findById(req.auth.id).select('grade status schoolId kgAlphabetPilotEnabled')
  const schoolMatchesToken = Boolean(student && student.schoolId.toString() === req.auth.schoolId)
  const legacyPilotEligible = Boolean(student && isAuthorizedKGPilotStudent({
    id: student._id.toString(), grade: student.grade, status: student.status,
  }))
  const pilotEligible = Boolean(student && isAuthorizedKGAlphabetStudent({
    id: student._id.toString(), grade: student.grade, status: student.status,
    kgAlphabetPilotEnabled: student.kgAlphabetPilotEnabled,
  }))
  if (!student || !schoolMatchesToken || !pilotEligible) {
    logger.warn('KG alphabet student access denied', {
      studentRecordFound: Boolean(student),
      studentRecordMatchesSession: Boolean(student && student._id.toString() === req.auth.id),
      schoolMatchesToken,
      gradeIsZero: student?.grade === 0,
      statusIsActive: student?.status === 'active',
      pilotFlagIsTrue: student?.kgAlphabetPilotEnabled === true,
      legacyPilotEligible,
    })
    throw ApiError.forbidden('KG Level 1 is not enabled for this student. Ask your school administrator to enable the ABCD pilot in Students.')
  }
  return student
}

async function ensureState(req: Request) {
  const student = await studentContext(req)
  const state = await KGAlphabetProgress.findOneAndUpdate(
    // studentId is the model's unique key. Older progress rows can retain a
    // previous schoolId, so including schoolId in an upsert filter makes Mongo
    // try to insert a second row and fail with E11000 instead of loading it.
    { studentId: student._id },
    {
      $set: { schoolId: student.schoolId },
      $setOnInsert: {
        studentId: student._id,
        version: KG_ALPHABET_VERSION,
        currentLevel: 1,
        unlockedLevels: [1],
        completedLevels: [],
        levelProgress: [2, 3, 4, 5].map((level) => ({ level, currentIndex: 0 })),
        currentIndex: 0,
        introSeen: false,
      },
    },
    { upsert: true, new: true, runValidators: true },
  )
  if (!state) throw ApiError.internal('Unable to load KG progress')
  if (state.currentIndex === 8 && !state.completedLevels.includes(1)) {
    await KGAlphabetProgress.updateOne(
      { _id: state._id, schoolId: student.schoolId, currentIndex: 8, completedLevels: { $ne: 1 } },
      { $set: { currentLevel: 1 }, $addToSet: { completedLevels: 1 } },
    )
  }
  for (const level of [2, 3, 4, 5]) {
    if (!state.levelProgress.some((item) => item.level === level)) {
      await KGAlphabetProgress.updateOne(
        { _id: state._id, 'levelProgress.level': { $ne: level } },
        { $addToSet: { levelProgress: { level, currentIndex: 0 } } },
      )
    }
  }
  const normalizedState = await KGAlphabetProgress.findById(state._id)
  if (!normalizedState) throw ApiError.internal('Unable to load KG progress')
  // Phase 2B: repair already-completed KG1 records written before Phase 1
  // rewards/homework existed. No replays, extra XP or cross-student writes.
  // Keep KGAlphabetProgress canonical rather than creating invalid generic
  // Progress rows without a published CurriculumClass/Level relationship.
  if (normalizedState.currentIndex === 8 && (normalizedState.xp < 100 || normalizedState.stars < 3 ||
      normalizedState.homeworkStatus === 'not-assigned' || !normalizedState.homeworkAssignedAt || !normalizedState.completedAt)) {
    const finalActivityId = activityAt(7)?.id
    const finalAttempt = finalActivityId ? await KGAlphabetAttempt.findOne({
      studentId: student._id, schoolId: student.schoolId,
      activityId: finalActivityId, outcome: 'correct', replay: false,
    }).select('createdAt').sort({ createdAt: 1 }).lean() : null
    const recordedAt = finalAttempt?.createdAt || normalizedState.completedAt || normalizedState.updatedAt || new Date()
    const set: Record<string, unknown> = {}
    if (normalizedState.homeworkStatus === 'not-assigned') set.homeworkStatus = 'pending'
    if (!normalizedState.homeworkAssignedAt) set.homeworkAssignedAt = recordedAt
    // Only claim a lesson-completion timestamp when supported by a saved
    // successful final answer. Do not fabricate historical completion times.
    if (!normalizedState.completedAt && finalAttempt?.createdAt) set.completedAt = finalAttempt.createdAt
    const refreshed = await KGAlphabetProgress.findOneAndUpdate(
      { _id: normalizedState._id, schoolId: student.schoolId, currentIndex: 8 },
      { $max: { xp: 100, stars: 3 }, ...(Object.keys(set).length ? { $set: set } : {}) },
      { new: true, runValidators: true },
    )
    if (refreshed) return { student, state: refreshed }
  }
  return { student, state: normalizedState }
}

function presentState(state: {
  currentIndex: number; currentLevel?: number; unlockedLevels?: number[]; completedLevels?: number[]
  levelProgress?: Array<{ level: number; currentIndex: number; completedAt?: Date }>
  introSeen: boolean; completedAt?: Date; xp?: number; stars?: number; homeworkStatus?: string
  homeworkAssignedAt?: Date; homeworkCompletedAt?: Date; pronunciationNeedsPractice?: string[]
}) {
  const index = state.currentIndex
  const recordedCompletedLevels = new Set(state.completedLevels || [])
  const level1Completed = index === 8 || Boolean(state.completedAt)
  if (level1Completed) recordedCompletedLevels.add(1)
  const completedLevels = [...recordedCompletedLevels]
    .filter((level) => STUDENT_READY_KG_LEVELS.some((playable) => playable === level))
  const unlockedLevels = (state.unlockedLevels || [1])
    .filter((level) => STUDENT_READY_KG_LEVELS.some((playable) => playable === level))
  for (const completedLevel of completedLevels) {
    if (!unlockedLevels.includes(completedLevel)) unlockedLevels.push(completedLevel)
  }
  const nextIncompleteLevel = [...STUDENT_READY_KG_LEVELS].sort((a, b) => a - b)
    .find((level) => !completedLevels.includes(level)) ?? null
  const levelProgress = [1, 2, 3, 4, 5].map((level) => {
    const progress = level === 1 ? null : state.levelProgress?.find((item) => item.level === level)
    const currentIndex = level === 1 ? index : progress?.currentIndex || 0
    const totalActivities = level === 1 ? 8 : lettersForLevel(level as KGLevelNumber).length
    const playable = STUDENT_READY_KG_LEVELS.some((readyLevel) => readyLevel === level)
    const completed = level === 1 ? level1Completed : completedLevels.includes(level)
    const unlocked = playable && (unlockedLevels.includes(level) || completed)
    const status = level === 1
      ? !playable ? 'locked' : completed ? 'completed' : currentIndex > 0 ? 'in_progress' : 'available'
      : kgLevelStatus({
        level: level as KGLevelNumber,
        playable,
        unlocked,
        completed,
        current: nextIncompleteLevel === level,
        currentIndex,
      })
    return {
      level,
      currentIndex,
      totalActivities,
      completed,
      completedAt: level === 1 ? state.completedAt || null : progress?.completedAt || null,
      unlocked,
      status,
    }
  })
  return {
    version: KG_ALPHABET_VERSION,
    level: 1,
    currentLevel: nextIncompleteLevel,
    nextIncompleteLevel,
    studentPlayableLevels: [...STUDENT_READY_KG_LEVELS],
    unlockedLevels,
    completedLevels,
    levels: levelProgress,
    title: 'ABCD Picture Garden',
    currentIndex: index,
    totalActivities: 8,
    audioVersion: KG_AUDIO_VERSION,
    introSeen: state.introSeen,
    completed: level1Completed,
    fallbackAvailable: false,
    pronunciationNeedsPractice: state.pronunciationNeedsPractice || [],
    completedAt: state.completedAt || null,
    xp: state.xp ?? 0,
    stars: state.stars ?? 0,
    homework: { id: 'kg-abcd-picture-homework-v1', audioId: 'homework-abcd', text: AUDIO_LINES['homework-abcd'], status: state.homeworkStatus || 'not-assigned', assignedAt: state.homeworkAssignedAt || null, completedAt: state.homeworkCompletedAt || null },
    level2Unlocked: index === 8,
    // The student Level 2 pilot is available after the authoritative KG1
    // completion gate used by /api/kg-level2/state.
    level2Available: index === 8,
    letters: LETTERS,
    activity: activityAt(index),
    audio: Object.fromEntries(AUDIO_IDS.map((id) => [id, {
      text: AUDIO_LINES[id],
      kind: AUDIO_MANIFEST.find((clip) => clip.id === id)!.kind,
      url: `/kg-alphabet/audio/${KG_AUDIO_VERSION}/${id}`,
    }])),
  }
}

/** Once two speaking attempts fail, let the learner demonstrate comprehension.
 * This never certifies speaking mastery, and the count is trusted server-side.
 */
async function canUsePictureSupport(studentId: Types.ObjectId, schoolId: Types.ObjectId, currentIndex: number): Promise<boolean> {
  const activity = activityAt(currentIndex)
  if (!activity || activity.mode !== 'speak') return false
  const failures = await KGAlphabetAttempt.countDocuments({ studentId, schoolId, activityId: activity.id,
    mode: 'speak', replay: false, outcome: { $in: ['incorrect', 'unclear', 'supported'] } })
  return failures >= 2
}

function validateSubmissionId(value: unknown): string {
  if (typeof value !== 'string' || !/^[a-zA-Z0-9_-]{12,80}$/.test(value)) throw ApiError.badRequest('Invalid submission ID')
  return value
}

function feedbackFor(outcome: string, reason?: string, letter?: typeof LETTERS[number]['letter'], mode?: 'speak' | 'touch'): AudioId {
  if (reason === 'silence') return 'silence'
  if (outcome === 'supported' && mode === 'touch') return 'picture-support'
  if (outcome === 'supported' && letter) return `bridge-${letter.toLowerCase()}` as AudioId
  if (outcome === 'correct') return 'great'
  if (mode === 'speak' && letter) return `model-${letter.toLowerCase()}` as AudioId
  return outcome === 'incorrect' ? 'try-again' : 'repeat'
}

/** Feedback text is a reviewed server-owned line spoken by the live Priya service. */
function spokenFeedback(input: { letter: typeof LETTERS[number]['letter']; mode: 'speak' | 'touch'; outcome: string; noSpeech?: boolean }) {
  const id = feedbackFor(input.outcome, input.noSpeech ? 'silence' : undefined, input.letter, input.mode)
  return { feedbackText: AUDIO_LINES[id], feedbackAudioBase64: null, feedbackVoice: 'dynamic_tts', feedbackSource: 'reviewed' }
}

async function sendKGVoice(res: Response, text: string) {
  const safeText = text.trim()
  if (!safeText || safeText.length > 320) throw ApiError.badRequest('KG voice line is invalid')
  // Prepare the exact canonical teacher prompt once. Priya 8001 is FIRST
  // for KG letter instruction; when local voice is slow/offline, Azure
  // generates the same sentence. No user-controlled TTS text reaches here.
  try {
    const priya = await new PythonVoiceProvider().synthesize(safeText)
    const bytes = priya.audioBase64 ? Buffer.from(priya.audioBase64, 'base64') : Buffer.alloc(0)
    const type = priya.contentType?.trim() || ''
    if (!priya.available || bytes.length < 256 || bytes.length > 8 * 1024 * 1024 ||
        !/^audio\/[a-z0-9.+-]+(?:\s*;.*)?$/i.test(type)) {
      throw new Error('Invalid Priya audio payload')
    }
    res.setHeader('Content-Type', type)
    res.setHeader('Content-Length', String(bytes.length))
    res.setHeader('Cache-Control', 'private, no-store')
    res.setHeader('X-Content-Type-Options', 'nosniff')
    res.setHeader('X-Voice-Provider', 'python-priya')
    return res.send(bytes)
  } catch (error) {
    console.warn('KG1_PRIYA_TEACHING_FALLBACK_AZURE', {
      reason: error instanceof Error ? error.name : 'upstream',
    })
  }

  // User-verified in local backend with kg-apple.mp3. Fallback never
  // changes correct answers, progress or the mandatory full-video ticket.
  try {
    const azure = await new AzureVoiceProvider().synthesizeUncached(safeText)
    if (azure.audio.length < 256) throw new Error('Azure returned no playable audio')
    res.setHeader('Content-Type', azure.contentType)
    res.setHeader('Content-Length', String(azure.audio.length))
    res.setHeader('Cache-Control', 'private, no-store')
    res.setHeader('X-Content-Type-Options', 'nosniff')
    res.setHeader('X-Voice-Provider', 'azure-fallback')
    return res.send(azure.audio)
  } catch (error) {
    console.warn('KG1_TEACHING_VOICE_UNAVAILABLE', {
      reason: error instanceof Error ? error.name : 'upstream',
    })
    throw new ApiError(503, 'TTS_SERVICE_UNAVAILABLE',
      'Miss Julie voice is temporarily unavailable.', { retryable: true })
  }
}

/**
 * A recorded attempt can still have its initial Qwen feedback in flight.
 * While its submission lease is active, do not serve speculative text/audio
 * or mint a receipt that can disagree with the final teacher sentence.
 *
 * After a process crash (expired/absent lease), one backend request
 * atomically freezes a deterministic fallback on that recorded attempt.
 * Whichever line wins the Mongo compare-and-set is used for every retry.
 */
async function frozenKGFeedback(attempt: IKGAlphabetAttempt): Promise<string> {
  if (attempt.feedbackText) return attempt.feedbackText
  const identity = { studentId: attempt.studentId, schoolId: attempt.schoolId, submissionId: attempt.submissionId }
  const pending = await KGAlphabetSubmission.exists({ ...identity, expiresAt: { $gt: new Date() } })
  if (pending) {
    throw new ApiError(409, 'CONFLICT', 'Miss Julie is finishing this answer. Retry shortly.', { retryable: true })
  }
  const fallback = safeKGFeedback({
    letter: attempt.letter as typeof LETTERS[number]['letter'],
    mode: attempt.mode, outcome: attempt.outcome,
    transcript: attempt.transcript, selected: attempt.selected,
    noSpeech: attempt.recognitionReason === 'silence',
    languageCode: attempt.feedbackLanguageCode || attempt.languageCode,
  })
  const updated = await KGAlphabetAttempt.findOneAndUpdate(
    { ...identity, feedbackText: { $exists: false } },
    { $set: { feedbackText: fallback } },
    { new: true },
  ).select('feedbackText').lean()
  if (updated?.feedbackText) return updated.feedbackText
  const recorded = await KGAlphabetAttempt.findOne(identity).select('feedbackText').lean()
  if (recorded?.feedbackText) return recorded.feedbackText
  throw ApiError.internal('KG feedback is not yet ready')
}

// Timing is for finding the slow step. Only durations and labels are logged, never what a child said.
const timingOptions = () => ({ enabled: process.env.KG_TURN_TIMING_LOG !== 'false', slowMs: parseSlowTurnMs(process.env.KG_SLOW_TURN_MS) })

async function kgDynamicFeedback(input: { letter: typeof LETTERS[number]['letter']; mode: 'speak' | 'touch'; outcome: 'correct' | 'incorrect' | 'unclear' | 'supported'; transcript?: string; selected?: string; noSpeech?: boolean; languageCode?: 'en-IN' | 'hi-IN' | 'mr-IN' }, timer?: TurnTimer) {
  const coached = timer ? await timer.time('feedback', () => KGQwenFeedbackService.compose(input)) : await KGQwenFeedbackService.compose(input)
  timer?.note('feedbackSource', coached.source)
  return { feedbackText: coached.text, feedbackAudioBase64: null, feedbackVoice: 'azure' as const }
}

async function sendKGAzure(res: Response, text: string, turn: KGFeedbackAudioTurn, onAudioReady?: () => void) {
  // Azure exclusively voices live feedback. If it fails, preserve the saved
  // turn for retry; never substitute Priya or mark the attempt heard.
  // Fixed lines are served from memory after the first child needs them; wording and voices are unchanged.
  const startedAt = Date.now()
  let azure: Awaited<ReturnType<typeof KGFeedbackAudioService.synthesize>> = null
  try {
    azure = await KGFeedbackAudioService.synthesize(text, turn)
  } catch (error) {
    console.warn('KG1_FEEDBACK_AZURE_FAILED', {
      reason: error instanceof Error ? error.name : 'upstream-error',
    })
  }
  if (!azure?.audio.length) console.warn('KG1_FEEDBACK_AZURE_FAILED', { reason: 'no-audio' })
  if (azure?.audio.length) {
    onAudioReady?.()
    res.setHeader('Content-Type', azure.contentType)
    res.setHeader('Content-Length', String(azure.audio.length))
    res.setHeader('Cache-Control', 'private, no-store')
    res.setHeader('X-Voice-Provider', 'azure')
    // Visible in the browser network panel and load tests: how long the voice took and where it came from.
    res.setHeader('Server-Timing', `tts;dur=${Date.now() - startedAt};desc="${azure.source}"`)
    return res.send(azure.audio)
  }

  throw ApiError.provider('KG_FEEDBACK_AUDIO_UNAVAILABLE')
}

function s3ErrorDetails(error: unknown) {
  const value = error && typeof error === 'object' ? error as {
    name?: string; Code?: string; code?: string; $metadata?: { httpStatusCode?: number }
  } : {}
  return { status: value.$metadata?.httpStatusCode, code: value.name || value.Code || value.code || 'UnknownS3Error' }
}

async function getApprovedStaticClip(id: AudioId): Promise<Buffer> {
  const key = audioKey(id)
  try {
    const audio = await getKGStaticAudio(key)
    if (!audio) {
      throw new ApiError(404, 'KG_AUDIO_MISSING', `Approved curriculum audio is missing from S3: ${key}`, {
        s3Key: key, storageCode: 'NoSuchKey', retryable: false,
      })
    }
    return audio
  } catch (error) {
    if (error instanceof ApiError) throw error
    const details = s3ErrorDetails(error)
    if (details.status === 404 || ['NoSuchKey', 'NotFound'].includes(details.code)) {
      throw new ApiError(404, 'KG_AUDIO_MISSING', `Approved curriculum audio is missing from S3: ${key}`, {
        s3Key: key, storageCode: details.code, retryable: false,
      })
    }
    if (details.status === 403 || ['AccessDenied', 'AllAccessDisabled', 'Forbidden'].includes(details.code)) {
      throw new ApiError(502, 'KG_AUDIO_STORAGE_ACCESS_DENIED', `S3 denied access to approved curriculum audio: ${key}`, {
        s3Key: key, storageCode: details.code, status: details.status, retryable: false,
      })
    }
    throw new ApiError(503, 'KG_AUDIO_STORAGE_UNAVAILABLE', `S3 could not serve approved curriculum audio: ${key}`, {
      s3Key: key, storageCode: details.code, status: details.status, retryable: true,
    })
  }
}

async function sendManifestAudio(res: Response, id: AudioId, options: { preview?: boolean; ifNoneMatch?: string } = {}) {
  const line = AUDIO_MANIFEST.find((clip) => clip.id === id)
  if (!line) throw ApiError.notFound('Audio clip not found')
  if (line.kind === 'dynamic_tts') return sendKGVoice(res, line.text)

  // Opt-in, SERVER-OWNED fixed lesson narration only. Existing KG S3 and
  // fallback behavior remains identical unless explicitly enabled.
  // No student transcript, Qwen response or feedback audio enters this cache.
  if (process.env.TALKORA_KG_FIXED_NARRATION_CACHE === 'true') {
    const result = await getKGAzureNarrationAudio({ level: 1, id, text: line.text })
    if (result.audio.length > 2 * 1024 * 1024 ||
        !hasExpectedAudioHeader(result.audio, result.contentType)) {
      throw ApiError.provider('KG_STATIC_TTS_INVALID')
    }
    const etag = `"${createHash('sha256').update(result.audio).digest('hex')}"`
    res.setHeader('Content-Type', result.contentType)
    res.setHeader('Content-Length', String(result.audio.length))
    res.setHeader('Cache-Control', 'private, no-store')
    res.setHeader('Vary', 'Authorization')
    res.setHeader('ETag', etag)
    res.setHeader('X-Content-Type-Options', 'nosniff')
    res.setHeader('X-Talkora-Cache', result.source.toUpperCase())
    // Only the actual full-video ticket endpoint can record intro completion.
    // An audio 304 is a transport optimization, never a progress write.
    if (!options.preview && options.ifNoneMatch === etag) return res.status(304).end()
    return res.send(result.audio)
  }

  let audio: Buffer
  try {
    audio = await getApprovedStaticClip(id)
  } catch (error) {
    // The full lesson must not dead-end because a *fixed, reviewed* S3 cue
    // is temporarily missing. Generate exactly its canonical manifest text
    // with Azure, without inventing content or writing unreviewed audio
    // into immutable S3 keys. AccessDenied stays a hard failure.
    if (!(error instanceof ApiError) ||
        !['KG_AUDIO_MISSING', 'KG_AUDIO_STORAGE_UNAVAILABLE'].includes(error.code)) throw error
    console.warn('KG_STATIC_S3_AZURE_FALLBACK', { audioId: id, reason: error.code })
    const replacement = await new AzureVoiceProvider().synthesizeUncached(line.text)
    if (replacement.audio.length > 2 * 1024 * 1024 ||
        !hasExpectedAudioHeader(replacement.audio, replacement.contentType)) {
      throw ApiError.provider('KG_STATIC_TTS_INVALID')
    }
    res.setHeader('Content-Type', replacement.contentType)
    res.setHeader('Content-Length', String(replacement.audio.length))
    res.setHeader('Cache-Control', 'private, no-store')
    res.setHeader('X-Content-Type-Options', 'nosniff')
    res.setHeader('X-Voice-Provider', 'azure-static-fallback')
    return res.send(replacement.audio)
  }
  const etag = `"${createHash('sha256').update(audio).digest('hex')}"`
  res.setHeader('Content-Type', 'audio/mpeg')
  res.setHeader('Content-Length', String(audio.length))
  res.setHeader('Content-Disposition', `inline; filename="${id}.mp3"`)
  res.setHeader('Cache-Control', options.preview ? 'private, no-store' : 'private, max-age=31536000, immutable')
  res.setHeader('Vary', 'Authorization')
  res.setHeader('ETag', etag)
  res.setHeader('X-Content-Type-Options', 'nosniff')
  if (!options.preview && options.ifNoneMatch === etag) return res.status(304).end()
  res.send(audio)
}

function validatedAudioId(req: Request): AudioId {
  const id = req.params.id as AudioId
  if (req.params.version !== KG_AUDIO_VERSION || !AUDIO_IDS.includes(id)) throw ApiError.notFound('Audio clip not found')
  return id
}

/** Audio validation shared by student submissions and teacher preview; never accept a transcript as trusted grading input. */
type KGPreviewOutcome = {
  activity: NonNullable<ReturnType<typeof activityAt>>
  outcome: 'correct' | 'incorrect' | 'unclear' | 'supported'
  selected?: string
  transcript?: string
  noSpeech?: boolean
}

async function previewOutcome(input: Record<string, unknown>): Promise<KGPreviewOutcome> {
  const activityId = String(input.activityId || '')
  const activityIndex = Array.from({ length: 8 }, (_, i) => i).find((i) => activityAt(i)?.id === activityId)
  if (activityIndex === undefined) throw ApiError.badRequest('Unknown KG activity')
  const activity = activityAt(activityIndex)!
  if (activity.mode === 'touch' || (activity.mode === 'speak' && input.assistedPicture === true)) {
    const selected = String(input.selected || '').toLowerCase().trim().slice(0, 20)
    if (!LETTERS.some((letter) => letter.word === selected)) throw ApiError.badRequest('Choose one of the four pictures')
    const outcome = LETTERS.find((item) => item.letter === activity.letter)?.word === selected ? 'correct' as const : 'incorrect' as const
    return { activity, outcome: activity.mode === 'speak' && outcome === 'correct' ? 'supported' : outcome, selected }
  }
  const durationMs = Number(input.durationMs)
  if (!Number.isFinite(durationMs) || durationMs < 250 || durationMs > 12000) throw ApiError.badRequest('Recording duration must be 0.25–12 seconds')
  if (input.noSpeech === true) return { activity, outcome: 'unclear' as const, noSpeech: true }
  const mimeType = String(input.mimeType || '')
  const audioBase64 = input.audioBase64
  if (!isSupportedVoiceAudioMimeType(mimeType) || typeof audioBase64 !== 'string' || audioBase64.length < 128 || audioBase64.length > 11_000_000 || !/^[A-Za-z0-9+/]+={0,2}$/.test(audioBase64)) {
    throw ApiError.badRequest('A valid short microphone recording is required')
  }
  const stt = await KGSpeechService.transcribe({ audioBase64, mimeType, durationMs })
  if (!stt.available) throw ApiError.provider('Speech recognition is temporarily unavailable')
  const transcript = String(stt.transcript || '').slice(0, 240)
  const confidence = 'confidence' in stt ? stt.confidence : undefined
  let outcome = gradeKGTranscription({
    transcript, letter: activity.letter,
    uncertain: 'uncertain' in stt && stt.uncertain === true,
    confidence: typeof confidence === 'number' ? confidence : undefined,
  })
  const teaching = classifyKGTeachingTurn({ level: 1, letter: activity.letter,
    transcript, outcome, uncertain: 'uncertain' in stt && stt.uncertain === true })
  if (outcome === 'incorrect' && teaching.kind === 'translation_hi_mr' &&
    !(typeof confidence === 'number' && confidence < 0.5)) outcome = 'supported'
  return { activity, outcome, transcript }
}

function level7PreviewStageTarget(expectedWord: string, stage: unknown): string {
  if (stage === 'first-letter') return expectedWord.slice(0, 1)
  if (stage === 'second-letter') return expectedWord.slice(1, 2)
  return expectedWord
}

async function previewLevel7Outcome(input: Record<string, unknown>) {
  const activityId = String(input.activityId || '')
  if (!Object.prototype.hasOwnProperty.call(KG_LEVEL7_PREVIEW_ACTIVITY_WORDS, activityId)) {
    throw ApiError.badRequest('Unknown KG Level 7 preview activity')
  }
  const expectedWord = KG_LEVEL7_PREVIEW_ACTIVITY_WORDS[activityId as keyof typeof KG_LEVEL7_PREVIEW_ACTIVITY_WORDS]
  const stage = input.stage
  if (stage !== undefined && stage !== 'first-letter' && stage !== 'second-letter' && stage !== 'whole-word') {
    throw ApiError.badRequest('Invalid Level 7 word stage')
  }
  const wordStage = stage === 'first-letter' || stage === 'second-letter' ? stage : 'whole-word'
  const stageTarget = level7PreviewStageTarget(expectedWord, wordStage)
  const durationMs = Number(input.durationMs)
  if (!Number.isFinite(durationMs) || durationMs < 250 || durationMs > 12000) {
    throw ApiError.badRequest('Recording duration must be 0.25–12 seconds')
  }
  if (input.noSpeech === true) {
    return { outcome: 'unclear' as const, transcript: '', advance: false, feedbackAudioId: 'kg07-retry', preview: true }
  }

  const languageCode = input.languageCode
  if (languageCode !== undefined &&
      languageCode !== 'en-IN' && languageCode !== 'hi-IN' && languageCode !== 'mr-IN') {
    throw ApiError.badRequest('Unsupported speech language')
  }

  const mimeType = String(input.mimeType || '')
  const audioBase64 = input.audioBase64
  if (!isSupportedVoiceAudioMimeType(mimeType) || typeof audioBase64 !== 'string' ||
      audioBase64.length < 128 || audioBase64.length > 11_000_000 ||
      !/^[A-Za-z0-9+/]+={0,2}$/.test(audioBase64)) {
    throw ApiError.badRequest('A valid short microphone recording is required')
  }

  const stt = await KGSpeechService.transcribe({
    audioBase64,
    mimeType,
    durationMs,
    ...(languageCode ? { languageCode } : {}),
  })
  if (!stt.available) throw ApiError.provider('Speech recognition is temporarily unavailable')
  const transcript = String(stt.transcript || '').slice(0, 240)
  const detectedLanguage = 'languageCode' in stt &&
    (stt.languageCode === 'en-IN' || stt.languageCode === 'hi-IN' || stt.languageCode === 'mr-IN')
    ? stt.languageCode
    : undefined
  const confidence = 'confidence' in stt ? stt.confidence : undefined
  const uncertain = 'uncertain' in stt && stt.uncertain === true
  const lowConfidence = typeof confidence === 'number' && confidence < 0.5
  const resolvedLanguage = languageCode || detectedLanguage
  const requestedLanguageCode = detectLevel7LanguageSwitch(transcript)
  if (requestedLanguageCode) {
    return {
      outcome: 'unclear' as const,
      transcript,
      advance: false,
      feedbackAudioId: 'kg07-language-switch',
      languageChangeRequested: true,
      requestedLanguageCode,
      languageCode: resolvedLanguage,
      preview: true,
    }
  }
  if (isLevel7SupportRequest(transcript)) {
    return {
      outcome: 'unclear' as const,
      transcript,
      advance: false,
      feedbackAudioId: `kg07-help-${expectedWord.toLowerCase()}-${wordStage}`,
      supportRequested: true,
      languageCode: resolvedLanguage,
      preview: true,
    }
  }
  const outcome = gradeLevel7StageTranscription(
    transcript,
    stageTarget,
    'whole-word',
    uncertain || lowConfidence,
  )

  return {
    outcome,
    transcript,
    advance: outcome === 'correct',
    feedbackAudioId: outcome === 'correct' ? 'kg07-correct' : 'kg07-retry',
    languageCode: resolvedLanguage,
    preview: true,
  }
}

async function applyRecordedProgress(attempt: {
  studentId: Types.ObjectId
  schoolId: Types.ObjectId
  level: number
  activityId: string
  letter: string
  mode: string
  outcome: string
  replay: boolean
  createdAt: Date
}) {
  if (attempt.level > 1) {
    if (!isKGLevelNumber(attempt.level) || attempt.level === 1 || attempt.outcome !== 'correct' || attempt.replay) return
    const level = attempt.level
    const index = lettersForLevel(level).indexOf(attempt.letter)
    if (index < 0) return
    await advanceStudentLevel(attempt.studentId, attempt.schoolId, level, index, 'correct', attempt.createdAt)
    return
  }
  if (!['correct', 'supported'].includes(attempt.outcome) || attempt.replay) return
  // Native-language comprehension is praised but does not certify spoken English.
  if (attempt.outcome === 'supported' && attempt.mode === 'speak') return
  const index = Array.from({ length: 8 }, (_, i) => i).find((i) => activityAt(i)?.id === attempt.activityId)
  if (index === undefined) return
  const nextLevel = index === 7 && STUDENT_READY_KG_LEVELS.includes(2) ? 2 : 1
  // This also repairs a request interrupted between saving the attempt and progress.
  await KGAlphabetProgress.updateOne({ studentId: attempt.studentId, schoolId: attempt.schoolId, currentIndex: index }, {
    $set: { currentIndex: index + 1, ...(index === 7 ? {
      currentLevel: nextLevel,
      completedAt: attempt.createdAt,
      xp: 100,
      stars: 3,
      homeworkStatus: 'pending',
      homeworkAssignedAt: attempt.createdAt,
    } : {}) },
    ...((index === 7 || attempt.outcome === 'supported') ? {
      $addToSet: {
        ...(index === 7 ? { completedLevels: 1 } : {}),
        ...(index === 7 && nextLevel === 2 ? { unlockedLevels: 2 } : {}),
        ...(attempt.outcome === 'supported' ? { pronunciationNeedsPractice: activityAt(index)!.letter } : {}),
      },
    } : {}),
  })
}

function studentNarrationText(level: Exclude<KGLevelNumber, 1>, id: string): string {
  const catalog = level === 2 ? LEVEL2_NARRATION
    : level === 3 ? LEVEL3_NARRATION
      : level === 4 ? LEVEL4_NARRATION : LEVEL5_NARRATION
  if (!Object.prototype.hasOwnProperty.call(catalog, id)) {
    throw ApiError.notFound(`Level ${level} narration not found`)
  }
  return catalog[id as keyof typeof catalog]
}

async function assertStudentLevelAccessible(state: IKGAlphabetProgress, level: KGLevelNumber, review: boolean) {
  if (!STUDENT_READY_KG_LEVELS.includes(level)) {
    throw ApiError.forbidden(`Kindergarten Level ${level} is not available to students yet`)
  }
  const completed = state.completedLevels.includes(level) || (level === 1 && state.currentIndex === 8)
  if (review) {
    if (!completed) throw ApiError.forbidden('Only completed Kindergarten levels can be reviewed')
    return
  }
  if (!state.unlockedLevels.includes(level) || state.currentLevel !== level || completed) {
    throw ApiError.forbidden('Complete the previous Kindergarten level before opening this one')
  }
}

async function advanceStudentLevel(
  studentId: Types.ObjectId,
  schoolId: Types.ObjectId,
  level: Exclude<KGLevelNumber, 1>,
  index: number,
  outcome: 'correct' | 'incorrect' | 'unclear',
  completedAt: Date,
): Promise<boolean> {
  if (outcome !== 'correct') return false
  const total = lettersForLevel(level).length
  const finalLetter = index === total - 1
  const nextLevel = level < 5 ? (level + 1) as KGLevelNumber : null
  const unlockNextLevel = nextLevel !== null && STUDENT_READY_KG_LEVELS.includes(nextLevel)
  const update = await KGAlphabetProgress.updateOne(
    {
      studentId,
      schoolId,
      currentLevel: level,
      unlockedLevels: level,
      levelProgress: { $elemMatch: { level, currentIndex: index } },
    },
    {
      $inc: { 'levelProgress.$.currentIndex': 1 },
      ...(finalLetter ? {
        $set: {
          'levelProgress.$.completedAt': completedAt,
          currentLevel: unlockNextLevel ? nextLevel : level,
        },
        $addToSet: {
          completedLevels: level,
          ...(unlockNextLevel && nextLevel !== null ? { unlockedLevels: nextLevel } : {}),
        },
      } : {}),
    },
  )
  return update.modifiedCount === 1
}

async function submitStudentLevelAttempt(req: Request, res: Response, student: { _id: Types.ObjectId; schoolId: Types.ObjectId }, state: IKGAlphabetProgress, level: Exclude<KGLevelNumber, 1>) {
  const body = req.body as Record<string, unknown> | undefined
  const letters = lettersForLevel(level)
  const replay = body?.replay === true
  await assertStudentLevelAccessible(state, level, replay)
  const levelState = state.levelProgress.find((item) => item.level === level)
  if (!levelState) throw ApiError.internal('Kindergarten level progress is unavailable')
  const letter = typeof body?.letter === 'string' ? body.letter : ''
  const letterIndex = letters.indexOf(letter)
  if (letterIndex < 0 || (!replay && letterIndex !== levelState.currentIndex) ||
      (replay && letterIndex >= levelState.currentIndex)) {
    throw ApiError.conflict('This letter is not currently available. Reload your garden.')
  }
  const durationMs = Number(body?.durationMs)
  if (!Number.isInteger(durationMs) || durationMs < 250 || durationMs > 12_000) {
    throw ApiError.badRequest('Recording duration must be 0.25–12 seconds')
  }
  const submissionId = validateSubmissionId(body?.submissionId)
  const requestHash = createHash('sha256').update(JSON.stringify({
    level, letter, replay, audioBase64: body?.audioBase64, mimeType: body?.mimeType,
    durationMs, noSpeech: body?.noSpeech === true,
  })).digest('hex')
  const identity = { studentId: student._id, schoolId: student.schoolId, submissionId }
  const returnRecorded = async (attempt: IKGAlphabetAttempt) => {
    if (attempt.requestHash && attempt.requestHash !== requestHash) {
      throw ApiError.conflict('This submission ID was already used for another answer')
    }
    const latest = await KGAlphabetProgress.findOne({ studentId: student._id, schoolId: student.schoolId })
    if (!latest) throw ApiError.internal('Kindergarten progress is unavailable')
    const current = latest.levelProgress.find((item) => item.level === level)?.currentIndex || 0
    ok(res, {
      outcome: attempt.outcome,
      replay: attempt.replay,
      duplicate: true,
      advanced: !attempt.replay && (current > letterIndex || latest.completedLevels.includes(level)),
      submissionId,
      state: { ...presentState(latest), fallbackAvailable: false },
    })
  }
  const existing = await KGAlphabetAttempt.findOne(identity)
  if (existing) return returnRecorded(existing)

  const audioBase64 = body?.audioBase64
  let outcome: 'correct' | 'incorrect' | 'unclear'
  if (body?.noSpeech === true) {
    outcome = 'unclear'
  } else {
    const mimeType = typeof body?.mimeType === 'string' ? body.mimeType : ''
    if (!isSupportedVoiceAudioMimeType(mimeType) || typeof audioBase64 !== 'string' ||
        audioBase64.length < 128 || audioBase64.length > 11_000_000 ||
        !/^[A-Za-z0-9+/]+={0,2}$/.test(audioBase64) || audioBase64.length % 4 === 1) {
      throw ApiError.badRequest('A valid short microphone recording is required')
    }
    const stt = await KGSpeechService.transcribe({ audioBase64, mimeType, durationMs })
    if (!stt.available) throw ApiError.provider('Speech recognition is temporarily unavailable')
    const confidence = 'confidence' in stt ? stt.confidence : undefined
    const uncertain = ('uncertain' in stt && stt.uncertain === true) ||
      (typeof confidence === 'number' && (!Number.isFinite(confidence) || confidence < 0.5))
    outcome = gradeKGLevelLetter(level, String(stt.transcript || ''), letter, uncertain)
  }

  const owner = randomUUID()
  const lease = { ...identity, requestHash, owner, expiresAt: new Date(Date.now() + Math.max(60_000, env.sttTimeoutMs * 2 + 10_000)) }
  try {
    await KGAlphabetSubmission.create(lease)
  } catch (error) {
    if ((error as { code?: number }).code !== 11000) throw error
    const recovered = await KGAlphabetSubmission.findOneAndUpdate(
      { ...identity, requestHash, expiresAt: { $lt: new Date() } },
      { $set: lease },
    )
    if (!recovered) {
      res.setHeader('Retry-After', '1')
      throw new ApiError(409, 'CONFLICT', 'This answer is still being checked. Please retry shortly.', { retryable: true })
    }
  }
  try {
    const recorded = await KGAlphabetAttempt.findOne(identity)
    if (recorded) return await returnRecorded(recorded)
    let attempt: IKGAlphabetAttempt
    try {
      attempt = await KGAlphabetAttempt.create({
        ...identity,
        level,
        activityId: `level-${level}-${letter.toLowerCase()}`,
        letter,
        mode: 'speak',
        outcome,
        replay,
        submissionId,
        requestHash,
        timeSpentMs: Math.min(300_000, Math.max(0, Number(body?.timeSpentMs) || 0)),
      })
    } catch (error) {
      if ((error as { code?: number }).code !== 11000) throw error
      const prior = await KGAlphabetAttempt.findOne(identity)
      if (!prior) throw error
      return await returnRecorded(prior)
    }
    const latest = await KGAlphabetProgress.findOne({ studentId: student._id, schoolId: student.schoolId })
    if (!latest) throw ApiError.internal('Kindergarten progress is unavailable')
    ok(res, {
      outcome,
      replay,
      advanced: false,
      submissionId,
      state: { ...presentState(latest), fallbackAvailable: false },
    })
  } finally {
    await KGAlphabetSubmission.deleteOne({ ...identity, owner })
  }
}

const INTRO_MINIMUM_MS = 59_000 // The packaged film is 63.018 seconds; allow minor timer skew.
const INTRO_TICKET_LIFETIME_MS = 2 * 60 * 60 * 1000
function tokenHash(raw: string): string { return createHash('sha256').update(raw).digest('hex') }
function isPlaybackId(raw: unknown): raw is string { return typeof raw === 'string' && /^[a-f0-9]{64}$/.test(raw) }

/** A completed, unexpired ticket belongs to the authenticated student and school. */
async function assertIntroTicket(req: Request, studentId: Types.ObjectId, schoolId: Types.ObjectId) {
  const raw = req.get('x-kg-intro-playback')
  if (!isPlaybackId(raw)) throw ApiError.conflict('Please watch the full Miss Julie introduction before this activity.')
  const playback = await KGIntroPlayback.findOne({ studentId, schoolId, tokenHash: tokenHash(raw),
    completedAt: { $exists: true }, expiresAt: { $gt: new Date() } }).select('+tokenHash').lean()
  if (!playback) throw ApiError.conflict('Your introduction session has expired. Watch the introduction again.')
  return playback
}

export const KGAlphabetController = {
  state: catchAsync(async (req: Request, res: Response) => {
    const { state } = await ensureState(req)
    res.setHeader('Cache-Control', 'private, no-store')
    ok(res, { ...presentState(state), fallbackAvailable: await canUsePictureSupport(state.studentId, state.schoolId, state.currentIndex) })
  }),
  studentNarration: catchAsync(async (req: Request, res: Response) => {
    const levelNumber = Number(req.params.level)
    if (!isKGLevelNumber(levelNumber) || levelNumber === 1) throw ApiError.notFound('Kindergarten narration not found')
    const { state } = await ensureState(req)
    await assertStudentLevelAccessible(state, levelNumber, state.completedLevels.includes(levelNumber))
    const text = studentNarrationText(levelNumber, req.params.id)
    const { audio, contentType } = await new AzureVoiceProvider().synthesizeUncached(text)
    res.setHeader('Content-Type', contentType)
    res.setHeader('Content-Length', String(audio.length))
    res.setHeader('Cache-Control', 'private, no-store')
    res.setHeader('X-Content-Type-Options', 'nosniff')
    res.send(audio)
  }),
  /** Starts a per-visit watch; no client-side localStorage trust. */
  startIntro: catchAsync(async (req: Request, res: Response) => {
    const { student } = await ensureState(req)
    const playbackId = randomBytes(32).toString('hex')
    // A fresh entry invalidates prior watch tickets, including previously
    // completed tickets that could otherwise bypass this visit's intro.
    await KGIntroPlayback.updateMany(
      { studentId: student._id, schoolId: student.schoolId, expiresAt: { $gt: new Date() } },
      { $set: { expiresAt: new Date() } },
    )
    await KGIntroPlayback.create({
      studentId: student._id, schoolId: student.schoolId, tokenHash: tokenHash(playbackId),
      startedAt: new Date(), expiresAt: new Date(Date.now() + INTRO_TICKET_LIFETIME_MS),
    })
    res.setHeader('Cache-Control', 'no-store')
    ok(res, { playbackId, minimumSeconds: Math.ceil(INTRO_MINIMUM_MS / 1000) })
  }),
  markIntro: catchAsync(async (req: Request, res: Response) => {
    if (req.body?.videoEnded !== true || !isPlaybackId(req.body?.playbackId)) {
      throw ApiError.badRequest('Complete the full Miss Julie story before continuing')
    }
    const { student } = await ensureState(req)
    const now = new Date()
    const playback = await KGIntroPlayback.findOne({ studentId: student._id, schoolId: student.schoolId,
      tokenHash: tokenHash(req.body.playbackId), expiresAt: { $gt: now } }).select('+tokenHash')
    if (!playback) throw ApiError.conflict('Video session expired. Restart the story.')
    if (!playback.completedAt) {
      if (now.getTime() - playback.startedAt.getTime() < INTRO_MINIMUM_MS) {
        throw ApiError.conflict('The full story has not finished yet.')
      }
      await KGIntroPlayback.updateOne({ _id: playback._id, completedAt: { $exists: false } }, { $set: { completedAt: now } })
    }
    await KGAlphabetProgress.updateOne({ studentId: student._id, schoolId: student.schoolId }, { $set: { introSeen: true } })
    res.setHeader('Cache-Control', 'no-store')
    ok(res, { introSeen: true })
  }),
  // A student's own practice check-in; not a verified pronunciation grade.
  // Scope the update to the authenticated student and only after KG1 completion.
  completeHomework: catchAsync(async (req: Request, res: Response) => {
    const { student, state } = await ensureState(req)
    if (req.body?.homeworkId !== 'kg-abcd-picture-homework-v1') {
      throw ApiError.badRequest('Unknown KG homework assignment')
    }
    if (state.currentIndex !== 8) throw ApiError.conflict('Finish Level 1 before checking in homework')
    if (state.homeworkStatus === 'pending') {
      await KGAlphabetProgress.updateOne({
        studentId: student._id, schoolId: student.schoolId, currentIndex: 8,
        homeworkStatus: 'pending',
      }, { $set: { homeworkStatus: 'completed', homeworkCompletedAt: new Date() } })
    }
    const latest = await KGAlphabetProgress.findOne({ studentId: student._id, schoolId: student.schoolId })
    if (!latest || latest.homeworkStatus !== 'completed') throw ApiError.conflict('Homework is not ready to check in')
    res.setHeader('Cache-Control', 'private, no-store')
    ok(res, presentState(latest))
  }),
  audio: catchAsync(async (req: Request, res: Response) => {
    await studentContext(req)
    const id = validatedAudioId(req)
    await sendManifestAudio(res, id, { ifNoneMatch: req.headers['if-none-match'] })
  }),
  previewAudio: catchAsync(async (req: Request, res: Response) => {
    if (req.params.version === KG_AUDIO_VERSION) {
      const request = level7PreviewAudioRequest(req.params.id)
      if (request) {
        const azure = await new AzureVoiceProvider().synthesizeUncached(request.text, { language: request.language })
        if (azure.audio.length < 256) throw ApiError.provider('Azure returned no playable Level 7 narration')
        res.setHeader('Content-Type', azure.contentType)
        res.setHeader('Content-Length', String(azure.audio.length))
        res.setHeader('Cache-Control', 'private, no-store')
        res.setHeader('X-Content-Type-Options', 'nosniff')
        res.setHeader('X-Voice-Provider', 'azure-neural')
        res.setHeader('X-Voice-Locale', request.language)
        res.send(azure.audio)
        return
      }
    }
    if (req.params.version === KG_AUDIO_VERSION &&
        Object.prototype.hasOwnProperty.call(KG_LEVEL7_PREVIEW_SCRIPTS, req.params.id)) {
      throw ApiError.provider('Level 7 narration is unavailable in the selected language')
    }
    const id = validatedAudioId(req)
    await sendManifestAudio(res, id, { preview: true })
  }),
  acknowledgeFeedback: catchAsync(async (req: Request, res: Response) => {
    const { student } = await ensureState(req)
    await assertIntroTicket(req, student._id, student.schoolId)
    const submissionId = validateSubmissionId(req.params.submissionId)
    const attempt = await KGAlphabetAttempt.findOne({ studentId: student._id, schoolId: student.schoolId, submissionId })
    if (!attempt) throw ApiError.notFound('KG answer not found')
    const words = await frozenKGFeedback(attempt)
    const validReceipt = verifyKGFeedbackReceipt(req.body?.feedbackReceipt, {
      studentId: student._id.toString(), schoolId: student.schoolId.toString(),
      submissionId, introTicketHash: tokenHash(req.get('x-kg-intro-playback') || ''),
      feedbackText: words,
    })
    if (!validReceipt) throw ApiError.conflict('Play Miss Julie feedback fully before continuing this activity.')
    await applyRecordedProgress(attempt)
    // New-protocol attempts are pending only until the authenticated audio
    // receipt is accepted. A duplicate ACK is safe and never grants XP again.
    await KGAlphabetAttempt.updateOne({ studentId: student._id, schoolId: student.schoolId,
      submissionId, awaitingFeedbackPlayback: true },
      { $set: { awaitingFeedbackPlayback: false, feedbackAcknowledgedAt: new Date() } })
    const latest = await KGAlphabetProgress.findOne({ studentId: student._id, schoolId: student.schoolId })
    if (!latest) throw ApiError.internal('KG progress unavailable')
    const reward = latest.currentIndex === 8
      ? await KGRewardsService.awardCompletedLevelBestEffort(student._id, student.schoolId, 1)
      : null
    ok(res, {
      state: { ...presentState(latest), fallbackAvailable: await canUsePictureSupport(student._id, student.schoolId, latest.currentIndex) },
      ...(reward ? { reward } : {}),
    })
  }),
  feedbackAudio: catchAsync(async (req: Request, res: Response) => {
    const { student } = await ensureState(req)
    await assertIntroTicket(req, student._id, student.schoolId)
    const submissionId = validateSubmissionId(req.params.submissionId)
    const attempt = await KGAlphabetAttempt.findOne({ studentId: student._id, schoolId: student.schoolId, submissionId })
    if (!attempt) throw ApiError.notFound('KG answer not found')
    // Do NOT call Qwen again when fetching or retrying a previously
    // submitted turn. That second 8002 call regularly exceeds the browser's
    // 15-second dynamic audio timeout, and changes the actual words the
    // child hears versus the submitted feedback displayed on-screen.
    // Old unfinished attempts recover an immutable safe sentence after lease expiry.
    const words = await frozenKGFeedback(attempt)
    const audioTimer = createTurnTimer()
    await sendKGAzure(res, words, {
      letter: attempt.letter as typeof LETTERS[number]['letter'],
      mode: attempt.mode,
      outcome: attempt.outcome,
      noSpeech: attempt.recognitionReason === 'silence',
      languageCode: attempt.feedbackLanguageCode || attempt.languageCode,
    }, () => {
      // Issue a receipt only after valid Azure audio is available.
      // Never advance from a text-only attempt.
      const receipt = issueKGFeedbackReceipt({
        studentId: student._id.toString(), schoolId: student.schoolId.toString(),
        submissionId, introTicketHash: tokenHash(req.get('x-kg-intro-playback') || ''),
        feedbackText: words,
      })
      res.setHeader('X-KG-Feedback-Receipt', receipt)
    })
    // sendKGAzure already answered; this only records how long the voice took and whether the cache served it.
    const audioTiming = audioTimer.finish()
    audioTiming.steps.tts = audioTiming.steps.total
    audioTiming.notes.ttsSource = /desc="([a-z]+)"/.exec(String(res.getHeader?.('Server-Timing') || ''))?.[1]
    logTurnTiming(logger, 'audio', audioTiming, { submissionId, outcome: attempt.outcome, mode: attempt.mode }, timingOptions())
  }),
  /** A refreshed lab tab must be able to replay its last graded, unplayed
   * turn without sending the child's recording to STT a second time. Only
   * attempts from this explicit protocol are candidates; historic rows
   * cannot accidentally resume as unheard. */
  pendingFeedback: catchAsync(async (req: Request, res: Response) => {
    const { student, state } = await ensureState(req)
    await assertIntroTicket(req, student._id, student.schoolId)
    const activity = activityAt(state.currentIndex)
    if (!activity) {
      res.setHeader('Cache-Control', 'private, no-store')
      return ok(res, { pending: null })
    }
    const recent = await KGAlphabetAttempt.findOne({
      studentId: student._id, schoolId: student.schoolId,
      activityId: activity.id, replay: false,
      createdAt: { $gte: new Date(Date.now() - 30 * 60_000) },
    }).sort({ createdAt: -1, _id: -1 })
    if (!recent || recent.awaitingFeedbackPlayback !== true) {
      res.setHeader('Cache-Control', 'private, no-store')
      return ok(res, { pending: null })
    }
    const words = await frozenKGFeedback(recent)
    res.setHeader('Cache-Control', 'private, no-store')
    return ok(res, { pending: {
      submissionId: recent.submissionId, outcome: recent.outcome,
      replay: recent.replay,
      advance: recent.outcome === 'correct' || (recent.outcome === 'supported' && recent.mode === 'touch'),
      state: { ...presentState(state), fallbackAvailable: await canUsePictureSupport(student._id, student.schoolId, state.currentIndex) },
      feedbackAudioId: feedbackFor(recent.outcome, recent.recognitionReason,
        recent.letter as typeof LETTERS[number]['letter'], recent.mode),
      teachingHint: kgTeachingHint(recent.letter as typeof LETTERS[number]['letter'], recent.mode, recent.outcome),
      feedbackText: words, feedbackAudioBase64: null, feedbackVoice: 'azure' as const,
    } })
  }),
  previewAttempt: catchAsync(async (req: Request, res: Response) => {
    // Staff preview uses the KG-selected STT and reviewed feedback without progress writes.
    const input = (req.body || {}) as Record<string, unknown>
    const activityId = String(input.activityId || '')
    if (Object.prototype.hasOwnProperty.call(KG_LEVEL7_PREVIEW_ACTIVITY_WORDS, activityId)) {
      const result = await previewLevel7Outcome(input)
      res.setHeader('Cache-Control', 'no-store')
      return ok(res, result)
    }
    const result = await previewOutcome(input)
    const voice = await kgDynamicFeedback({ letter: result.activity.letter, mode: result.selected ? 'touch' : result.activity.mode,
      outcome: result.outcome, transcript: result.transcript, selected: result.selected, noSpeech: result.noSpeech })
    res.setHeader('Cache-Control', 'no-store')
    ok(res, { outcome: result.outcome, advance: result.outcome === 'correct' || (result.outcome === 'supported' && Boolean(result.selected)), transcript: result.transcript || '',
      feedbackAudioId: feedbackFor(result.outcome, result.noSpeech ? 'silence' : undefined, result.activity.letter, result.activity.mode),
      teachingHint: kgTeachingHint(result.activity.letter, result.activity.mode, result.outcome), ...voice, preview: true })
  }),
  attempt: catchAsync(async (req: Request, res: Response) => {
    const timer = createTurnTimer()
    const { student, state } = await ensureState(req)
    const requestedLevel = req.body?.level === undefined ? 1 : Number(req.body.level)
    if (!isKGLevelNumber(requestedLevel)) throw ApiError.badRequest('A valid Kindergarten level is required')
    if (requestedLevel !== 1) return submitStudentLevelAttempt(req, res, student, state, requestedLevel)
    if (!state.introSeen) throw ApiError.conflict('Watch Miss Julie\u2019s Level 1 story to the end before starting the activities.')
    const introTicket = await assertIntroTicket(req, student._id, student.schoolId)
    const submissionId = validateSubmissionId(req.body?.submissionId)
    const identity = { studentId: student._id, schoolId: student.schoolId, submissionId }
    const requestHash = createHash('sha256').update(JSON.stringify({
      activityId: req.body?.activityId, replay: req.body?.replay === true,
      selected: req.body?.selected, audioBase64: req.body?.audioBase64,
      mimeType: req.body?.mimeType, durationMs: req.body?.durationMs, timeSpentMs: req.body?.timeSpentMs,
      noSpeech: req.body?.noSpeech, assistedPicture: req.body?.assistedPicture === true,
    })).digest('hex')
    const returnRecorded = async (attempt: IKGAlphabetAttempt) => {
      if (attempt.requestHash && attempt.requestHash !== requestHash) throw ApiError.conflict('This submission ID was already used for another answer')
      const words = await frozenKGFeedback(attempt)
      const latest = await KGAlphabetProgress.findOne({ studentId: student._id, schoolId: student.schoolId })
      const recoveredState = latest || state
      return ok(res, { submissionId: attempt.submissionId, outcome: attempt.outcome, replay: attempt.replay,
        advance: attempt.outcome === 'correct' || (attempt.outcome === 'supported' && attempt.mode === 'touch'),
        state: { ...presentState(recoveredState), fallbackAvailable: await canUsePictureSupport(student._id, student.schoolId, recoveredState.currentIndex) }, duplicate: true,
        feedbackAudioId: feedbackFor(attempt.outcome, attempt.recognitionReason, attempt.letter as typeof LETTERS[number]['letter'], attempt.mode),
        teachingHint: kgTeachingHint(attempt.letter as typeof LETTERS[number]['letter'], attempt.mode, attempt.outcome),
        feedbackText: words,
        feedbackAudioBase64: null,
        feedbackVoice: 'azure' as const })
    }
    const existing = await KGAlphabetAttempt.findOne(identity)
    if (existing) return returnRecorded(existing)

    const activityId = String(req.body?.activityId || '')
    const replay = req.body?.replay === true
    const index = Array.from({ length: 8 }, (_, i) => i).find((i) => activityAt(i)?.id === activityId)
    if (index === undefined) throw ApiError.badRequest('Unknown KG activity')
    if (replay ? index >= state.currentIndex : index !== state.currentIndex) {
      throw ApiError.conflict('This activity is not currently available. Reload your lesson.')
    }
    const activity = activityAt(index)!
    let outcome: 'correct' | 'incorrect' | 'unclear' | 'supported'
    let transcript: string | undefined
    let selected: string | undefined
    const reportedTimeMs = req.body?.timeSpentMs === undefined ? 0 : Number(req.body.timeSpentMs)
    if (!Number.isFinite(reportedTimeMs) || reportedTimeMs < 0 || reportedTimeMs > 300000) {
      throw ApiError.badRequest('Activity time must be between 0 and 300 seconds')
    }

    const owner = randomUUID()
    const lease = { ...identity, requestHash, owner, expiresAt: new Date(Date.now() + Math.max(60000, env.sttTimeoutMs * 2 + 10000)) }
    try { await KGAlphabetSubmission.create(lease) }
    catch (error) {
      if ((error as { code?: number }).code !== 11000) throw error
      const recovered = await KGAlphabetSubmission.findOneAndUpdate({ ...identity, requestHash, expiresAt: { $lt: new Date() } }, { $set: lease })
      if (!recovered) {
        res.setHeader('Retry-After', '1')
        throw new ApiError(409, 'CONFLICT', 'This answer is still being checked. Please retry shortly.', { retryable: true })
      }
    }
    try {
      const recordedDuringLease = await KGAlphabetAttempt.findOne(identity)
      if (recordedDuringLease) return await returnRecorded(recordedDuringLease)
      let sttProvider: string | undefined
      let languageCode: 'en-IN' | 'hi-IN' | 'mr-IN' | undefined
      let sttConfidence: number | undefined
      let recognitionReason: 'silence' | 'uncertain' | undefined

      const assistedPicture = activity.mode === 'speak' && req.body?.assistedPicture === true
      if (assistedPicture) {
        if (replay || !(await canUsePictureSupport(student._id, student.schoolId, index))) {
          throw ApiError.forbidden('Complete two speech attempts before the picture helper')
        }
        selected = String(req.body?.selected || '').toLowerCase().trim().slice(0, 20)
        if (!LETTERS.some((item) => item.word === selected)) throw ApiError.badRequest('Choose one of the four pictures')
        outcome = LETTERS.find((item) => item.letter === activity.letter)?.word === selected ? 'supported' : 'incorrect'
      } else if (activity.mode === 'speak' && req.body?.noSpeech === true) {
        const durationMs = Number(req.body?.durationMs)
        if (!Number.isFinite(durationMs) || durationMs < 250 || durationMs > 12000) throw ApiError.badRequest('A valid listening duration is required')
        // A local silence event may only create an unclear attempt; it can never pass.
        outcome = 'unclear'; recognitionReason = 'silence'
      } else if (activity.mode === 'speak') {
        const mimeType = String(req.body?.mimeType || '')
        const audioBase64 = req.body?.audioBase64
        if (!isSupportedVoiceAudioMimeType(mimeType) || typeof audioBase64 !== 'string' || audioBase64.length > 11_000_000 || audioBase64.length < 128) {
          throw ApiError.badRequest('A short valid audio recording is required')
        }
        const durationMs = Number(req.body?.durationMs)
        if (!Number.isFinite(durationMs) || durationMs < 250 || durationMs > 12000) throw ApiError.badRequest('Audio must be between 0.25 and 12 seconds')
        if (!/^[A-Za-z0-9+/]+={0,2}$/.test(audioBase64) || audioBase64.length % 4 === 1) throw ApiError.badRequest('Invalid audio encoding')
        const transcription = await timer.time('stt', () => KGSpeechService.transcribe({ audioBase64, mimeType, durationMs }))
        if (!transcription.available) throw ApiError.provider('Speech recognition is temporarily unavailable')
        transcript = String(transcription.transcript || '').slice(0, 240)
        sttProvider = transcription.provider
        timer.note('sttProvider', transcription.provider)
        const detected = 'languageCode' in transcription ? transcription.languageCode : undefined
        languageCode = detected === 'hi-IN' || detected === 'mr-IN' || detected === 'en-IN'
          ? detected : undefined
        timer.note('language', languageCode)
        const confidence = 'confidence' in transcription ? transcription.confidence : undefined
        sttConfidence = typeof confidence === 'number' && Number.isFinite(confidence) && confidence >= 0 && confidence <= 1 ? confidence : undefined
        outcome = gradeKGTranscription({
          transcript, letter: activity.letter,
          uncertain: 'uncertain' in transcription && transcription.uncertain === true,
          confidence: sttConfidence,
        })
        if (outcome === 'unclear') recognitionReason = 'uncertain'
        // Share the same safe translation detector as later KG lessons.
        // Never count a home-language word as an independent English pass.
        const shared = classifyKGTeachingTurn({ level: 1, letter: activity.letter,
          transcript, outcome, detectedLanguage: languageCode,
          uncertain: 'uncertain' in transcription && transcription.uncertain === true })
        if (outcome === 'incorrect' && shared.kind === 'translation_hi_mr' &&
          (sttConfidence === undefined || sttConfidence >= 0.5)) outcome = 'supported'
      } else {
        selected = String(req.body?.selected || '').toLowerCase().trim().slice(0, 20)
        if (!LETTERS.some((item) => item.word === selected)) throw ApiError.badRequest('Choose one of the four pictures')
        outcome = LETTERS.find((item) => item.letter === activity.letter)?.word === selected ? 'correct' : 'incorrect'
      }

      // Only prior speech attempts from this student's current intro ticket may
      // influence feedback locale. A new lab visit starts a fresh detection window.
      const recentLocales = await KGAlphabetAttempt.find({
        studentId: student._id, schoolId: student.schoolId,
        createdAt: { $gte: introTicket.startedAt },
        languageCode: { $in: ['en-IN', 'hi-IN', 'mr-IN'] },
      }).sort({ createdAt: -1 }).limit(2).select('languageCode').lean()
      // A verified "billi"/"बिल्ली" (or Marathi "manjar"/"मांजर")
      // deserves native-language teaching even if STT labels the short word
      // as English or omits its locale. Never change the grading verdict.
      // The translation is transcribed server-side, never client-provided.
      const bridgeLanguage = outcome === 'supported' && activity.mode === 'speak' && !assistedPicture
        ? (kgBilingualBridgeLanguage(transcript || '', activity.letter) ||
          (() => { const shared = classifyKGTeachingTurn({ level: 1, letter: activity.letter,
            transcript, outcome, detectedLanguage: languageCode });
            return shared.kind === 'translation_hi_mr' ? shared.language : undefined })()) : undefined
      const feedbackLanguageCode = bridgeLanguage ||
        stableKGTeachingLanguage(languageCode, recentLocales.map((prior) => prior.languageCode))

      try {
        await KGAlphabetAttempt.create({ studentId: student._id, schoolId: student.schoolId, activityId, letter: activity.letter,
          mode: assistedPicture ? 'touch' : activity.mode, outcome, transcript, languageCode, feedbackLanguageCode, selected, replay, awaitingFeedbackPlayback: !replay, timeSpentMs: Math.round(reportedTimeMs), submissionId, requestHash, sttProvider, sttConfidence, recognitionReason })
        // The attempt is recorded, but progression waits for audible feedback acknowledgment.
      } catch (error) {
        if ((error as { code?: number }).code !== 11000) throw error
        const prior = await KGAlphabetAttempt.findOne(identity)
        if (!prior) throw error
        return await returnRecorded(prior)
      }

      const latest = await KGAlphabetProgress.findOne({ studentId: student._id, schoolId: student.schoolId })
      const voice = await kgDynamicFeedback({ letter: activity.letter, mode: assistedPicture ? 'touch' : activity.mode, outcome,
        transcript, languageCode: feedbackLanguageCode, selected, noSpeech: recognitionReason === 'silence' }, timer)
      // Persist only the guarded teacher sentence, never audio, after the
      // speech attempt is recorded. Duplicate submissions and replay-audio
      // endpoints must use the exact same line, not regenerate Qwen text.
      // Atomic first-writer-wins: after a lease expiry, recovery can freeze
      // a guarded line before an unusually late Qwen call returns.
      const finalized = await KGAlphabetAttempt.findOneAndUpdate(
        { ...identity, feedbackText: { $exists: false } },
        { $set: { feedbackText: voice.feedbackText } },
        { new: true },
      ).select('feedbackText').lean()
      const feedbackText = finalized?.feedbackText ||
        (await KGAlphabetAttempt.findOne(identity).select('feedbackText').lean())?.feedbackText
      if (!feedbackText) throw ApiError.internal('KG feedback could not be finalized')
      // Start voicing a fixed line now so synthesis overlaps this response; the browser's audio request finds it ready.
      KGFeedbackAudioService.warm(feedbackText, { letter: activity.letter, mode: assistedPicture ? 'touch' : activity.mode, outcome,
        noSpeech: recognitionReason === 'silence', languageCode: feedbackLanguageCode })
      const timing = timer.finish()
      res.setHeader('Server-Timing', serverTimingHeader(timing.steps))
      logTurnTiming(logger, 'attempt', timing, { submissionId, outcome, mode: assistedPicture ? 'touch' : activity.mode }, timingOptions())
      res.setHeader('Cache-Control', 'no-store')
      return ok(res, { submissionId, outcome, replay, advance: outcome === 'correct' || (outcome === 'supported' && assistedPicture), transcript: transcript || '', state: { ...presentState(latest || state),
        fallbackAvailable: await canUsePictureSupport(student._id, student.schoolId, (latest || state).currentIndex) },
        feedbackAudioId: feedbackFor(outcome, recognitionReason, activity.letter, assistedPicture ? 'touch' : activity.mode), teachingHint: kgTeachingHint(activity.letter, assistedPicture ? 'touch' : activity.mode, outcome), ...voice, feedbackText })
    } finally {
      await KGAlphabetSubmission.deleteOne({ ...identity, owner })
    }
  }),
  reports: catchAsync(async (req: Request, res: Response) => {
    if (!req.auth || !['TEACHER', 'SCHOOL_ADMIN'].includes(req.auth.role)) throw ApiError.forbidden()
    const scope = req.auth.role === 'TEACHER'
      ? await requireKGATeacher(req.auth.schoolId, req.auth.id)
      : { schoolId: req.auth.schoolId, grade: 0 }
    const filter = { ...scope, grade: 0 }
    const page = Math.min(10000, Math.max(1, Math.floor(Number(req.query.page) || 1)))
    const limit = 40
    const [totalStudents, students] = await Promise.all([
      Student.countDocuments(filter),
      Student.find(filter).select('fullName teacherId').sort({ fullName: 1, _id: 1 }).skip((page - 1) * limit).limit(limit).lean(),
    ])
    const ids = students.map((student) => student._id)
    const [progresses, attempts] = await Promise.all([
      KGAlphabetProgress.find({ schoolId: req.auth.schoolId, studentId: { $in: ids } }).lean(),
      KGAlphabetAttempt.aggregate([
        { $match: { schoolId: new Types.ObjectId(req.auth.schoolId), studentId: { $in: ids } } },
        { $group: {
          _id: '$studentId', attempts: { $sum: 1 },
          scored: { $sum: { $cond: [{ $in: ['$outcome', ['correct', 'incorrect']] }, 1, 0] } },
          correct: { $sum: { $cond: [{ $eq: ['$outcome', 'correct'] }, 1, 0] } },
          supported: { $sum: { $cond: [{ $eq: ['$outcome', 'supported'] }, 1, 0] } },
          timeSpentMs: { $sum: '$timeSpentMs' },
          replayTimeSpentMs: { $sum: { $cond: ['$replay', '$timeSpentMs', 0] } },
          retryLetters: { $addToSet: { $cond: [{ $eq: ['$outcome', 'incorrect'] }, '$letter', null] } },
        } },
      ]),
    ])
    const progressById = new Map(progresses.map((p) => [p.studentId.toString(), p]))
    const attemptById = new Map(attempts.map((p) => [p._id.toString(), p]))
    const rows = students.map((student) => {
      const id = student._id.toString()
      const stats = attemptById.get(id)
      const scored = stats?.scored || 0
      const retryLetters = (stats?.retryLetters || []).filter((letter: unknown): letter is string => typeof letter === 'string')
      return { studentId: id, studentName: student.fullName, currentIndex: progressById.get(id)?.currentIndex || 0,
        completed: progressById.get(id)?.currentIndex === 8,
        xp: progressById.get(id)?.xp || 0, stars: progressById.get(id)?.stars || 0,
        homeworkStatus: progressById.get(id)?.homeworkStatus || 'not-assigned',
        attempts: stats?.attempts || 0,
        timeSpentMs: stats?.timeSpentMs || 0,
        replayTimeSpentMs: stats?.replayTimeSpentMs || 0,
        accuracy: scored ? Math.round((stats?.correct || 0) / scored * 100) : null,
        retryLetters, pronunciationNeedsPractice: progressById.get(id)?.pronunciationNeedsPractice || [], supported: stats?.supported || 0 }
    })
    if (req.auth.role === 'TEACHER') await requireKGATeacher(req.auth.schoolId, req.auth.id)
    ok(res, { level: 1, students: rows, completedCount: rows.filter((row) => row.completed).length,
      totalStudents, page, pageSize: limit, hasNext: page * limit < totalStudents, reportType: 'deterministic' })
  }),
  report: catchAsync(async (req: Request, res: Response) => {
    if (!req.auth || !['TEACHER', 'SCHOOL_ADMIN'].includes(req.auth.role)) throw ApiError.forbidden()
    const schoolId = req.auth.schoolId
    const studentId = String(req.params.studentId || '')
    if (!Types.ObjectId.isValid(studentId)) throw ApiError.badRequest('Invalid student ID')
    const scope = req.auth.role === 'TEACHER'
      ? await requireKGATeacher(schoolId, req.auth.id)
      : { schoolId, grade: 0 }
    const student = await Student.findOne({ $and: [
      { _id: studentId, schoolId, grade: 0 },
      scope,
    ] }).select('fullName grade teacherId').lean()
    if (!student) throw ApiError.notFound('KG student not found in your school')
    const [progress, attempts] = await Promise.all([
      KGAlphabetProgress.findOne({ studentId, schoolId }).lean(),
      KGAlphabetAttempt.aggregate([
        { $match: { studentId: new Types.ObjectId(studentId), schoolId: new Types.ObjectId(schoolId) } },
        { $group: {
          _id: '$letter', attempts: { $sum: 1 },
          scored: { $sum: { $cond: [{ $in: ['$outcome', ['correct', 'incorrect']] }, 1, 0] } },
          correct: { $sum: { $cond: [{ $eq: ['$outcome', 'correct'] }, 1, 0] } },
          supported: { $sum: { $cond: [{ $eq: ['$outcome', 'supported'] }, 1, 0] } },
          retries: { $sum: { $cond: [{ $eq: ['$outcome', 'incorrect'] }, 1, 0] } },
          unclear: { $sum: { $cond: [{ $eq: ['$outcome', 'unclear'] }, 1, 0] } },
          timeSpentMs: { $sum: '$timeSpentMs' },
          replayTimeSpentMs: { $sum: { $cond: ['$replay', '$timeSpentMs', 0] } },
        } },
      ]),
    ])
    const letterStats = new Map(attempts.map((attempt) => [attempt._id, attempt]))
    const letters = LETTERS.map(({ letter }) => {
      const stats = letterStats.get(letter)
      const scored = stats?.scored || 0
      const correct = stats?.correct || 0
      return { letter, attempts: stats?.attempts || 0, correct,
        accuracy: scored ? Math.round(correct / scored * 100) : null,
        retries: stats?.retries || 0, supported: stats?.supported || 0, timeSpentMs: stats?.timeSpentMs || 0,
        replayTimeSpentMs: stats?.replayTimeSpentMs || 0, unclear: stats?.unclear || 0 }
    })
    if (req.auth.role === 'TEACHER') await requireKGATeacher(schoolId, req.auth.id)
    ok(res, { studentId, studentName: student.fullName, level: 1, currentIndex: progress?.currentIndex || 0,
      completedAt: progress?.completedAt || null,
      xp: progress?.xp || 0, stars: progress?.stars || 0,
      homework: { status: progress?.homeworkStatus || 'not-assigned',
        assignedAt: progress?.homeworkAssignedAt || null, completedAt: progress?.homeworkCompletedAt || null },
      totalAttempts: letters.reduce((sum, row) => sum + row.attempts, 0),
      timeSpentMs: letters.reduce((sum, row) => sum + row.timeSpentMs, 0),
      replayTimeSpentMs: letters.reduce((sum, row) => sum + row.replayTimeSpentMs, 0),
      letters, needsPractice: letters.filter((l) => l.retries > 0 || l.supported > 0 || (l.accuracy !== null && l.accuracy < 70)).map((l) => l.letter),
      // Deterministic teacher-facing metrics. AI narrative can be added separately.
      reportType: 'deterministic' })
  }),
}
