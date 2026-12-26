import type { LevelDesignConfig } from '../../../types'

/** Working-spec authoring for g03-l01. This is not board verification or publication. */
export const config = {
  "id": "g03-l01",
  "grade": 3,
  "level": 1,
  "gradeLabel": "Class 3",
  "title": "About Me",
  "editorialStatus": "draft",
  "studentPlayable": false,
  "description": "A four-week A1 speaking unit for introducing yourself in five sentences, using the supplied English Speaking Syllabus as a working specification.",
  "syllabus": {
    "objectives": [
      "Introduce yourself in five simple sentences.",
      "Use ten target words to talk about yourself, interests, and familiar places.",
      "Use present-simple patterns and practise consonant clusters with clear word endings."
    ],
    "skills": [
      "listening",
      "speaking"
    ],
    "boardReviewRequired": true,
    "sourceBook": "User-supplied English Speaking Syllabus: Grades 1 to 8 (Maharashtra)",
    "sourcePages": [4],
    "syllabusVerified": false
  },
  "experience": {
    "themeId": "class-03-01-about-me",
    "world": "Our Classroom",
    "sceneDescription": "a shared classroom with a clear central whiteboard and space for Miss Julie",
    "layout": "immersive-scene",
    "palette": {
      "background": "#d8f1ef",
      "backgroundDeep": "#8bd0d1",
      "primary": "#167d83",
      "secondary": "#e6a84b",
      "accent": "#f0d47a",
      "ink": "#183246",
      "surface": "#ffffff"
    },
    "motif": "star",
    "animationMood": "gentle-classroom",
    "musicMood": "none-during-speaking",
    "useReducedMotionFallback": true,
    "minTouchTargetPx": 48
  },
  "learningPolicy": {
    "voiceFirst": true,
    "invisibleAdaptive": true,
    "autoResume": true,
    "introRequired": false,
    "introMustComplete": false,
    "speechLanguage": "en-IN",
    "beginnerHindiSupport": false,
    "marathiSupport": {
      "language": "mr-IN",
      "level": "medium",
      "trigger": "when-stuck"
    },
    "spontaneousFeedbackTTS": "azure-uncached",
    "staticAudioStrategy": "s3-first-with-azure-fallback",
    "sendMicrophoneAudioToBackend": true,
    "homeworkRequired": true
  },
  "staffOnlyPreview": true
} as const satisfies LevelDesignConfig
