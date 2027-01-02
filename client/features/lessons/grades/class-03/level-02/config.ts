import type { LevelDesignConfig } from '../../../types'

/** Authored learning design for g03-l02; student access still requires publication. */
export const config = {
  "id": "g03-l02",
  "grade": 3,
  "level": 2,
  "gradeLabel": "Class 3",
  "title": "My Family and Home",
  "editorialStatus": "draft",
  "studentPlayable": false,
  "description": "A beginner speaking unit about family relationships and familiar parts of an imaginary home.",
  "syllabus": {
    "objectives": [
      "Recognise and speak family-member and familiar-home vocabulary.",
      "Use five simple sentence patterns to talk about family and rooms.",
      "Take part in a short, privacy-safe role-play about an imaginary home."
    ],
    "skills": [
      "listening",
      "speaking"
    ],
    "boardReviewRequired": true,
    "sourceBook": null,
    "sourcePages": [],
    "syllabusVerified": false
  },
  "experience": {
    "themeId": "class-03-02-my-family-and-home",
    "world": "Our Classroom",
    "sceneDescription": "the shared Talkora classroom, with Miss Julie introducing family and room pictograms",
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
    "motif": "home",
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
    "spontaneousFeedbackTTS": "azure-uncached",
    "staticAudioStrategy": "s3-first-with-azure-fallback",
    "sendMicrophoneAudioToBackend": true,
    "homeworkRequired": true
  },
  "staffOnlyPreview": true
} as const satisfies LevelDesignConfig
