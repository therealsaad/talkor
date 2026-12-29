import type { LevelDesignConfig } from '../../../types'

/** Distinct, editable theme and pedagogy for g04-l02. Authoring is NOT publishing. */
export const config = {
  "id": "g04-l02",
  "grade": 4,
  "level": 2,
  "gradeLabel": "Class 4",
  "roadmapTitle": "Listening and Speaking",
  "title": "Market and Money",
  "editorialStatus": "draft",
  "studentPlayable": false,
  "description": "Ask prices and buy vegetables at a neighbourhood market.",
  "syllabus": {
    "objectives": [
      "Ask three questions and buy two vegetables. Practise wh-questions, clear P, T and K sounds and plural endings."
    ],
    "skills": [
      "listening",
      "speaking",
      "reading",
      "writing"
    ],
    "boardReviewRequired": true,
    "sourceBook": "English Speaking Syllabus: Grades 1 to 8 (Maharashtra)",
    "sourcePages": [6],
    "syllabusVerified": false
  },
  "experience": {
    "themeId": "class-04-02-listening-and-speaking",
    "world": "Vegetable Market",
    "sceneDescription": "Shaded vegetable stalls, wicker baskets and a weighing scale",
    "layout": "big-board",
    "palette": {
      "background": "#c2fcd0",
      "backgroundDeep": "#91e6b9",
      "primary": "#258f3e",
      "secondary": "#5361b8",
      "accent": "#36dbf5",
      "ink": "#183246",
      "surface": "#ffffff"
    },
    "motif": "basket",
    "animationMood": "slide",
    "musicMood": "soft-piano",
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
