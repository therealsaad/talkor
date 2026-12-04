import type { LevelDesignConfig } from '../../../types'
import draftContract from '../../../../../../artifacts/class2-education-quality/g02-l01-contract-draft.json'

/** Source facts were checked; the contract's verification metadata and educator approval remain unrecorded. */
export const config = {
  id: 'g02-l01',
  grade: 2,
  level: 1,
  gradeLabel: 'Class 2',
  title: 'Holidays are Over',
  roadmapTitle: '1.1 Holidays are Over (draft)',
  editorialStatus: 'draft',
  studentPlayable: false,
  description: 'Staff-only draft aligned to English Balbharati Grade Two, 2026 first edition, Unit 1 lesson 1.1, printed page 1. Original Talkora activities still require educator review.',
  syllabus: {
    objectives: draftContract.objectives,
    skills: ['listening', 'speaking'],
    boardReviewRequired: true,
    sourceBook: 'English Balbharati, Grade Two (English Medium), First Edition 2026',
    sourcePages: [1],
    syllabusVerified: false,
  },
  experience: {
    themeId: 'class-02-holiday-garden-draft',
    world: 'The Postcard Garden',
    sceneDescription: 'a sunny garden path with a little travel trunk and postcard gate',
    layout: 'immersive-scene',
    palette: { background: '#b8e8ff', backgroundDeep: '#f9d493', primary: '#276b65', secondary: '#f08d54', accent: '#ffe16c', ink: '#163a46', surface: '#fff8e7' },
    motif: 'postcard',
    animationMood: 'gentle-exploration',
    musicMood: 'none-unreviewed',
    useReducedMotionFallback: true,
    minTouchTargetPx: 48,
  },
  learningPolicy: {
    voiceFirst: true,
    invisibleAdaptive: true,
    autoResume: true,
    introRequired: true,
    introMustComplete: true,
    speechLanguage: 'en-IN',
    beginnerHindiSupport: true,
    spontaneousFeedbackTTS: 'disabled-until-reviewed',
    staticAudioStrategy: 'reviewed-audio-only',
    sendMicrophoneAudioToBackend: false,
    homeworkRequired: true,
  },
  staffOnlyPreview: true,
} as const satisfies LevelDesignConfig
