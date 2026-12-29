import type { LevelDesignConfig } from '../../../types'

/** Distinct, editable theme and pedagogy for g06-l01. Authoring is NOT publishing. */
export const config = {
  "id": "g06-l01",
  "grade": 6,
  "level": 1,
  "gradeLabel": "Class 6",
  "title": "Story Retelling",
  "editorialStatus": "draft",
  "studentPlayable": false,
  "description": "Retell a river adventure in the past simple.",
  "syllabus": {
    "objectives": [
      "Retell a story independently with first, then and finally. Practise intonation and past -ed endings."
    ],
    "skills": [
      "listening",
      "speaking",
      "reading",
      "writing"
    ],
    "boardReviewRequired": true,
    "sourceBook": "English Speaking Syllabus: Grades 1 to 8 (Maharashtra)",
    "sourcePages": [8],
    "syllabusVerified": false
  },
  "experience": {
    "themeId": "class-06-01-story-retelling",
    "world": "River Tales",
    "sceneDescription": "An illustrated river storybook",
    "layout": "split-story",
    "palette": {
      "background": "#c2edfc",
      "backgroundDeep": "#91bae6",
      "primary": "#25728f",
      "secondary": "#ad53b8",
      "accent": "#5736f5",
      "ink": "#183246",
      "surface": "#ffffff"
    },
    "motif": "flower",
    "animationMood": "orbit",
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
    "staticAudioStrategy": "s3-first-with-azure-fallback",
    "sendMicrophoneAudioToBackend": true,
    "homeworkRequired": true
  },
  "staffOnlyPreview": true
} as const satisfies LevelDesignConfig
