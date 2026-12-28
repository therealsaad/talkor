import type { LevelDesignConfig } from '../../../types'

/** Distinct, editable theme and pedagogy for g00-l06. Authoring is NOT publishing. */
export const config = {
  "id": "g00-l06",
  "grade": 0,
  "level": 6,
  "gradeLabel": "Kindergarten",
  "title": "The Vowels",
  "editorialStatus": "draft",
  "studentPlayable": false,
  "description": "A jungle-garden introduction to A, E, I, O and U, taught one at a time.",
  "syllabus": {
    "objectives": [
      "Recognize and speak the five English vowels in sequence.",
      "Listen to Miss Julie model one displayed vowel, then repeat it into the microphone.",
      "Advance only after the current vowel is correctly recognized."
    ],
    "skills": [
      "listening",
      "speaking",
      "letter-recognition"
    ],
    "boardReviewRequired": true,
    "sourceBook": null,
    "sourcePages": [],
    "syllabusVerified": false
  },
  "experience": {
    "themeId": "kg-06-vowel-garden",
    "world": "Jungle Garden",
    "sceneDescription": "Reuse the standalone jungle background and a CSS-built teaching board.",
    "layout": "big-board",
    "palette": {
      "background": "#eaf2d8",
      "backgroundDeep": "#29553a",
      "primary": "#9a5c2e",
      "secondary": "#55a875",
      "accent": "#f1bd45",
      "ink": "#233b31",
      "surface": "#fff9e8"
    },
    "motif": "leaves-and-vowels",
    "animationMood": "gentle",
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
    "beginnerHindiSupport": false,
    "spontaneousFeedbackTTS": "azure-uncached",
    "staticAudioStrategy": "azure-uncached",
    "sendMicrophoneAudioToBackend": true,
    "homeworkRequired": false
  },
  "staffOnlyPreview": true
} as const satisfies LevelDesignConfig
