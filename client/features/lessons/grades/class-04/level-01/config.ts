import type { LevelDesignConfig } from '../../../types'

/** Distinct, editable theme and pedagogy for g04-l01. Authoring is NOT publishing. */
export const config = {
  "id": "g04-l01",
  "grade": 4,
  "level": 1,
  "gradeLabel": "Class 4",
  "roadmapTitle": "Favourite Things",
  "title": "Likes and Dislikes",
  "editorialStatus": "draft",
  "studentPlayable": false,
  "description": "Likes and Dislikes — A1 speaking practice with Miss Julie.",
  "syllabus": {
    "objectives": [
      "Give four opinions with because. Practise two-syllable stress and clear -ing endings."
    ],
    "skills": [
      "listening",
      "speaking",
      "reading",
      "writing"
    ],
    "boardReviewRequired": true,
    "sourceBook": "English Speaking Syllabus: Grades 1 to 8 (Maharashtra), supplied syllabus",
    "sourcePages": [5],
    "syllabusVerified": false
  },
  "experience": {
    "themeId": "class-04-01-favourite-things",
    "world": "Hobby Club",
    "sceneDescription": "teal classroom with a wooden teaching board",
    "layout": "dialogue-stage",
    "palette": {
      "background": "#c2fccd",
      "backgroundDeep": "#91e6b4",
      "primary": "#258f38",
      "secondary": "#5367b8",
      "accent": "#36e5f5",
      "ink": "#183246",
      "surface": "#ffffff"
    },
    "motif": "flower",
    "animationMood": "sway",
    "musicMood": "gentle-marimba",
    "useReducedMotionFallback": true,
    "minTouchTargetPx": 48
  },
  "learningPolicy": {
    "voiceFirst": true,
    "invisibleAdaptive": true,
    "autoResume": true,
    "introRequired": true,
    "introMustComplete": true,
    "speechLanguage": "en-IN",
    "beginnerHindiSupport": true,
    "spontaneousFeedbackTTS": "azure-uncached",
    "staticAudioStrategy": "s3-first-with-azure-fallback",
    "sendMicrophoneAudioToBackend": true,
    "homeworkRequired": true
  },
  "staffOnlyPreview": true
} as const satisfies LevelDesignConfig
